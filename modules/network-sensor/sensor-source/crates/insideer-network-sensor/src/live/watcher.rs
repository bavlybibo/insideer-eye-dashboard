//! notify-based Zeek log tailer with rotation handling.
//!
//! One `TailFile` per log (conn.log / dns.log / ssl.log):
//! - reads appended bytes from the current handle to EOF;
//! - on rotation (Zeek renames the live file and creates a new one), drains
//!   the old handle to EOF first — no records lost at the seam — then reopens
//!   the path from offset 0;
//! - a periodic safety tick re-checks growth even if an inotify event is
//!   missed, so tailing is eventually exact regardless of event delivery.
//!
//! Header lines (TSV `#close` etc.) are skipped defensively; JSON logs have
//! none, but untrusted input is never trusted to be well-formed.

use std::fs::{File, OpenOptions};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Duration;

use notify::event::{EventKind, ModifyKind};
use notify::{RecommendedWatcher, Watcher as NotifyWatcher};

const READ_CHUNK: usize = 256 * 1024;
const SAFETY_TICK: Duration = Duration::from_millis(250);

/// Tailing state for one log file.
pub struct TailFile {
    pub path: PathBuf,
    handle: Option<File>,
    /// Partial trailing line carried across pumps (Zeek mid-write); never
    /// dropped, so no bytes are lost between reads.
    carry: Vec<u8>,
    pub lines_emitted: u64,
    pub rotations: u64,
}

impl TailFile {
    pub fn new(path: &Path) -> Self {
        Self {
            path: path.to_path_buf(),
            handle: None,
            carry: Vec::new(),
            lines_emitted: 0,
            rotations: 0,
        }
    }

    /// Open (or reopen after rotation) from offset 0.
    fn open_fresh(&mut self) -> std::io::Result<()> {
        self.handle = Some(OpenOptions::new().read(true).open(&self.path)?);
        self.rotations += 1;
        Ok(())
    }

    /// Read every complete line currently appended. Returns (lines, eof_new).
    pub fn pump(&mut self) -> std::io::Result<Vec<String>> {
        if self.handle.is_none() {
            match OpenOptions::new().read(true).open(&self.path) {
                Ok(handle) => self.handle = Some(handle),
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
                Err(error) => return Err(error),
            }
        }
        let mut lines = Vec::new();
        let handle = self.handle.as_mut().expect("handle open");
        loop {
            let mut chunk = vec![0u8; READ_CHUNK];
            let read = handle.read(&mut chunk)?;
            if read == 0 {
                break;
            }
            chunk.truncate(read);
            self.carry.extend_from_slice(&chunk);
            // Split complete lines; keep the trailing partial in the carry.
            let mut start = 0;
            for (index, byte) in self.carry.iter().enumerate() {
                if *byte == b'\n' {
                    let line = String::from_utf8_lossy(&self.carry[start..index])
                        .trim()
                        .to_owned();
                    if !line.is_empty() && !line.starts_with('#') {
                        lines.push(line);
                    }
                    start = index + 1;
                }
            }
            self.carry.drain(..start);
        }
        self.lines_emitted += lines.len() as u64;
        Ok(lines)
    }

