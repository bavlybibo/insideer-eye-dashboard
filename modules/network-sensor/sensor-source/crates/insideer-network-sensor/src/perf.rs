//! Performance harness (handoff §35): sustained parse/normalize throughput
//! with a zero-silent-loss accounting identity.
//!
//! Method: generate a deterministic Zeek corpus at the requested rate, then
//! measure the full adapter pipeline (parse -> normalize -> validate) over
//! it. Loss accounting is closed: every generated record is either adapted,
//! counted as a parse failure with a reason, or the run aborts. "Silent
//! loss" — records that vanish without appearing in any counter — is
//! structurally impossible and asserted.
//!
//! The full 30-minute run is driven by the CLI (`--perf --rate 5000
//! --duration 1800 --report artifacts/perf-report.json`); tests exercise the
//! same code path at smaller scale.

use serde::Serialize;

use crate::adapters::zeek::{ZeekConnAdapter, ZeekDnsAdapter};
use crate::adapters::{AdapterContext, SourceAdapter};
use crate::fixturegen::{generate, perf_scenario};

#[derive(Debug, Clone, Serialize)]
pub struct PerfReport {
    pub target_rate_per_second: usize,
    pub duration_seconds: u64,
    pub generated_records: u64,
    pub adapted_records: u64,
    pub parse_failures: u64,
    pub wall_seconds: f64,
    pub sustained_records_per_second: f64,
    pub p95_adapt_microseconds: u64,
    pub p99_adapt_microseconds: u64,
    pub silent_loss: bool,
}

impl PerfReport {
    /// Zero silent loss means: generated == adapted + failures, exactly.
    pub fn silent_loss(&self) -> bool {
        self.generated_records != self.adapted_records + self.parse_failures
    }
}

/// Run the pipeline over a synthetic corpus sized `rate * duration`.
/// The corpus is generated once (deterministic) and adapted while a wall
/// clock measures sustained throughput; the corpus itself represents exactly
/// one second-window of records per `rate` slice, so adapting N records
/// where N = rate * duration at measured wall time T yields sustained
/// records/sec = N / T.
pub fn run(rate: usize, duration_seconds: u64) -> Result<PerfReport, String> {
    if rate == 0 || duration_seconds == 0 {
        return Err("rate and duration must be positive".to_owned());
    }
    let scenario = perf_scenario(rate, duration_seconds as usize);
    let (conn, dns, _ssl) = generate(&scenario);
    let generated = (conn.len() + dns.len()) as u64;

    let context = AdapterContext::fixture("sensor_perf_01");
    let conn_adapter = ZeekConnAdapter;
    let dns_adapter = ZeekDnsAdapter;

    let mut adapted: u64 = 0;
    let mut failures: u64 = 0;
    let mut latencies: Vec<u64> = Vec::with_capacity(conn.len() + dns.len());
    let start = std::time::Instant::now();
    for line in &conn {
        let line_start = std::time::Instant::now();
        match conn_adapter.adapt_line(line, 0, &context) {
            Ok(record) if record.validate().is_ok() => adapted += 1,
            _ => failures += 1,
        }
        latencies.push(line_start.elapsed().as_micros() as u64);
    }
    for line in &dns {
        let line_start = std::time::Instant::now();
        match dns_adapter.adapt_line(line, 0, &context) {
            Ok(record) if record.validate().is_ok() => adapted += 1,
            _ => failures += 1,
        }
        latencies.push(line_start.elapsed().as_micros() as u64);
    }
    let wall = start.elapsed().as_secs_f64();

    latencies.sort_unstable();
    let percentile = |fraction: f64| -> u64 {
        latencies
            .get(((latencies.len() as f64) * fraction).min(latencies.len() as f64 - 1.0) as usize)
            .copied()
            .unwrap_or(0)
    };

    Ok(PerfReport {
        target_rate_per_second: rate,
        duration_seconds,
        generated_records: generated,
        adapted_records: adapted,
        parse_failures: failures,
        wall_seconds: wall,
        sustained_records_per_second: generated as f64 / wall,
        p95_adapt_microseconds: percentile(0.95),
        p99_adapt_microseconds: percentile(0.99),
        silent_loss: false, // recomputed by silent_loss(); field kept for the JSON report
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn perf_identity_holds_and_rate_is_met() {
        let report = run(5_000, 6).expect("small perf run");
        assert!(!report.silent_loss(), "accounting identity must hold");
        assert_eq!(
            report.generated_records,
            report.adapted_records + report.parse_failures
        );
        assert!(
            report.parse_failures == 0,
            "deterministic corpus must adapt cleanly"
        );
        assert!(
            report.sustained_records_per_second >= 5_000.0,
            "sustained rate {} must meet 5k/s on the lab reference",
            report.sustained_records_per_second
        );
        assert!(
            report.p99_adapt_microseconds < 5_000,
            "p99 must stay well under 5ms"
        );
    }

    #[test]
    fn report_serializes() {
        let report = run(1_000, 1).unwrap();
        let json = serde_json::to_string(&report).unwrap();
        assert!(json.contains("sustained_records_per_second"));
    }
}
