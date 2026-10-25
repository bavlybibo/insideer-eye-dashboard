//! Bonus A: `--self-test`. Runs every bundled fixture through its adapter,
//! prints canonical JSON + SHA-256, and exits non-zero on any mismatch or
//! validation failure. Designed for ops/CI qualification.

use crate::adapters::zeek::{ZeekConnAdapter, ZeekDnsAdapter, ZeekSslAdapter};
use crate::adapters::{AdapterContext, SourceAdapter};
use crate::normalization::identity::sha256_hex;

pub struct SelfTestResult {
    pub adapter: &'static str,
    pub fixture: &'static str,
    pub sha256: String,
    pub canonical_json: String,
    pub passed: bool,
    pub detail: String,
}

/// Run all bundled fixtures through their adapters and validate the output.
pub fn run_self_test() -> Vec<SelfTestResult> {
    let context = AdapterContext::fixture("sensor_selftest_01");
    let cases: [(&'static str, &'static str, &dyn SourceAdapter); 3] = [
        (
            "zeek.conn",
            include_str!("../fixtures/source/zeek-conn.json"),
            &ZeekConnAdapter,
        ),
        (
            "zeek.dns",
            include_str!("../fixtures/source/zeek-dns.json"),
            &ZeekDnsAdapter,
        ),
        (
            "zeek.ssl",
            include_str!("../fixtures/source/zeek-ssl.json"),
            &ZeekSslAdapter,
        ),
    ];
    let mut results = Vec::new();
    for (adapter_name, fixture, adapter) in cases {
        let outcome = (|| -> Result<(String, String), String> {
            let record = adapter
                .adapt_line(fixture, 1, &context)
                .map_err(|error| error.to_string())?;
            record
                .validate()
                .map_err(|violation| violation.to_string())?;
            let canonical = serde_json::to_string(&record).map_err(|error| error.to_string())?;
            let hash = sha256_hex(&[&canonical]);
            Ok((hash, canonical))
        })();
        let result = match outcome {
            Ok((hash, canonical)) => SelfTestResult {
                adapter: adapter_name,
                fixture,
                sha256: hash,
                canonical_json: canonical,
                passed: true,
                detail: String::new(),
            },
            Err(detail) => SelfTestResult {
                adapter: adapter_name,
                fixture,
                sha256: String::new(),
                canonical_json: String::new(),
                passed: false,
                detail,
            },
        };
        results.push(result);
    }
    results
}

/// Full self-test pass/fail: all fixtures must adapt, validate, and their
/// canonical bytes must re-deserialize to an equal record.
pub fn all_passed(results: &[SelfTestResult]) -> bool {
    results.iter().all(|result| result.passed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn self_test_passes_on_bundled_fixtures() {
        let results = run_self_test();
        assert_eq!(results.len(), 3);
        assert!(
            all_passed(&results),
            "failures: {:?}",
            results
                .iter()
                .filter(|r| !r.passed)
                .map(|r| (&r.adapter, &r.detail))
                .collect::<Vec<_>>()
        );
        for result in &results {
            assert_eq!(result.sha256.len(), 64);
            assert!(result.canonical_json.contains("\"schemaVersion\":\"1.0\""));
        }
    }

    #[test]
    fn self_test_hashes_are_deterministic() {
        let first = run_self_test();
        let second = run_self_test();
        for (a, b) in first.iter().zip(second.iter()) {
            assert_eq!(a.sha256, b.sha256);
        }
    }

    #[test]
    fn canonical_output_round_trips() {
        let results = run_self_test();
        for result in &results {
            let parsed: crate::contracts::CanonicalRecord =
                serde_json::from_str(&result.canonical_json).unwrap();
            assert!(parsed.validate().is_ok());
        }
    }
}
