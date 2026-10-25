//! Live orchestrator (`--watch`): watcher thread -> pipeline -> bounded
//! queue -> stages thread (sliding-window detections + batching + persistence)
//! -> health/heartbeat/stats ticker. Clean shutdown drains everything.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use crate::adapters::AdapterContext;
use crate::config::{LiveConfig, SensorConfig};
use crate::contracts::CanonicalRecord;
use crate::detection::{DetectionContext, RuleOutcome};
use crate::runtime::transport::HttpTransport;

use super::pipeline::{PipelineStats, StreamingPipeline};
use super::sliding_window::SlidingWindows;
use super::watcher::watch_logs;
use super::{live_health_state, BatchBuffer, LiveRuntime, LiveSink};

const WATCHED_LOGS: [&str; 3] = ["conn.log", "dns.log", "ssl.log"];
const STAGE_TICK: Duration = Duration::from_millis(250);

pub struct LiveOptions {
    pub watch_dir: String,
    /// When set, batches POST to the control plane; otherwise local sink.
    pub backend_url: Option<String>,
    /// Path to a credential JSON file carrying {"token": "..."}.
    pub sensor_credential: Option<String>,
    pub stats_interval_override: Option<u64>,
    /// Local JSONL sink path (tests / air-gapped collection).
    pub out_file: Option<String>,
    /// Tests inject baseline/allowlists.
    pub detection_context: DetectionContext,
    /// Tests stop automatically after this duration.
    pub run_for: Option<Duration>,
    /// Ingest clock: Wall in production; Deterministic makes canonical bytes
    /// exactly equal batch mode (integration tests).
    pub ingest_clock: crate::adapters::IngestClock,
}

impl LiveOptions {
    pub fn from_config(config: &SensorConfig, watch_dir: Option<String>) -> Self {
        let live = config.live.clone().unwrap_or_default();
        Self {
            watch_dir: watch_dir.unwrap_or_else(|| live.watch_dir.clone()),
            backend_url: Some(config.control_plane_url.clone()),
            sensor_credential: None,
            stats_interval_override: None,
            out_file: None,
            detection_context: DetectionContext::default(),
            run_for: None,
            ingest_clock: crate::adapters::IngestClock::Wall,
        }
    }

    pub fn local(out_file: &str) -> Self {
        Self {
            watch_dir: String::new(),
            backend_url: None,
            sensor_credential: None,
            stats_interval_override: None,
            out_file: Some(out_file.to_owned()),
            detection_context: DetectionContext::default(),
            run_for: None,
            ingest_clock: crate::adapters::IngestClock::Wall,
        }
    }
}

fn live_adapter_context(
    config: &SensorConfig,
    ingest_clock: crate::adapters::IngestClock,
) -> AdapterContext {
    let mut context = AdapterContext::fixture(&config.sensor_id);
    context.scope = config.scope.clone();
    context.source_type = crate::contracts::SourceType::Zeek;
    context.truth_state = match config.truth_state.as_str() {
        "provider_observed" => crate::contracts::TruthState::ProviderObserved,
        _ => crate::contracts::TruthState::Simulated,
    };
    context.collection_mode = crate::contracts::CollectionMode::NativeEvent;
    context.ingest_clock = ingest_clock;
    context.zoning = crate::adapters::ZoningConfig {
        internal_cidrs: config
            .internal_cidrs
            .iter()
            .filter_map(|cidr| crate::adapters::Cidr::parse(cidr).ok())
            .collect(),
    };
    context
}

