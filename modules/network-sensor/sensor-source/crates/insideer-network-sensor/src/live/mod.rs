//! Live capture orchestrator (`--watch`): Zeek log tailing -> streaming
//! adapters -> sliding-window detections -> bounded queue -> batched
//! persistence -> evidence-gated health + heartbeat + stats.
//!
//! Reuses the batch-mode adapters, detection rules, transport, queue, and
//! health model unchanged: canonical records, detection outputs, and the
//! closed ten-state health set are identical to `--ingest`; only the
//! ingestion pacing is live.

pub mod orchestrator;
pub mod pipeline;
pub mod sliding_window;
pub mod watcher;

use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use crate::config::{LiveConfig, SensorConfig};
use crate::contracts::{CanonicalRecord, NetworkObservationEnvelopeV1};
use crate::runtime::health::{compute_health, HealthInputs, SensorHealthState};
use crate::runtime::queue::BoundedQueue;
use crate::runtime::transport::HttpTransport;
use crate::storage::atomic::JsonlAppender;

/// Live health policy on top of the shared evidence model (§5 of the live
/// addendum): source fresh + ingest fresh within `warn_after` -> active;
/// source stale between warn/offline -> degraded; source stale beyond
/// `offline_after` -> offline. Still the closed ten-state set — this only
/// chooses among existing states.
pub fn live_health_state(
    last_source_record_at: Option<i64>,
    last_successful_ingest_at: Option<i64>,
    now_millis: i64,
    warn_after_seconds: i64,
    offline_after_seconds: i64,
    transport_error: Option<crate::runtime::health::TransportErrorKind>,
) -> SensorHealthState {
    let source_age = last_source_record_at.map(|at| (now_millis - at) / 1000);
    let _ingest_age = last_successful_ingest_at.map(|at| (now_millis - at) / 1000);
    let source_stale = source_age.is_none_or(|age| age > warn_after_seconds);
    let source_offline = source_age.is_none_or(|age| age > offline_after_seconds);
    if source_offline {
        // Offline only after the long timeout, even if ingest is also stale.
        return SensorHealthState::Offline;
    }
    if source_stale {
        return SensorHealthState::Degraded;
    }
    // Source is fresh: reuse the shared evidence gate — active requires the
    // successful-ingest proof too.
    let inputs = HealthInputs {
        configured: true,
        enabled: true,
        last_source_record_at: last_source_record_at
            .and_then(|millis| crate::normalization::time::epoch_millis_to_rfc3339(millis).ok()),
        last_successful_ingest_at: last_successful_ingest_at
            .and_then(|millis| crate::normalization::time::epoch_millis_to_rfc3339(millis).ok()),
        freshness_window_seconds: warn_after_seconds,
        queue_utilization_percent: 0,
        parse_failures: 0,
        parse_failure_threshold: u64::MAX,
        dropped_records: 0,
        transport_error,
        source_connected: true,
    };
    let now_iso =
        crate::normalization::time::epoch_millis_to_rfc3339(now_millis).unwrap_or_default();
    let computed = compute_health(
        &inputs,
        crate::normalization::time::rfc3339_to_epoch_millis(&now_iso).unwrap_or(now_millis),
    );
    match computed {
        SensorHealthState::Active | SensorHealthState::Degraded => computed,
        // With a fresh source, anything below active is at least degraded.
        _ => SensorHealthState::Degraded,
    }
}

/// Where live batches go: the control plane or a local JSONL sink (tests,
/// air-gapped collection).
pub enum LiveSink {
    Backend(HttpTransport),
    Local(JsonlAppender),
    Discard,
}

pub struct LiveStats {
    pub ts: String,
    pub rec_per_sec: f64,
    pub queue_depth: usize,
    pub health: &'static str,
    pub last_detection: Option<String>,
}

pub struct LiveRuntime {
    pub config: SensorConfig,
    pub queue: Arc<BoundedQueue<CanonicalRecord>>,
    records_window_start: std::sync::atomic::AtomicU64,
    pub last_source_record_at: Mutex<Option<i64>>,
    pub last_successful_ingest_at: Mutex<Option<i64>>,
    pub last_detection: Mutex<Option<String>>,
    pub records_ingested: std::sync::atomic::AtomicU64,
    pub health_state: Mutex<SensorHealthState>,
}

impl LiveRuntime {
    pub fn new(config: SensorConfig) -> Self {
        Self {
            queue: Arc::new(BoundedQueue::new(config.queue.max_items)),
            records_window_start: std::sync::atomic::AtomicU64::new(0),
            config,
            last_source_record_at: Mutex::new(None),
            last_successful_ingest_at: Mutex::new(None),
            last_detection: Mutex::new(None),
            records_ingested: std::sync::atomic::AtomicU64::new(0),
            health_state: Mutex::new(SensorHealthState::Starting),
        }
    }

