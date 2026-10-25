//! Sensor binary entrypoint.
//!
//! Subcommands:
//! - `--self-test` runs adapters over bundled fixtures, prints canonical JSON
//!   + SHA-256, exits non-zero on any mismatch (bonus A).
//! - `--watch DIR` live capture: tails Zeek conn/dns/ssl.log, streams
//!   canonical records, fires sliding-window detections, persists batches,
//!   and reports evidence-gated health/heartbeat/stats (see --help).
//! - `--ingest DIR` adapts a directory of Zeek JSON logs into canonical
//!   records (JSON lines on stdout).
//! - `--replay DIR` replays `DIR/capture.pcap` through the pinned Zeek
//!   container and emits deterministic canonical records.
//! - `--fixturegen SCENARIO.yaml OUT_DIR` emits Zeek conn/dns/ssl fixtures
//!   from a YAML scenario (bonus E).
//! - `--gen-pcap SCENARIO.yaml OUT.pcap` builds a synthetic PCAP from a
//!   scenario for replay qualification.

use std::io::Write;
use std::process::ExitCode;

use insideer_network_sensor::adapters::replay::{ingest_zeek_dir, replay_pcap, PINNED_ZEEK_IMAGE};
use insideer_network_sensor::adapters::AdapterContext;
use insideer_network_sensor::contracts::CanonicalRecord;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().collect();
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("error: {message}");
            ExitCode::FAILURE
        }
    }
}

fn run(args: &[String]) -> Result<(), String> {
    let flag = args.get(1).map(String::as_str).unwrap_or("--help");
    match flag {
        "--help" | "-h" => {
            println!(
                "insideer-network-sensor {}",
                insideer_network_sensor::SENSOR_VERSION
            );
            println!("usage: insideer-network-sensor [--self-test | --ingest DIR | --replay DIR | --fixturegen SCEN.yaml OUT_DIR | --gen-pcap SCEN.yaml OUT.pcap]");
            Ok(())
        }
        "--version" | "-V" => {
            println!(
                "insideer-network-sensor {}",
                insideer_network_sensor::SENSOR_VERSION
            );
            Ok(())
        }
        "--self-test" => run_self_test(),
        "--watch" => run_watch(args),
        "--perf" => run_perf(args),
        "--ingest" => {
            let dir = args.get(2).ok_or("--ingest requires a directory")?;
            let context = AdapterContext::fixture("sensor_local_01");
            let records = ingest_zeek_dir(std::path::Path::new(dir), &context)
                .map_err(|error| error.to_string())?;
            emit_records(records)
        }
        "--replay" => {
            let dir = args
                .get(2)
                .ok_or("--replay requires a directory containing capture.pcap")?;
            let context = AdapterContext::fixture("sensor_local_01");
            let records = replay_pcap(std::path::Path::new(dir), PINNED_ZEEK_IMAGE, &context)
                .map_err(|error| error.to_string())?;
            emit_records(records)
        }
        "--fixturegen" => {
            let scenario_path = args
                .get(2)
                .ok_or("--fixturegen requires SCENARIO.yaml OUT_DIR")?;
            let out_dir = args.get(3).ok_or("--fixturegen requires an OUT_DIR")?;
            run_fixturegen(
                std::path::Path::new(scenario_path),
                std::path::Path::new(out_dir),
            )
        }
        "--gen-pcap" => {
            let scenario_path = args
                .get(2)
                .ok_or("--gen-pcap requires SCENARIO.yaml OUT.pcap")?;
            let out_path = args.get(3).ok_or("--gen-pcap requires OUT.pcap")?;
            let yaml = std::fs::read_to_string(scenario_path).map_err(|error| error.to_string())?;
            let scenario = insideer_network_sensor::fixturegen::parse_scenario(&yaml)
                .map_err(|error| error.to_string())?;
            let count = insideer_network_sensor::pcap::write_pcap(
                std::path::Path::new(out_path),
                &scenario,
            )
            .map_err(|error| error.to_string())?;
            println!("wrote {count} packets to {out_path}");
            Ok(())
        }
        other => Err(format!("unknown flag {other:?}; try --help")),
    }
}

