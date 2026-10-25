//! Streaming adapter pipeline: watched log lines -> existing Zeek adapters
//! -> canonical records -> bounded queue, with explicit backpressure.
//!
//! The adapters are the UNCHANGED batch adapters; canonical record bytes are
//! identical to `--ingest` for the same source line and ingest clock.
//! Backpressure: when the bounded queue is full the pipeline throttles
//! (sleeps) and logs a rate-limited warning instead of ever dropping — the
//! queue's blocking send already guarantees no silent loss; the throttle
//! makes the producer pause explicit so Zeek's on-disk log growth absorbs
//! the pressure.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use crate::adapters::zeek::{ZeekConnAdapter, ZeekDnsAdapter, ZeekSslAdapter};
use crate::adapters::{AdapterContext, SourceAdapter};
use crate::contracts::CanonicalRecord;
use crate::runtime::queue::{BoundedQueue, QueueHandle};

const THROTTLE_SLEEP: Duration = Duration::from_millis(20);
const WARN_EVERY: Duration = Duration::from_secs(5);

pub struct PipelineStats {
    pub lines_read: AtomicU64,
    pub records_emitted: AtomicU64,
    pub parse_failures: AtomicU64,
    pub throttle_events: AtomicU64,
}

impl PipelineStats {
    pub fn new() -> Self {
        Self {
            lines_read: AtomicU64::new(0),
            records_emitted: AtomicU64::new(0),
            parse_failures: AtomicU64::new(0),
            throttle_events: AtomicU64::new(0),
        }
    }
}

impl Default for PipelineStats {
    fn default() -> Self {
        Self::new()
    }
}

/// Streaming pipeline over one watched directory's appended lines.
pub struct StreamingPipeline {
    context: AdapterContext,
    queue: QueueHandle<CanonicalRecord>,
    pub stats: Arc<PipelineStats>,
    last_warning: Option<Instant>,
}

fn adapter_for(log_name: &str) -> Option<&'static dyn SourceAdapter> {
    match log_name {
        name if name.contains("conn") => Some(&ZeekConnAdapter),
        name if name.contains("dns") => Some(&ZeekDnsAdapter),
        name if name.contains("ssl") || name.contains("tls") => Some(&ZeekSslAdapter),
        _ => None,
    }
}

impl StreamingPipeline {
    pub fn new(
        context: AdapterContext,
        queue: Arc<BoundedQueue<CanonicalRecord>>,
        stats: Arc<PipelineStats>,
    ) -> Self {
        Self {
            context,
            queue: queue.handle(),
            stats,
            last_warning: None,
        }
    }

    /// Adapt appended lines and enqueue every canonical record. Zero silent
    /// loss by construction: a record is either enqueued, counted as a parse
    /// failure with the adapter's closed error code, or the pipeline blocks.
    pub fn ingest_lines(&mut self, log_name: &str, lines: Vec<String>, line_offset: u64) {
        let Some(adapter) = adapter_for(log_name) else {
            return;
        };
        for (index, line) in lines.into_iter().enumerate() {
            self.stats.lines_read.fetch_add(1, Ordering::Relaxed);
            let line_number = line_offset + index as u64 + 1;
            match adapter.adapt_line(&line, line_number, &self.context) {
                Ok(record) => {
                    self.emit_with_backpressure(record);
                    self.stats.records_emitted.fetch_add(1, Ordering::Relaxed);
                }
                Err(error) => {
                    self.stats.parse_failures.fetch_add(1, Ordering::Relaxed);
                    eprintln!("[live] quarantined: {error}");
                }
            }
        }
    }