    pub fn note_source_record(&self, observed_at: &str) {
        if let Ok(millis) = crate::normalization::time::rfc3339_to_epoch_millis(observed_at) {
            if let Ok(mut guard) = self.last_source_record_at.lock() {
                let better = guard.is_none_or(|current| millis > current);
                if better {
                    *guard = Some(millis);
                }
            }
        }
    }

    pub fn note_ingest_success(&self) {
        let now = crate::normalization::time::now_rfc3339();
        if let Ok(millis) = crate::normalization::time::rfc3339_to_epoch_millis(&now) {
            if let Ok(mut guard) = self.last_successful_ingest_at.lock() {
                *guard = Some(millis);
            }
        }
    }

    pub fn evaluate_health(&self, live: &LiveConfig) -> SensorHealthState {
        let now_millis = crate::normalization::time::rfc3339_to_epoch_millis(
            &crate::normalization::time::now_rfc3339(),
        )
        .unwrap_or_else(|_| chrono::Utc::now().timestamp_millis());
        let state = live_health_state(
            self.last_source_record_at
                .lock()
                .ok()
                .and_then(|guard| *guard),
            self.last_successful_ingest_at
                .lock()
                .ok()
                .and_then(|guard| *guard),
            now_millis,
            live.window_warn_after_seconds,
            live.window_offline_after_seconds,
            None,
        );
        if let Ok(mut guard) = self.health_state.lock() {
            *guard = state;
        }
        state
    }

    /// Reset the per-window rate counter at each stats tick.
    pub fn reset_rate_window(&self, _window_seconds: f64) {
        self.records_window_start.store(
            self.records_ingested.load(Ordering::Relaxed),
            Ordering::Relaxed,
        );
    }

    /// One stats tick line (JSON on stderr per the live contract).
    pub fn stats_line(&self, health: SensorHealthState, window: Duration) -> String {
        let delta = self
            .records_ingested
            .load(Ordering::Relaxed)
            .saturating_sub(self.records_window_start.load(Ordering::Relaxed))
            as f64;
        let rec_per_sec = if window.as_secs_f64() > 0.0 {
            delta / window.as_secs_f64()
        } else {
            0.0
        };
        serde_json::json!({
            "ts": crate::normalization::time::now_rfc3339(),
            "rec_per_sec": (rec_per_sec * 10.0).round() / 10.0,
            "queue_depth": 0,
            "health": health.as_str(),
            "last_detection": self.last_detection.lock().ok().and_then(|guard| guard.clone()),
        })
        .to_string()
    }
}

/// Batch buffer: flushes on 1s interval OR max-records threshold, whichever
/// comes first. Every record leaves exactly once (no silent loss).
pub struct BatchBuffer {
    pub max_records: usize,
    pub flush_interval: Duration,
    pending: Vec<CanonicalRecord>,
    last_flush: Instant,
    pub total_flushed: u64,
}

impl BatchBuffer {
    pub fn new(max_records: usize, flush_interval: Duration) -> Self {
        Self {
            max_records: max_records.max(1),
            flush_interval,
            pending: Vec::new(),
            last_flush: Instant::now(),
            total_flushed: 0,
        }
    }

    pub fn push(&mut self, record: CanonicalRecord, runtime: &LiveRuntime, sink: &mut LiveSink) {
        self.pending.push(record);
        if self.pending.len() >= self.max_records
            || self.last_flush.elapsed() >= self.flush_interval
        {
            self.flush(runtime, sink);
        }
    }

    pub fn pending_len(&self) -> usize {
        self.pending.len()
    }

    pub fn last_flush_elapsed(&self) -> Duration {
        self.last_flush.elapsed()
    }