fn run_perf(args: &[String]) -> Result<(), String> {
    // usage: --perf [--rate N] [--duration SECONDS] [--report PATH]
    let mut rate: usize = 5_000;
    let mut duration_seconds: u64 = 60;
    let mut report: Option<String> = None;
    let mut index = 2;
    while index + 1 < args.len() + 1 {
        match args.get(index).map(String::as_str) {
            Some("--rate") => {
                rate = args
                    .get(index + 1)
                    .and_then(|value| value.parse().ok())
                    .ok_or("--rate requires a number")?;
                index += 2;
            }
            Some("--duration") => {
                duration_seconds = args
                    .get(index + 1)
                    .and_then(|value| value.parse().ok())
                    .ok_or("--duration requires seconds")?;
                index += 2;
            }
            Some("--report") => {
                report = args.get(index + 1).cloned();
                index += 2;
            }
            _ => break,
        }
    }
    let summary = insideer_network_sensor::perf::run(rate, duration_seconds)?;
    println!(
        "{}",
        serde_json::to_string_pretty(&summary).map_err(|error| error.to_string())?
    );
    if let Some(path) = report {
        let parent = std::path::Path::new(&path)
            .parent()
            .filter(|dir| !dir.as_os_str().is_empty())
            .map(std::path::Path::to_path_buf)
            .unwrap_or_default();
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(&parent).map_err(|error| error.to_string())?;
        }
        std::fs::write(
            &path,
            serde_json::to_vec_pretty(&summary).map_err(|error| error.to_string())?,
        )
        .map_err(|error| error.to_string())?;
        println!("report written: {path}");
    }
    if summary.silent_loss() {
        return Err("perf run recorded silent loss: accounting identity violated".to_owned());
    }
    if summary.sustained_records_per_second < rate as f64 {
        return Err(format!(
            "throughput {} below target {rate}",
            summary.sustained_records_per_second
        ));
    }
    Ok(())
}

/// `--watch DIR [--config PATH] [--backend URL] [--sensor-credential FILE]
///         [--stats-interval N] [--out FILE]`
///
/// Live capture: tails conn/dns/ssl.log under DIR, adapts lines to canonical
/// records live, fires sliding-window detections, persists batches (backend
/// or local JSONL), reports evidence-gated health + heartbeat + stats.
fn run_watch(args: &[String]) -> Result<(), String> {
    let dir = args.get(2).ok_or("--watch requires a directory")?;
    let mut config_path = None;
    let mut backend: Option<String> = None;
    let mut credential: Option<String> = None;
    let mut stats_interval: Option<u64> = None;
    let mut out_file: Option<String> = None;
    let mut index = 3;
    while index < args.len() {
        match args[index].as_str() {
            "--config" => {
                config_path = args.get(index + 1).cloned();
                index += 2;
            }
            "--backend" => {
                backend = args.get(index + 1).cloned();
                index += 2;
            }
            "--sensor-credential" => {
                credential = args.get(index + 1).cloned();
                index += 2;
            }
            "--stats-interval" => {
                stats_interval = args.get(index + 1).and_then(|value| value.parse().ok());
                index += 2;
            }
            "--out" => {
                out_file = args.get(index + 1).cloned();
                index += 2;
            }
            other => return Err(format!("unknown --watch flag {other:?}")),
        }
    }
    let config = match config_path {
        Some(path) => {
            insideer_network_sensor::config::SensorConfig::load(std::path::Path::new(&path))
                .map_err(|error| error.to_string())?
        }
        None => {
            // Default lab config: fixture scope, simulated truth (live capture
            // must pass provider_observed explicitly via config).
            let mut config = insideer_network_sensor::config::SensorConfig::parse(
                &serde_json::json!({
                    "configVersion": "1",
                    "sensorId": "sensor_live_default_01",
                    "scope": {
                        "tenantId": "tenant_lab",
                        "organizationId": "org_lab",
                        "environmentId": "env_lab"
                    },
                    "controlPlaneUrl": "http://127.0.0.1:59999",
                    "source": { "kind": "zeek_files", "paths": [] },
                    "queue": { "maxItems": 10000, "batchSize": 100, "flushIntervalMillis": 1000 },
                    "health": { "freshnessWindowSeconds": 60, "parseFailureThreshold": 100 },
                    "internalCidrs": ["192.0.2.0/24"],
                    "truthState": "simulated"
                })
                .to_string(),
            )
            .map_err(|error| error.to_string())?;
            config.live = Some(insideer_network_sensor::config::LiveConfig::default());
            config
        }
    };
    let mut options = insideer_network_sensor::live::orchestrator::LiveOptions::from_config(
        &config,
        Some(dir.to_owned()),
    );
    if backend.is_some() {
        options.backend_url = backend;
    } else if out_file.is_some() {
        options.backend_url = None;
    }
    options.sensor_credential = credential;
    options.stats_interval_override = stats_interval;
    options.out_file = out_file;
    let stop = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    {
        let stop = std::sync::Arc::clone(&stop);
        ctrlc::set_handler(move || {
            stop.store(true, std::sync::atomic::Ordering::SeqCst);
        })
        .map_err(|error| format!("signal handler: {error}"))?;
    }
    eprintln!("[live] watching {dir:?} (ctrl-c to stop)");
    let runtime = insideer_network_sensor::live::orchestrator::run_live(config, options, &stop)?;
    let health = *runtime
        .health_state
        .lock()
        .map_err(|_| "health lock poisoned")?;
    eprintln!(
        "[live] stopped: health={} records_ingested={}",
        health.as_str(),
        runtime
            .records_ingested
            .load(std::sync::atomic::Ordering::Relaxed)
    );
    Ok(())
}