fn build_sink(options: &LiveOptions, config: &SensorConfig) -> Result<LiveSink, String> {
    match (&options.backend_url, &options.out_file) {
        (Some(url), _) => {
            if !crate::runtime::legacy_backend_registered() {
                return Err("N1 live backend is not registered; use the explicit persisted N1Delivery qualification bridge".into());
            }
            let token = options
                .sensor_credential
                .as_ref()
                .map(|path| std::fs::read_to_string(path).unwrap_or_default())
                .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
                .and_then(|value| {
                    value
                        .get("token")
                        .and_then(|token| token.as_str())
                        .map(str::to_owned)
                })
                .unwrap_or_default();
            let retry = crate::config::RetryConfigFile::default();
            let _ = &config.retry;
            Ok(LiveSink::Backend(HttpTransport::new(
                url,
                &token,
                retry.into(),
            )))
        }
        (None, Some(path)) => {
            let appender = crate::storage::atomic::JsonlAppender::open(std::path::Path::new(path))
                .map_err(|error| format!("cannot open live sink {path}: {error}"))?;
            Ok(LiveSink::Local(appender))
        }
        (None, None) => Ok(LiveSink::Discard),
    }
}

/// Run live mode until `stop` flips true (or `run_for` elapses). Blocks;
/// returns the runtime for post-run assertions.
pub fn run_live(
    mut config: SensorConfig,
    mut options: LiveOptions,
    stop: &AtomicBool,
) -> Result<Arc<LiveRuntime>, String> {
    let mut live = config.live.clone().unwrap_or_default();
    live.watch_dir = options.watch_dir.clone();
    if let Some(interval) = options.stats_interval_override {
        live.stats_interval_seconds = interval;
    }
    options.watch_dir = live.watch_dir.clone();
    config.live = Some(live.clone());

    let context = live_adapter_context(&config, options.ingest_clock);
    let runtime = Arc::new(LiveRuntime::new(config.clone()));
    let mut sink = build_sink(&options, &config)?;
    let stats = Arc::new(PipelineStats::new());
    let detection_context = options.detection_context.clone();

    // Watcher + pipeline thread: log lines -> canonical records -> queue.
    let queue = Arc::clone(&runtime.queue);
    let watch_dir = options.watch_dir.clone();
    let stats_for_watcher = Arc::clone(&stats);
    let stop_for_watcher = Arc::new(AtomicBool::new(false));
    let watcher_stop = Arc::clone(&stop_for_watcher);
    let watcher = std::thread::spawn(move || {
        let mut pipeline = StreamingPipeline::new(context, queue, stats_for_watcher);
        if let Err(error) = watch_logs(
            std::path::Path::new(&watch_dir),
            &WATCHED_LOGS,
            &watcher_stop,
            |name, lines| {
                pipeline.ingest_lines(name, lines, 0);
            },
        ) {
            eprintln!("[live] watcher failed: {error}");
        }
    });

    // Stages thread: queue -> windows + batch buffer; detection ticks;
    // periodic flush; heartbeat + stats.
    let started = Instant::now();
    let mut windows = SlidingWindows::new();
    let mut buffer = BatchBuffer::new(
        live.batch_max_records,
        Duration::from_secs(live.batch_interval_seconds),
    );
    let mut last_stats = Instant::now();
    let stats_seconds = live.stats_interval_seconds.max(1) as f64;
    loop {
        let external_stop = stop.load(Ordering::SeqCst);
        let timed_out = options
            .run_for
            .is_some_and(|duration| started.elapsed() >= duration);
        if external_stop || timed_out {
            stop_for_watcher.store(true, Ordering::SeqCst);
            break;
        }
        // Drain the queue into windows + batch buffer.
        while let Some(record) = runtime.queue.try_recv() {
            runtime.note_source_record(record.observed_at());
            windows.observe(record.clone());
            buffer.push(record, &runtime, &mut sink);
        }
        // Detection tick: fire on window closure.
        for outcome in windows.tick(&detection_context) {
            match outcome {
                RuleOutcome::Detection(detection) => {
                    if let Ok(mut guard) = runtime.last_detection.lock() {
                        *guard = Some(detection.rule_id.clone());
                    }
                    buffer.push(CanonicalRecord::Detection(detection), &runtime, &mut sink);
                }
                RuleOutcome::Suppressed {
                    rule_id,
                    subject,
                    reason,
                    evidence_ids,
                    matched_facts,
                    ..
                } => {
                    // Allowlist/warm-up matches persist as auditable
                    // provider_verified evidence records — never silent drops.
                    let evidence = crate::detection::build_suppression_record(
                        &config.scope,
                        &config.sensor_id,
                        &rule_id,
                        &subject,
                        reason,
                        evidence_ids,
                        matched_facts,
                    );
                    buffer.push(CanonicalRecord::Detection(evidence), &runtime, &mut sink);
                }
                RuleOutcome::NoMatch => {}
            }
        }
        // Interval flush (records may sit below the size threshold).
        if buffer.pending_len() > 0
            && buffer.last_flush_elapsed() >= Duration::from_secs(live.batch_interval_seconds)
        {
            buffer.flush(&runtime, &mut sink);
        }
        // Health is evaluated on every loop tick (evidence-gated, cheap) so
        // the reported state is always current; stats/heartbeat print on
        // their own slower interval.
        let _current = runtime.evaluate_health(&live);
        // Heartbeat + stats tick.
        if last_stats.elapsed() >= Duration::from_secs(live.stats_interval_seconds.max(1)) {
            let line = health_tick(&runtime, &live, &mut sink);
            eprintln!("{line}");
            runtime.reset_rate_window(stats_seconds);
            last_stats = Instant::now();
        }
        std::thread::sleep(STAGE_TICK);
    }
    // Clean shutdown: stop the watcher (it drains its files), join, then
    // flush everything still queued.
    watcher.join().map_err(|_| "watcher thread panicked")?;
    while let Some(record) = runtime.queue.try_recv() {
        runtime.note_source_record(record.observed_at());
        windows.observe(record.clone());
        buffer.push(record, &runtime, &mut sink);
    }
    for outcome in windows.tick(&detection_context) {
        if let RuleOutcome::Detection(detection) = outcome {
            if let Ok(mut guard) = runtime.last_detection.lock() {
                *guard = Some(detection.rule_id.clone());
            }
            buffer.push(CanonicalRecord::Detection(detection), &runtime, &mut sink);
        }
    }
    buffer.flush(&runtime, &mut sink);
    // Post-shutdown evaluation so the final reported state includes the
    // drain's ingest proof.
    let _final = runtime.evaluate_health(&live);
    Ok(runtime)
}