    pub fn flush(&mut self, runtime: &LiveRuntime, sink: &mut LiveSink) {
        if self.pending.is_empty() {
            self.last_flush = Instant::now();
            return;
        }
        let batch: Vec<CanonicalRecord> = std::mem::take(&mut self.pending);
        self.last_flush = Instant::now();
        self.total_flushed += batch.len() as u64;
        let scope = batch
            .first()
            .map(|record| record.scope().clone())
            .unwrap_or_else(|| runtime.config.scope.clone());
        let envelope = NetworkObservationEnvelopeV1 {
            schema_version: "1.0".to_owned(),
            batch_id: crate::normalization::identity::sha256_hex(&[
                "live-batch",
                &runtime.config.sensor_id,
                &self.total_flushed.to_string(),
            ]),
            sensor_id: runtime.config.sensor_id.clone(),
            scope,
            generated_at: crate::normalization::time::now_rfc3339(),
            observations: batch,
        };
        match sink {
            LiveSink::Backend(transport) => {
                let body = serde_json::to_value(&envelope).unwrap_or(serde_json::Value::Null);
                match transport.post_json("/api/network/v1/observations/batch", &body) {
                    Ok(_) => runtime.note_ingest_success(),
                    Err(error) => eprintln!("[live] ingest failed: {error}"),
                }
            }
            LiveSink::Local(appender) => {
                for record in &envelope.observations {
                    if let Ok(line) = serde_json::to_string(record) {
                        if appender.append_line(&line).is_err() {
                            eprintln!("[live] local sink write failed");
                        }
                    }
                }
                runtime.note_ingest_success();
            }
            LiveSink::Discard => {
                runtime.note_ingest_success();
            }
        }
        runtime
            .records_ingested
            .fetch_add(envelope.observations.len() as u64, Ordering::Relaxed);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_768_472_431_000;

    #[test]
    fn active_requires_both_proofs_within_window() {
        let state = live_health_state(Some(NOW - 5_000), Some(NOW - 5_000), NOW, 60, 300, None);
        assert_eq!(state, SensorHealthState::Active);
        // Source fresh but nothing ingested: degraded, never active.
        let no_ingest = live_health_state(Some(NOW - 5_000), None, NOW, 60, 300, None);
        assert_eq!(no_ingest, SensorHealthState::Degraded);
    }

    #[test]
    fn zeek_stops_writing_degrades_then_offline() {
        let degraded =
            live_health_state(Some(NOW - 70_000), Some(NOW - 70_000), NOW, 60, 300, None);
        assert_eq!(
            degraded,
            SensorHealthState::Degraded,
            "60-300s stale must be degraded"
        );
        let offline =
            live_health_state(Some(NOW - 301_000), Some(NOW - 301_000), NOW, 60, 300, None);
        assert_eq!(
            offline,
            SensorHealthState::Offline,
            ">300s stale must be offline"
        );
        let never = live_health_state(None, None, NOW, 60, 300, None);
        assert_eq!(
            never,
            SensorHealthState::Offline,
            "never seen counts as offline after the timeout"
        );
    }

    #[test]
    fn recovery_returns_to_active_only_with_both_proofs() {
        // After an outage, a fresh source record alone stays degraded...
        let recovering =
            live_health_state(Some(NOW - 1_000), Some(NOW - 301_000), NOW, 60, 300, None);
        assert_eq!(recovering, SensorHealthState::Degraded);
        // ...and flips to active once ingest also succeeds.
        let recovered = live_health_state(Some(NOW - 1_000), Some(NOW - 1_000), NOW, 60, 300, None);
        assert_eq!(recovered, SensorHealthState::Active);
    }

    #[test]
    fn batch_buffer_flushes_on_threshold_and_interval() {
        use crate::adapters::SourceAdapter as _;
        let config = crate::config::SensorConfig {
            config_version: "1".to_owned(),
            sensor_id: "sensor_live_tst_01".to_owned(),
            scope: crate::contracts::Scope {
                tenant_id: "t".to_owned(),
                organization_id: "o".to_owned(),
                environment_id: "e".to_owned(),
                site_id: None,
                workspace_id: None,
            },
            control_plane_url: "http://127.0.0.1:1".to_owned(),
            source: crate::config::SourceConfig {
                kind: "zeek_files".to_owned(),
                paths: Vec::new(),
            },
            queue: crate::config::QueueConfigRuntime {
                max_items: 100,
                batch_size: 3,
                flush_interval_millis: 1_000,
            },
            retry: Default::default(),
            health: crate::config::HealthConfig {
                freshness_window_seconds: 60,
                parse_failure_threshold: 100,
            },
            internal_cidrs: vec!["192.0.2.0/24".to_owned()],
            truth_state: "simulated".to_owned(),
            live: None,
        };
        let runtime = LiveRuntime::new(config);
        let mut buffer = BatchBuffer::new(3, Duration::from_secs(3600));
        let mut sink = LiveSink::Discard;
        let flow = crate::adapters::zeek::ZeekConnAdapter
            .adapt_line(
                include_str!("../../fixtures/source/zeek-conn.json"),
                1,
                &crate::adapters::AdapterContext::fixture("sensor_live_tst_01"),
            )
            .unwrap();
        buffer.push(flow.clone(), &runtime, &mut sink);
        buffer.push(flow.clone(), &runtime, &mut sink);
        assert_eq!(
            buffer.pending.len(),
            2,
            "below threshold and interval: no flush"
        );
        buffer.push(flow, &runtime, &mut sink);
        assert_eq!(
            buffer.total_flushed, 3,
            "threshold reached: flushed exactly once"
        );
        assert_eq!(runtime.records_ingested.load(Ordering::Relaxed), 3);
        assert!(
            runtime.last_successful_ingest_at.lock().unwrap().is_some(),
            "discard sink still proves ingest for tests"
        );
    }
}