fn run_self_test() -> Result<(), String> {
    let results = insideer_network_sensor::selftest::run_self_test();
    let mut stdout = std::io::stdout().lock();
    for result in &results {
        if result.passed {
            writeln!(
                stdout,
                "{{\"adapter\":\"{}\",\"sha256\":\"{}\",\"status\":\"pass\",\"record\":{}}}",
                result.adapter, result.sha256, result.canonical_json
            )
            .map_err(|error| error.to_string())?;
        } else {
            writeln!(
                stdout,
                "{{\"adapter\":\"{}\",\"status\":\"fail\",\"detail\":{}}}",
                result.adapter,
                serde_json::to_string(&result.detail).unwrap_or_default()
            )
            .map_err(|error| error.to_string())?;
        }
    }
    if insideer_network_sensor::selftest::all_passed(&results) {
        Ok(())
    } else {
        Err("self-test failed; see statuses above".to_owned())
    }
}

fn run_fixturegen(
    scenario_path: &std::path::Path,
    out_dir: &std::path::Path,
) -> Result<(), String> {
    let yaml = std::fs::read_to_string(scenario_path).map_err(|error| error.to_string())?;
    let scenario = insideer_network_sensor::fixturegen::parse_scenario(&yaml)
        .map_err(|error| error.to_string())?;
    let (conn, dns, ssl) = insideer_network_sensor::fixturegen::generate(&scenario);
    std::fs::create_dir_all(out_dir).map_err(|error| error.to_string())?;
    write_lines(&out_dir.join("conn.log"), &conn)?;
    write_lines(&out_dir.join("dns.log"), &dns)?;
    write_lines(&out_dir.join("ssl.log"), &ssl)?;
    println!(
        "wrote {} conn, {} dns, {} ssl lines to {}",
        conn.len(),
        dns.len(),
        ssl.len(),
        out_dir.display()
    );
    Ok(())
}

fn write_lines(path: &std::path::Path, lines: &[String]) -> Result<(), String> {
    let mut file = std::fs::File::create(path).map_err(|error| error.to_string())?;
    for line in lines {
        writeln!(file, "{line}").map_err(|error| error.to_string())?;
    }
    file.flush().map_err(|error| error.to_string())
}

fn emit_records(
    records: Vec<Result<CanonicalRecord, insideer_network_sensor::adapters::AdapterError>>,
) -> Result<(), String> {
    let mut stdout = std::io::stdout().lock();
    let mut failures = 0u64;
    for record in records {
        match record {
            Ok(record) => {
                let canonical =
                    serde_json::to_string(&record).map_err(|error| error.to_string())?;
                writeln!(stdout, "{canonical}").map_err(|error| error.to_string())?;
            }
            Err(error) => {
                failures += 1;
                eprintln!("{error}");
            }
        }
    }
    if failures > 0 {
        return Err(format!("{failures} record(s) quarantined"));
    }
    Ok(())
}
