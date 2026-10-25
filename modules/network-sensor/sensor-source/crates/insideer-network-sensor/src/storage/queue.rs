//! Bounded metadata spool. One OS-locked writer; fsync before enqueue success.
//! Corrupt/torn state fails closed. Explicit DropOldest losses are persisted
//! before removal, so failure can conservatively overcount but never hide loss.
use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};

const SEGMENT_NAME: &str = "segment-000.jsonl";
const MAX_LINE: usize = 2 * 1024 * 1024;
const MAX_BYTES: u64 = 1024 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OverflowPolicy {
    Backpressure,
    DropOldest,
}
#[derive(Debug, Clone)]
pub struct QueueConfig {
    pub max_items: usize,
    pub max_bytes: u64,
    pub policy: OverflowPolicy,
}
impl Default for QueueConfig {
    fn default() -> Self {
        Self {
            max_items: 100_000,
            max_bytes: 256 * 1024 * 1024,
            policy: OverflowPolicy::Backpressure,
        }
    }
}
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct QueueStats {
    pub depth: usize,
    pub bytes: u64,
    pub dropped_records: u64,
    pub corrupt_lines: u64,
}
#[derive(Debug)]
pub enum EnqueueError {
    Full,
    Io(io::Error),
}
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct LossLedger {
    schema_version: String,
    dropped_records: u64,
}

pub struct DurableQueue {
    dir: PathBuf,
    config: QueueConfig,
    segment: File,
    segment_path: PathBuf,
    stats: QueueStats,
    poisoned: bool,
    _lock: File,
}
fn invalid(message: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, message)
}