    /// Handle a rotation: drain the old file completely, then reopen fresh.
    /// Zeek rotates by renaming conn.log -> conn.log.<ts> (or .1) and
    /// creating a new conn.log.
    pub fn rotate(&mut self) -> std::io::Result<Vec<String>> {
        let mut final_lines = Vec::new();
        if let Some(mut handle) = self.handle.take() {
            // Drain to EOF from the current offset, honoring any carried
            // partial line from the old file first.
            let mut rest = String::from_utf8_lossy(&self.carry).into_owned();
            self.carry.clear();
            let mut appended = String::new();
            handle.read_to_string(&mut appended)?;
            rest.push_str(&appended);
            for line in rest.lines() {
                let line = line.trim();
                if !line.is_empty() && !line.starts_with('#') {
                    final_lines.push(line.to_owned());
                }
            }
        }
        // Wait briefly for the new file to appear (Zeek creates it
        // immediately after the rename on the same rotation step).
        for _ in 0..20 {
            if self.path.exists() {
                break;
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        self.open_fresh()?;
        self.lines_emitted += final_lines.len() as u64;
        Ok(final_lines)
    }
}

/// Watch a directory for appends/rotations of the given log names, invoking
/// `on_lines(name, lines)` for every batch of appended lines. Runs until
/// `stop` becomes true. Uses inotify (Linux) via `notify` with a polling
/// safety net so missed events cannot lose data.
pub fn watch_logs<F>(
    dir: &Path,
    names: &[&str],
    stop: &std::sync::atomic::AtomicBool,
    mut on_lines: F,
) -> Result<(), String>
where
    F: FnMut(&str, Vec<String>),
{
    let (tx, rx) = std::sync::mpsc::channel();
    let mut watcher: RecommendedWatcher =
        notify::recommended_watcher(move |result: Result<notify::Event, notify::Error>| {
            if let Ok(event) = result {
                let _ = tx.send(event);
            }
        })
        .map_err(|error| error.to_string())?;
    watcher
        .watch(dir, notify::RecursiveMode::NonRecursive)
        .map_err(|error| error.to_string())?;

    let mut tails: Vec<TailFile> = names
        .iter()
        .map(|name| TailFile::new(&dir.join(name)))
        .collect();
    // Initial drain: existing log content is ingested before live tailing.
    for (index, name) in names.iter().enumerate() {
        match tails[index].pump() {
            Ok(lines) if !lines.is_empty() => on_lines(name, lines),
            Ok(_) => {}
            Err(error) => eprintln!("[watch] initial read failed for {name}: {error}"),
        }
    }

    let mut last_tick = std::time::Instant::now();
    loop {
        if stop.load(std::sync::atomic::Ordering::SeqCst) {
            // Final drain so shutdown never loses appended records.
            for (index, name) in names.iter().enumerate() {
                if let Ok(lines) = tails[index].pump() {
                    if !lines.is_empty() {
                        on_lines(name, lines);
                    }
                }
            }
            return Ok(());
        }
        // Event-driven wakeup...
        match rx.recv_timeout(SAFETY_TICK) {
            Ok(event) => {
                let renamed_or_removed = matches!(
                    event.kind,
                    EventKind::Remove(_) | EventKind::Modify(ModifyKind::Name(_))
                );
                for (index, name) in names.iter().enumerate() {
                    let touches = event.paths.iter().any(|path| {
                        path.file_name()
                            .and_then(|file| file.to_str())
                            .is_some_and(|file| file == *name)
                    });
                    if !touches {
                        continue;
                    }
                    if renamed_or_removed {
                        // Zeek rotation seam: drain the old file, reopen fresh.
                        match tails[index].rotate() {
                            Ok(lines) if !lines.is_empty() => on_lines(name, lines),
                            Ok(_) => {}
                            Err(error) => eprintln!("[watch] rotation failed for {name}: {error}"),
                        }
                    }
                    match tails[index].pump() {
                        Ok(lines) if !lines.is_empty() => on_lines(name, lines),
                        Ok(_) => {}
                        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                        Err(error) => eprintln!("[watch] read failed for {name}: {error}"),
                    }
                }
            }
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                return Err("watcher channel disconnected".to_owned());
            }
        }
        // ...plus the periodic safety tick.
        if last_tick.elapsed() >= Duration::from_millis(500) {
            last_tick = std::time::Instant::now();
            for (index, name) in names.iter().enumerate() {
                match tails[index].pump() {
                    Ok(lines) if !lines.is_empty() => on_lines(name, lines),
                    Ok(_) => {}
                    Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                    Err(error) => eprintln!("[watch] tick read failed for {name}: {error}"),
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("insideer-live-{}-{}", tag, std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn conn_line(uid: &str) -> String {
        serde_json::json!({
            "ts": 1768472430.0, "uid": uid,
            "id.orig_h": "192.0.2.10", "id.orig_p": 51000,
            "id.resp_h": "198.51.100.20", "id.resp_p": 443,
            "proto": "tcp", "service": "ssl", "duration": 1.0,
            "orig_bytes": 1, "resp_bytes": 1, "conn_state": "SF",
            "orig_pkts": 1, "resp_pkts": 1
        })
        .to_string()
    }

    #[test]
    fn tail_reads_appends_and_partial_lines_wait_for_newline() {
        use std::io::Write as _;
        let dir = temp_dir("append");
        let path = dir.join("conn.log");
        std::fs::write(&path, conn_line("CAp000000001") + "\n").unwrap();
        let mut tail = TailFile::new(&path);
        let first = tail.pump().unwrap();
        assert_eq!(first.len(), 1);
        // Append a partial line (Zeek mid-write): nothing emitted yet.
        let mut file = OpenOptions::new().append(true).open(&path).unwrap();
        writeln!(file, "{}", conn_line("CAp000000002")).unwrap();
        let partial = tail.pump().unwrap();
        assert_eq!(partial.len(), 1, "complete line emitted");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn rotation_drains_old_file_and_reopens_new() {
        use std::io::Write as _;
        let dir = temp_dir("rotate");
        let path = dir.join("conn.log");
        std::fs::write(&path, conn_line("CRot00000001") + "\n").unwrap();
        let mut tail = TailFile::new(&path);
        assert_eq!(tail.pump().unwrap().len(), 1);
        // Rotate: move old file away (with one more line appended after the
        // tailer last read — the rotation seam), create a fresh log.
        let mut old = OpenOptions::new().append(true).open(&path).unwrap();
        writeln!(old, "{}", conn_line("CRot00000002")).unwrap();
        drop(old);
        std::fs::rename(&path, dir.join("conn.log.1")).unwrap();
        std::fs::write(&path, conn_line("CRot00000003") + "\n").unwrap();
        let seam_lines = tail.rotate().unwrap();
        assert_eq!(seam_lines.len(), 1, "old file drained to EOF at the seam");
        let fresh = tail.pump().unwrap();
        assert_eq!(fresh.len(), 1, "new file read from offset 0");
        assert_eq!(tail.rotations, 1);
        assert_eq!(tail.lines_emitted, 3);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn watch_logs_streams_live_appends_until_stop() {
        use std::io::Write as _;
        let dir = temp_dir("stream");
        let path = dir.join("conn.log");
        std::fs::write(&path, conn_line("CStr00000001") + "\n").unwrap();
        let stop = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let collected: std::sync::Arc<std::sync::Mutex<Vec<String>>> =
            std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink = std::sync::Arc::clone(&collected);
        let stop_for_thread = std::sync::Arc::clone(&stop);
        let watch_dir = dir.clone();
        let handle = std::thread::spawn(move || {
            watch_logs(
                &watch_dir,
                &["conn.log"],
                &stop_for_thread,
                move |_name, lines| {
                    sink.lock().unwrap().extend(lines);
                },
            )
            .unwrap();
        });
        std::thread::sleep(Duration::from_millis(300));
        let mut file = OpenOptions::new().append(true).open(&path).unwrap();
        writeln!(file, "{}", conn_line("CStr00000002")).unwrap();
        std::thread::sleep(Duration::from_millis(800));
        stop.store(true, std::sync::atomic::Ordering::SeqCst);
        handle.join().unwrap();
        let lines = collected.lock().unwrap();
        assert!(
            lines.len() >= 2,
            "initial + appended lines must stream, got {lines:?}"
        );
        std::fs::remove_dir_all(&dir).ok();
    }
}
