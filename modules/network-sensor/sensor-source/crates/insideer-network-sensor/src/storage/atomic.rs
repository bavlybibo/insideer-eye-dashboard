//! Atomic file operations: write-temp + fsync + rename so a crash never
//! leaves a torn file visible under the target name.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::Path;

pub fn atomic_write(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(parent)?;
    let temp = path.with_extension("tmp");
    {
        let mut file = File::create(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
    }
    fs::rename(&temp, path)?;
    #[cfg(unix)]
    File::open(parent)?.sync_all()?;
    Ok(())
}

/// Append a line to a JSONL spool segment, flushing to the OS on every call
/// so records survive a hard kill after acknowledgement.
pub struct JsonlAppender {
    file: File,
    pub path: std::path::PathBuf,
}

impl JsonlAppender {
    pub fn open(path: &Path) -> io::Result<Self> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let file = OpenOptions::new().create(true).append(true).open(path)?;
        Ok(Self {
            file,
            path: path.to_path_buf(),
        })
    }

    pub fn append_line(&mut self, line: &str) -> io::Result<()> {
        self.file.write_all(line.as_bytes())?;
        self.file.write_all(b"\n")?;
        self.file.flush()?;
        self.file.sync_all()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn atomic_write_replaces_whole_file() {
        let dir = std::env::temp_dir().join(format!("insideer-atomic-{}", std::process::id()));
        let path = dir.join("state.json");
        atomic_write(&path, b"{\"a\":1}").unwrap();
        atomic_write(&path, b"{\"a\":2}").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"{\"a\":2}");
        assert!(
            !path.with_extension("tmp").exists(),
            "temp file must not linger"
        );
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn jsonl_appender_writes_lines_durable() {
        let dir = std::env::temp_dir().join(format!("insideer-jsonl-{}", std::process::id()));
        let path = dir.join("spool.jsonl");
        let mut appender = JsonlAppender::open(&path).unwrap();
        appender.append_line("{\"n\":1}").unwrap();
        appender.append_line("{\"n\":2}").unwrap();
        let contents = fs::read_to_string(&path).unwrap();
        assert_eq!(contents, "{\"n\":1}\n{\"n\":2}\n");
        fs::remove_dir_all(&dir).ok();
    }
}