impl DurableQueue {
    pub fn open(dir: &Path, config: QueueConfig) -> io::Result<Self> {
        if config.max_items == 0
            || config.max_items > 1_000_000
            || config.max_bytes == 0
            || config.max_bytes > MAX_BYTES
        {
            return Err(invalid("spool configuration exceeds explicit bounds"));
        }
        fs::create_dir_all(dir)?;
        let lock = OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(dir.join("queue.lock"))?;
        lock.try_lock()?;
        let segment_path = dir.join(SEGMENT_NAME);
        let ledger_path = dir.join("losses.json");
        let existed = segment_path.exists();
        if existed != ledger_path.exists() {
            return Err(invalid("incomplete spool identity/loss state"));
        }
        let segment = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&segment_path)?;
        let dropped_records = if existed {
            if fs::metadata(&ledger_path)?.len() > 1024 {
                return Err(invalid("oversized loss ledger"));
            }
            let ledger: LossLedger = serde_json::from_slice(&fs::read(&ledger_path)?)
                .map_err(|_| invalid("corrupt loss ledger"))?;
            if ledger.schema_version != "1" {
                return Err(invalid("unknown loss ledger version"));
            }
            ledger.dropped_records
        } else {
            super::atomic::atomic_write(
                &ledger_path,
                br#"{"schemaVersion":"1","droppedRecords":0}"#,
            )?;
            0
        };
        let mut queue = Self {
            dir: dir.to_owned(),
            config,
            segment,
            segment_path,
            stats: QueueStats {
                dropped_records,
                ..QueueStats::default()
            },
            poisoned: false,
            _lock: lock,
        };
        let lines = queue.checked_lines()?;
        queue.stats.depth = lines.len();
        queue.stats.bytes = lines.iter().map(|line| line.len() as u64 + 1).sum();
        Ok(queue)
    }
    fn ensure_usable(&self) -> io::Result<()> {
        if self.poisoned {
            Err(invalid("spool requires recovery after an I/O failure"))
        } else {
            Ok(())
        }
    }
    fn checked_lines(&self) -> io::Result<Vec<String>> {
        self.ensure_usable()?;
        if fs::metadata(&self.segment_path)?.len() > self.config.max_bytes {
            return Err(invalid("spool exceeds disk bound"));
        }
        let mut reader = BufReader::new(File::open(&self.segment_path)?);
        let mut lines = Vec::new();
        loop {
            let mut line = String::new();
            let count = Read::by_ref(&mut reader)
                .take(MAX_LINE as u64 + 2)
                .read_line(&mut line)?;
            if count == 0 {
                break;
            }
            if count > MAX_LINE + 1 || !line.ends_with('\n') || lines.len() >= self.config.max_items
            {
                return Err(invalid("oversized, torn or over-capacity spool"));
            }
            line.pop();
            if serde_json::from_str::<serde_json::Value>(&line).is_err() {
                return Err(invalid("corrupt spool record; no success may be inferred"));
            }
            lines.push(line);
        }
        Ok(lines)
    }
    pub fn stats(&self) -> QueueStats {
        self.stats
    }
    pub fn is_usable(&self) -> bool {
        !self.poisoned
    }
    pub fn utilization_percent(&self) -> u8 {
        let ratio = (self.stats.depth as f64 / self.config.max_items as f64)
            .max(self.stats.bytes as f64 / self.config.max_bytes as f64);
        (ratio.clamp(0.0, 1.0) * 100.0) as u8
    }
    fn rewrite(&mut self, lines: &[String]) -> io::Result<()> {
        let bytes = lines
            .iter()
            .map(|line| format!("{line}\n"))
            .collect::<String>();
        let result =
            super::atomic::atomic_write(&self.segment_path, bytes.as_bytes()).and_then(|()| {
                self.segment = OpenOptions::new().append(true).open(&self.segment_path)?;
                self.stats.depth = lines.len();
                self.stats.bytes = bytes.len() as u64;
                Ok(())
            });
        if result.is_err() {
            self.poisoned = true;
        }
        result
    }
    pub fn enqueue(&mut self, line: &str) -> Result<(), EnqueueError> {
        self.ensure_usable().map_err(EnqueueError::Io)?;
        let incoming = line.len() as u64 + 1;
        if line.len() > MAX_LINE || incoming > self.config.max_bytes {
            return Err(EnqueueError::Full);
        }
        if line.contains(['\n', '\r']) || serde_json::from_str::<serde_json::Value>(line).is_err() {
            return Err(EnqueueError::Io(invalid(
                "enqueue requires one valid bounded JSON record",
            )));
        }
        if self.stats.depth >= self.config.max_items
            || self.stats.bytes + incoming > self.config.max_bytes
        {
            if self.config.policy == OverflowPolicy::Backpressure {
                return Err(EnqueueError::Full);
            }
            let lines = self.checked_lines().map_err(EnqueueError::Io)?;
            let mut removed = 0usize;
            let mut bytes = self.stats.bytes;
            while lines.len() - removed >= self.config.max_items
                || bytes + incoming > self.config.max_bytes
            {
                bytes -= lines[removed].len() as u64 + 1;
                removed += 1;
            }
            self.stats.dropped_records = self
                .stats
                .dropped_records
                .checked_add(removed as u64)
                .ok_or_else(|| EnqueueError::Io(invalid("loss counter overflow")))?;
            let ledger = serde_json::to_vec(&LossLedger {
                schema_version: "1".into(),
                dropped_records: self.stats.dropped_records,
            })
            .map_err(|_| EnqueueError::Io(invalid("loss ledger serialization failed")))?;
            if let Err(error) = super::atomic::atomic_write(&self.dir.join("losses.json"), &ledger)
            {
                self.poisoned = true;
                return Err(EnqueueError::Io(error));
            }
            self.rewrite(&lines[removed..]).map_err(EnqueueError::Io)?;
        }
        let result = self
            .segment
            .write_all(line.as_bytes())
            .and_then(|()| self.segment.write_all(b"\n"))
            .and_then(|()| self.segment.sync_all());
        if let Err(error) = result {
            self.poisoned = true;
            return Err(EnqueueError::Io(error));
        }
        self.stats.depth += 1;
        self.stats.bytes += incoming;
        Ok(())
    }
    pub fn drain(&self, maximum: usize) -> io::Result<Vec<String>> {
        let mut lines = self.checked_lines()?;
        lines.truncate(maximum.min(self.config.max_items));
        Ok(lines)
    }
    pub fn acknowledge(&mut self, count: usize) -> io::Result<()> {
        if count > self.stats.depth {
            return Err(invalid("acknowledgement exceeds retained records"));
        }
        let lines = self.checked_lines()?;
        self.rewrite(&lines[count..])
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn directory() -> PathBuf {
        static SEQUENCE: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        std::env::temp_dir().join(format!(
            "insideer-n1-spool-{}-{}",
            std::process::id(),
            SEQUENCE.fetch_add(1, std::sync::atomic::Ordering::SeqCst)
        ))
    }
    fn open(path: &Path, policy: OverflowPolicy, maximum: usize) -> DurableQueue {
        DurableQueue::open(
            path,
            QueueConfig {
                max_items: maximum,
                max_bytes: 1024 * 1024,
                policy,
            },
        )
        .unwrap()
    }
    #[test]
    fn enqueue_drain_acknowledge_roundtrip() {
        let path = directory();
        let mut queue = open(&path, OverflowPolicy::Backpressure, 10);
        queue.enqueue(r#"{"n":1}"#).unwrap();
        queue.enqueue(r#"{"n":2}"#).unwrap();
        assert_eq!(queue.drain(10).unwrap().len(), 2);
        queue.acknowledge(2).unwrap();
        assert!(queue.drain(10).unwrap().is_empty());
        drop(queue);
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn backpressure_reports_full_at_ceiling() {
        let path = directory();
        let mut queue = open(&path, OverflowPolicy::Backpressure, 1);
        queue.enqueue(r#"{"n":1}"#).unwrap();
        assert!(matches!(
            queue.enqueue(r#"{"n":2}"#),
            Err(EnqueueError::Full)
        ));
        assert_eq!(queue.stats().dropped_records, 0);
        drop(queue);
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn drop_oldest_counts_loss_across_restart() {
        let path = directory();
        let mut queue = open(&path, OverflowPolicy::DropOldest, 1);
        queue.enqueue(r#"{"n":1}"#).unwrap();
        queue.enqueue(r#"{"n":2}"#).unwrap();
        drop(queue);
        let queue = open(&path, OverflowPolicy::DropOldest, 1);
        assert_eq!(queue.stats().dropped_records, 1);
        assert_eq!(queue.drain(1).unwrap(), [r#"{"n":2}"#]);
        drop(queue);
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn oversized_drop_oldest_item_cannot_remove_prior_records() {
        let path = directory();
        let mut queue = DurableQueue::open(
            &path,
            QueueConfig {
                max_items: 2,
                max_bytes: 32,
                policy: OverflowPolicy::DropOldest,
            },
        )
        .unwrap();
        queue.enqueue(r#"{"n":1}"#).unwrap();
        assert!(matches!(
            queue.enqueue(&format!(r#"{{"x":"{}"}}"#, "a".repeat(40))),
            Err(EnqueueError::Full)
        ));
        assert_eq!(queue.stats().depth, 1);
        assert_eq!(queue.stats().dropped_records, 0);
        drop(queue);
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn corrupt_tail_fails_closed_without_deleting_original() {
        let path = directory();
        let mut queue = open(&path, OverflowPolicy::Backpressure, 10);
        queue.enqueue(r#"{"n":1}"#).unwrap();
        drop(queue);
        OpenOptions::new()
            .append(true)
            .open(path.join(SEGMENT_NAME))
            .unwrap()
            .write_all(b"{torn")
            .unwrap();
        assert!(DurableQueue::open(&path, QueueConfig::default()).is_err());
        assert!(fs::read_to_string(path.join(SEGMENT_NAME))
            .unwrap()
            .ends_with("{torn"));
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn exclusive_writer_lock_and_invalid_acknowledgement_fail_closed() {
        let path = directory();
        let mut queue = open(&path, OverflowPolicy::Backpressure, 10);
        assert!(DurableQueue::open(&path, QueueConfig::default()).is_err());
        queue.enqueue(r#"{"n":1}"#).unwrap();
        assert!(queue.acknowledge(2).is_err());
        assert_eq!(queue.stats().depth, 1);
        drop(queue);
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn unknown_loss_ledger_or_missing_state_cannot_reset_history() {
        let path = directory();
        let queue = open(&path, OverflowPolicy::Backpressure, 10);
        drop(queue);
        fs::write(
            path.join("losses.json"),
            br#"{"schemaVersion":"2","droppedRecords":0}"#,
        )
        .unwrap();
        assert!(DurableQueue::open(&path, QueueConfig::default()).is_err());
        fs::remove_file(path.join("losses.json")).unwrap();
        assert!(DurableQueue::open(&path, QueueConfig::default()).is_err());
        fs::remove_dir_all(path).unwrap();
    }
    #[test]
    fn configuration_and_utilization_are_bounded() {
        let path = directory();
        assert!(DurableQueue::open(
            &path,
            QueueConfig {
                max_items: 0,
                ..QueueConfig::default()
            }
        )
        .is_err());
        let mut queue = open(&path, OverflowPolicy::Backpressure, 1);
        queue.enqueue(r#"{"n":1}"#).unwrap();
        assert_eq!(queue.utilization_percent(), 100);
        drop(queue);
        fs::remove_dir_all(path).unwrap();
    }
}