/// Health + heartbeat + one stats JSON line (stderr contract).
pub fn health_tick(runtime: &LiveRuntime, live: &LiveConfig, sink: &mut LiveSink) -> String {
    let state = runtime.evaluate_health(live);
    if let LiveSink::Backend(transport) = sink {
        let body = serde_json::json!({
            "runtimeState": state.as_str(),
            "queueDepth": runtime.queue.backpressure_events(),
            "droppedRecords": 0,
        });
        let path = format!(
            "/api/network/v1/sensors/{}/heartbeat",
            runtime.config.sensor_id
        );
        if let Err(error) = transport.post_json(&path, &body) {
            eprintln!("[live] heartbeat failed: {error}");
        }
    }
    runtime.stats_line(
        state,
        Duration::from_secs(live.stats_interval_seconds.max(1)),
    )
}

/// Live health with transport-error mapping (used by tests and callers that
/// track the last transport failure).
pub fn health_with_transport(
    runtime: &LiveRuntime,
    live: &LiveConfig,
    error: Option<crate::runtime::health::TransportErrorKind>,
) -> crate::runtime::health::SensorHealthState {
    let now_millis = chrono::Utc::now().timestamp_millis();
    let source = runtime
        .last_source_record_at
        .lock()
        .ok()
        .and_then(|guard| *guard);
    let ingest = runtime
        .last_successful_ingest_at
        .lock()
        .ok()
        .and_then(|guard| *guard);
    live_health_state(
        source,
        ingest,
        now_millis,
        live.window_warn_after_seconds,
        live.window_offline_after_seconds,
        error,
    )
}