    /// Enqueue one record, throttling (never dropping) when the queue is
    /// full, with a rate-limited warning per the live contract. Blocking
    /// send guarantees delivery; the try-send loop makes throttling visible.
    fn emit_with_backpressure(&mut self, record: CanonicalRecord) {
        let mut pending = record;
        loop {
            match self.queue.try_send(pending) {
                Ok(()) => return,
                Err(record_back) => {
                    self.stats.throttle_events.fetch_add(1, Ordering::Relaxed);
                    if self
                        .last_warning
                        .is_none_or(|at| at.elapsed() >= WARN_EVERY)
                    {
                        eprintln!(
                            "[live] WARNING: queue full — throttling Zeek reads (backpressure)"
                        );
                        self.last_warning = Some(Instant::now());
                    }
                    std::thread::sleep(THROTTLE_SLEEP);
                    pending = record_back;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runtime::queue::BoundedQueue;

    fn context() -> AdapterContext {
        // Same sensor id as fixtures/expected so canonical bytes compare exact.
        AdapterContext::fixture("sensor_local_01")
    }

    #[test]
    fn appended_fixture_lines_produce_batch_identical_records() {
        let queue = Arc::new(BoundedQueue::new(16));
        let stats = Arc::new(PipelineStats::new());
        let mut pipeline =
            StreamingPipeline::new(context(), Arc::clone(&queue), Arc::clone(&stats));
        let conn = include_str!("../../fixtures/source/zeek-conn.json")
            .trim()
            .to_owned();
        let dns = include_str!("../../fixtures/source/zeek-dns.json")
            .trim()
            .to_owned();
        pipeline.ingest_lines("conn.log", vec![conn], 0);
        pipeline.ingest_lines("dns.log", vec![dns], 0);
        assert_eq!(stats.records_emitted.load(Ordering::Relaxed), 2);
        assert_eq!(stats.parse_failures.load(Ordering::Relaxed), 0);
        let flow = queue.recv().unwrap();
        let dns = queue.recv().unwrap();
        assert_eq!(flow.record_type(), "flow");
        assert_eq!(dns.record_type(), "dns");
        // Batch-identical: same canonical bytes as --ingest for these lines
        // (the fixture context uses the deterministic ingest clock).
        let flow_json = serde_json::to_string(&flow).unwrap();
        let expected = include_str!("../../fixtures/expected/flow-expected.json");
        let expected_value: serde_json::Value = serde_json::from_str(expected).unwrap();
        let actual: serde_json::Value = serde_json::from_str(&flow_json).unwrap();
        assert_eq!(
            actual, expected_value,
            "live pipeline must equal batch canonical bytes"
        );
    }

    #[test]
    fn malformed_lines_quarantine_with_counted_failures() {
        let queue = Arc::new(BoundedQueue::new(16));
        let stats = Arc::new(PipelineStats::new());
        let mut pipeline =
            StreamingPipeline::new(context(), Arc::clone(&queue), Arc::clone(&stats));
        pipeline.ingest_lines("conn.log", vec!["{ not json".to_owned()], 0);
        assert_eq!(stats.parse_failures.load(Ordering::Relaxed), 1);
        assert_eq!(stats.records_emitted.load(Ordering::Relaxed), 0);
        assert!(queue.try_recv().is_none(), "no partial record emitted");
    }

    #[test]
    fn backpressure_throttles_without_loss() {
        let queue = Arc::new(BoundedQueue::new(2));
        let stats = Arc::new(PipelineStats::new());
        let mut pipeline =
            StreamingPipeline::new(context(), Arc::clone(&queue), Arc::clone(&stats));
        let lines: Vec<String> = (0..10)
            .map(|index| {
                serde_json::json!({
                    "ts": 1768472430.0 + index as f64,
                    "uid": format!("CBp{index:011}"),
                    "id.orig_h": "192.0.2.10", "id.orig_p": 51000,
                    "id.resp_h": "198.51.100.20", "id.resp_p": 443,
                    "proto": "tcp"
                })
                .to_string()
            })
            .collect();
        // No consumer yet: capacity 2 means the producer must throttle for
        // 8+ records, then a slow consumer drains everything.
        let producer = std::thread::spawn(move || {
            pipeline.ingest_lines("conn.log", lines, 0);
            stats_snapshot(&pipeline)
        });
        std::thread::sleep(Duration::from_millis(120));
        let mut received = Vec::new();
        while received.len() < 10 {
            received.push(queue.recv().unwrap());
        }
        let (emitted, throttled) = producer.join().unwrap();
        assert_eq!(received.len(), 10, "zero silent loss under backpressure");
        assert_eq!(emitted, 10);
        assert!(
            throttled >= 1,
            "throttling must be observable (got {throttled})"
        );
    }

    fn stats_snapshot(pipeline: &StreamingPipeline) -> (u64, u64) {
        (
            pipeline.stats.records_emitted.load(Ordering::Relaxed),
            pipeline.stats.throttle_events.load(Ordering::Relaxed),
        )
    }
}
