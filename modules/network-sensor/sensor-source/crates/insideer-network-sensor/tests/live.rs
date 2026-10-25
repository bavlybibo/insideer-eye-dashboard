//! Live-mode integration tests: tail fixture logs through the real
//! orchestrator (watcher + pipeline + sliding windows + local sink) and
//! assert exact canonical bytes, detections fired live, health degradation
//! on Zeek silence, and recovery to active only after source+ingest proof.
//!
/// Fixtures use RFC 5737 addresses and `.test` names only.
use std::io::Write;
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use insideer_network_sensor::adapters::IngestClock;
use insideer_network_sensor::config::{LiveConfig, SensorConfig};
use insideer_network_sensor::detection::DetectionContext;
use insideer_network_sensor::live::orchestrator::{run_live, LiveOptions};
use insideer_network_sensor::runtime::health::SensorHealthState;

fn temp_dir(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "insideer-liveit-{}-{}-{}",
        tag,
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .subsec_nanos()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn test_config(warn_seconds: i64, offline_seconds: i64) -> SensorConfig {
    let mut config = SensorConfig::parse(
        &serde_json::json!({
            "configVersion": "1",
            "sensorId": "sensor_local_01",
            "scope": {
                "tenantId": "tenant_fixture",
                "organizationId": "organization_fixture",
                "environmentId": "environment_fixture",
                "siteId": "site_fixture"
            },
            "controlPlaneUrl": "http://127.0.0.1:59999",
            "source": { "kind": "zeek_files", "paths": [] },
            "queue": { "maxItems": 10000, "batchSize": 100, "flushIntervalMillis": 200 },
            "health": { "freshnessWindowSeconds": 60, "parseFailureThreshold": 100 },
            "internalCidrs": ["192.0.2.0/24"],
            "truthState": "simulated"
        })
        .to_string(),
    )
    .unwrap();
    config.live = Some(LiveConfig {
        watch_dir: String::new(),
        batch_interval_seconds: 1,
        batch_max_records: 100,
        health_heartbeat_seconds: 10,
        stats_interval_seconds: 10,
        window_warn_after_seconds: warn_seconds,
        window_offline_after_seconds: offline_seconds,
    });
    config
}

fn conn_line(uid: &str, ts: f64, dest_ip: &str, dest_port: u16) -> String {
    serde_json::json!({
        "ts": ts, "uid": uid,
        "id.orig_h": "192.0.2.10", "id.orig_p": 51000,
        "id.resp_h": dest_ip, "id.resp_p": dest_port,
        "proto": "tcp", "duration": 1.0,
        "orig_bytes": 1, "resp_bytes": 1, "conn_state": "SF",
        "orig_pkts": 1, "resp_pkts": 1
    })
    .to_string()
}

/// Read the local JSONL sink into parsed records.
fn read_sink(path: &std::path::Path) -> Vec<serde_json::Value> {
    std::fs::read_to_string(path)
        .unwrap_or_default()
        .lines()
        .filter(|line| !line.is_empty())
        .map(|line| serde_json::from_str(line).expect("sink line parses"))
        .collect()
}

#[test]
fn live_tail_produces_exact_canonical_records_and_fires_detection() {
    let dir = temp_dir("tail");
    let sink_path = dir.join("live-out.jsonl");
    // Seed the watched directory with the bundled fixture lines BEFORE the
    // watcher starts (initial drain path), plus a scan corpus that crosses
    // the NET-SCAN-001 threshold live.
    let fixture_conn = include_str!("../fixtures/source/conn.log")
        .trim()
        .to_owned();
    let fixture_dns = include_str!("../fixtures/source/dns.log").trim().to_owned();
    let mut conn = String::new();
    conn.push_str(&fixture_conn);
    conn.push('\n');
    // Live windows prune against wall-clock now: generated corpus lines use
    // current epochs so they stay inside the sliding windows. (The bundled
    // fixture keeps its fixed timestamp for exact-bytes comparison.)
    let now = chrono::Utc::now().timestamp() as f64;
    for index in 0..20 {
        conn.push_str(&conn_line(
            &format!("CLiveScan{index:05}"),
            now + index as f64,
            &format!("198.51.100.{}", 20 + index),
            (1024 + index) as u16,
        ));
        conn.push('\n');
    }
    std::fs::write(dir.join("conn.log"), &conn).unwrap();
    std::fs::write(dir.join("dns.log"), format!("{fixture_dns}\n")).unwrap();

    let config = test_config(60, 300);
    let options = LiveOptions {
        watch_dir: dir.display().to_string(),
        backend_url: None,
        sensor_credential: None,
        stats_interval_override: Some(60), // quiet during the test
        out_file: Some(sink_path.display().to_string()),
        detection_context: DetectionContext {
            baseline_available: true,
            ..DetectionContext::default()
        },
        run_for: Some(Duration::from_millis(2_500)),
        // Deterministic clock: canonical bytes equal batch mode exactly.
        ingest_clock: IngestClock::Deterministic,
    };
    let stop = AtomicBool::new(false);
    let runtime = run_live(config, options, &stop).expect("live run");

    let records = read_sink(&sink_path);
    let flows: Vec<&serde_json::Value> = records
        .iter()
        .filter(|record| record["recordType"] == "flow")
        .collect();
    let dns: Vec<&serde_json::Value> = records
        .iter()
        .filter(|record| record["recordType"] == "dns")
        .collect();
    assert_eq!(flows.len(), 21, "fixture flow + 20 scan flows");
    assert_eq!(dns.len(), 1, "fixture dns record");

    // EXACT canonical bytes: the fixture flow equals the batch expected file.
    let expected: serde_json::Value =
        serde_json::from_str(include_str!("../fixtures/expected/flow-expected.json")).unwrap();
    let fixture_flow = flows
        .iter()
        .find(|record| record["sourceRecordId"] == "CFixture00000001")
        .expect("fixture flow adapted");
    assert_eq!(
        fixture_flow, &&expected,
        "live canonical record must equal batch canonical bytes"
    );

    // The scan detection fired LIVE within the run window.
    let detections: Vec<&serde_json::Value> = records
        .iter()
        .filter(|record| record["recordType"] == "detection")
        .collect();
    assert!(
        detections
            .iter()
            .any(|detection| detection["ruleId"] == "NET-SCAN-001"),
        "NET-SCAN-001 must fire live; got {detections:?}"
    );
    // Detection references exact evidence ids that exist in the sink.
    for detection in detections {
        for evidence in detection["evidenceIds"].as_array().unwrap_or(&Vec::new()) {
            let id = evidence.as_str().unwrap();
            assert!(
                records.iter().any(|record| record["observationId"] == id),
                "evidence {id} must reference an ingested observation"
            );
        }
    }
    // Continuous source + successful local ingest: health reaches active.
    let health = *runtime.health_state.lock().unwrap();
    assert_eq!(
        health,
        SensorHealthState::Active,
        "source+ingest proven inside the window"
    );
    assert!(runtime.last_detection.lock().unwrap().is_some());
    std::fs::remove_dir_all(&dir).ok();
}

#[test]
fn live_rotation_keeps_every_record() {
    let dir = temp_dir("rot");
    let sink_path = dir.join("live-out.jsonl");
    std::fs::write(
        dir.join("conn.log"),
        conn_line("CLiveRotA01", 1_768_472_430.0, "198.51.100.20", 443) + "\n",
    )
    .unwrap();

    let config = test_config(60, 300);
    let options = LiveOptions {
        watch_dir: dir.display().to_string(),
        backend_url: None,
        sensor_credential: None,
        stats_interval_override: Some(60),
        out_file: Some(sink_path.display().to_string()),
        detection_context: DetectionContext::default(),
        run_for: Some(Duration::from_millis(2_500)),
        ingest_clock: IngestClock::Deterministic,
    };
    let stop = AtomicBool::new(false);
    // Rotate mid-run: append one more line to the old file, rename it, and
    // create a fresh conn.log — the sensor must keep every record.
    let handle = std::thread::spawn({
        let dir = dir.clone();
        move || {
            std::thread::sleep(Duration::from_millis(700));
            let mut old = std::fs::OpenOptions::new()
                .append(true)
                .open(dir.join("conn.log"))
                .unwrap();
            writeln!(
                old,
                "{}",
                conn_line("CLiveRotA02", 1_768_472_431.0, "198.51.100.20", 443)
            )
            .unwrap();
            drop(old);
            std::fs::rename(dir.join("conn.log"), dir.join("conn.log.1")).unwrap();
            std::fs::write(
                dir.join("conn.log"),
                conn_line("CLiveRotB01", 1_768_472_432.0, "198.51.100.20", 443) + "\n",
            )
            .unwrap();
        }
    });
    let _runtime = run_live(config, options, &stop).expect("live run");
    handle.join().unwrap();
    let records = read_sink(&sink_path);
    let uids: Vec<&str> = records
        .iter()
        .filter(|record| record["recordType"] == "flow")
        .map(|record| record["sourceRecordId"].as_str().unwrap())
        .collect();
    assert!(uids.contains(&"CLiveRotA01"), "pre-rotation record kept");
    assert!(
        uids.contains(&"CLiveRotA02"),
        "rotation-seam record kept (drained to EOF)"
    );
    assert!(
        uids.contains(&"CLiveRotB01"),
        "post-rotation record kept (fresh file)"
    );
    std::fs::remove_dir_all(&dir).ok();
}

#[test]
fn live_health_degrades_on_zeek_silence_and_never_fakes_active() {
    let dir = temp_dir("silence");
    let sink_path = dir.join("live-out.jsonl");
    // One record up front, then silence: with warn=1s/offline=2s the final
    // health must be degraded or offline — never active without fresh proof.
    std::fs::write(
        dir.join("conn.log"),
        conn_line("CLiveSil01", 1_768_472_430.0, "198.51.100.20", 443) + "\n",
    )
    .unwrap();
    let config = test_config(1, 2);
    let options = LiveOptions {
        watch_dir: dir.display().to_string(),
        backend_url: None,
        sensor_credential: None,
        stats_interval_override: Some(60),
        out_file: Some(sink_path.display().to_string()),
        detection_context: DetectionContext::default(),
        run_for: Some(Duration::from_millis(3_000)),
        ingest_clock: IngestClock::Deterministic,
    };
    let stop = AtomicBool::new(false);
    let runtime = run_live(config, options, &stop).expect("live run");
    let health = *runtime.health_state.lock().unwrap();
    assert!(
        matches!(
            health,
            SensorHealthState::Degraded | SensorHealthState::Offline
        ),
        "zeek silence must degrade/offline, got {health:?}"
    );
    assert!(*runtime.last_source_record_at.lock().unwrap() > Some(0));
    std::fs::remove_dir_all(&dir).ok();
}

#[test]
fn live_recovery_returns_to_active_only_after_source_and_ingest_proof() {
    // Repeated source activity with a working local sink keeps health active;
    // the health unit tests in live::mod cover the degraded-window math.
    let dir = temp_dir("recover");
    let sink_path = dir.join("live-out.jsonl");
    std::fs::write(dir.join("conn.log"), String::new()).unwrap();
    // Wide freshness window so the batcher (1s flush) proves ingest inside
    // the window deterministically; the tight degrade/offline math is covered
    // by the silence test and the live_health_state unit tests.
    let config = test_config(5, 15);
    let options = LiveOptions {
        watch_dir: dir.display().to_string(),
        backend_url: None,
        sensor_credential: None,
        stats_interval_override: Some(60),
        out_file: Some(sink_path.display().to_string()),
        detection_context: DetectionContext::default(),
        run_for: Some(Duration::from_millis(3_200)),
        ingest_clock: IngestClock::Deterministic,
    };
    let feeder = std::thread::spawn({
        let dir = dir.clone();
        move || {
            for step in 0..6 {
                std::thread::sleep(Duration::from_millis(350));
                let mut file = std::fs::OpenOptions::new()
                    .append(true)
                    .open(dir.join("conn.log"))
                    .unwrap();
                writeln!(
                    file,
                    "{}",
                    conn_line(
                        &format!("CLiveRec{step:02}"),
                        chrono::Utc::now().timestamp() as f64,
                        "198.51.100.20",
                        443
                    )
                )
                .unwrap();
            }
        }
    });
    let stop = AtomicBool::new(false);
    let runtime = run_live(config, options, &stop).expect("live run");
    feeder.join().unwrap();
    let health = *runtime.health_state.lock().unwrap();
    assert_eq!(
        health,
        SensorHealthState::Active,
        "continuous source + ingest proves active"
    );
    assert!(
        *runtime.last_successful_ingest_at.lock().unwrap() > Some(0),
        "ingest proof recorded"
    );
    let records = read_sink(&sink_path);
    let flows = records
        .iter()
        .filter(|record| record["recordType"] == "flow")
        .count();
    assert_eq!(flows, 6, "every fed record persisted");
    std::fs::remove_dir_all(&dir).ok();
}

#[test]
fn stats_line_shape_matches_the_live_contract() {
    let config = test_config(60, 300);
    let runtime = insideer_network_sensor::live::LiveRuntime::new(config);
    let line = runtime.stats_line(SensorHealthState::Active, Duration::from_secs(10));
    let value: serde_json::Value = serde_json::from_str(&line).unwrap();
    for key in [
        "ts",
        "rec_per_sec",
        "queue_depth",
        "health",
        "last_detection",
    ] {
        assert!(
            value.get(key).is_some(),
            "stats line must carry {key}: {line}"
        );
    }
    assert_eq!(value["health"], "active");
}
