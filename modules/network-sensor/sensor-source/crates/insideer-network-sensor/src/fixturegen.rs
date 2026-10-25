//! Bonus E: synthetic fixture generator.
//!
//! Emits Zeek conn/dns/ssl JSON lines from a YAML scenario (or a built-in
//! perf profile) using RFC 5737 addresses and `.test` names only. Powers the
//! performance corpus (≥5,000 rec/sec × 30 min) and failure corpora
//! (malformed, oversized, skew).
//!
//! All output is deterministic: identical scenario + seed produce identical
//! bytes.

use serde::Deserialize;

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "snake_case", default)]
pub struct Scenario {
    /// Base epoch seconds for the scenario start.
    pub start_epoch: f64,
    /// Named flows: each entry emits `count` conn records spaced `interval_seconds`.
    pub flows: Vec<FlowSpec>,
    /// Named DNS clients: each entry emits `count` queries spaced `interval_seconds`.
    pub dns: Vec<DnsSpec>,
    /// Fraction (0.0-1.0) of DNS queries that return NXDOMAIN.
    pub nxdomain_ratio: Option<f64>,
    /// Inject failure artifacts into the output.
    pub inject: Option<InjectSpec>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "snake_case", default)]
pub struct FlowSpec {
    pub source: String,
    pub destination: String,
    pub destination_port: u16,
    /// Connections emitted.
    pub count: usize,
    /// Spacing between connections in seconds.
    pub interval_seconds: f64,
    /// Deterministic jitter added to intervals (seconds, max).
    pub jitter_seconds: Option<f64>,
    pub emit_ssl: Option<bool>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "snake_case", default)]
pub struct DnsSpec {
    pub client: String,
    pub count: usize,
    pub interval_seconds: f64,
    pub query_name: Option<String>,
    pub query_type: Option<String>,
    pub response_code: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "snake_case", default)]
pub struct InjectSpec {
    pub malformed_lines: usize,
    pub oversized_lines: usize,
    pub clock_skew_records: usize,
    pub skew_seconds: f64,
}

/// Zeek conn.log JSON line for one synthetic connection.
#[allow(clippy::too_many_arguments)]
pub fn zeek_conn_line(
    uid: &str,
    ts: f64,
    origin: &str,
    origin_port: u16,
    responder: &str,
    responder_port: u16,
    proto: &str,
    duration: f64,
) -> String {
    serde_json::json!({
        "ts": ts,
        "uid": uid,
        "id.orig_h": origin,
        "id.orig_p": origin_port,
        "id.resp_h": responder,
        "id.resp_p": responder_port,
        "proto": proto,
        "service": if responder_port == 443 { "ssl" } else { "-" },
        "duration": duration,
        "orig_bytes": 800,
        "resp_bytes": 4200,
        "conn_state": "SF",
        "orig_pkts": 9,
        "resp_pkts": 12
    })
    .to_string()
}

/// Zeek dns.log JSON line for one synthetic query.
#[allow(clippy::too_many_arguments)]
pub fn zeek_dns_line(
    uid: &str,
    ts: f64,
    client: &str,
    resolver: &str,
    trans_id: i64,
    query: &str,
    rcode: &str,
    answers: &[&str],
) -> String {
    serde_json::json!({
        "ts": ts,
        "uid": uid,
        "id.orig_h": client,
        "id.orig_p": 53000,
        "id.resp_h": resolver,
        "id.resp_p": 53,
        "proto": "udp",
        "trans_id": trans_id,
        "query": query,
        "qclass_name": "C_INTERNET",
        "qtype_name": "A",
        "rcode_name": rcode,
        "AA": false,
        "answers": answers,
        "TTLs": [300.0]
    })
    .to_string()
}

/// Zeek ssl.log JSON line for one synthetic TLS session.
pub fn zeek_ssl_line(
    uid: &str,
    ts: f64,
    client: &str,
    client_port: u16,
    server: &str,
    server_port: u16,
    server_name: &str,
) -> String {
    serde_json::json!({
        "ts": ts,
        "uid": uid,
        "id.orig_h": client,
        "id.orig_p": client_port,
        "id.resp_h": server,
        "id.resp_p": server_port,
        "version": "TLSv13",
        "cipher": "TLS_AES_128_GCM_SHA256",
        "server_name": server_name,
        "established": true
    })
    .to_string()
}

/// Deterministic UID for scenario position.
fn uid(kind: &str, index: usize) -> String {
    format!("{kind}{index:012}")
}

/// Generate all lines for a scenario. Returns (conn, dns, ssl) line sets in
/// emission order; identical inputs produce identical outputs.
pub fn generate(scenario: &Scenario) -> (Vec<String>, Vec<String>, Vec<String>) {
    let mut conn = Vec::new();
    let mut dns = Vec::new();
    let mut ssl = Vec::new();
    let mut trans_id: i64 = 4200;
    let nxdomain_ratio = scenario.nxdomain_ratio.unwrap_or(0.0);

    for (flow_index, flow) in scenario.flows.iter().enumerate() {
        for step in 0..flow.count {
            let jitter = flow.jitter_seconds.unwrap_or(0.0) * ((step % 7) as f64 / 7.0);
            let ts = scenario.start_epoch + (step as f64 * flow.interval_seconds) + jitter;
            let identifier = uid(&format!("C{flow_index:02}"), step);
            conn.push(zeek_conn_line(
                &identifier,
                ts,
                &flow.source,
                51000 + (step % 1_000) as u16,
                &flow.destination,
                flow.destination_port,
                "tcp",
                1.0 + (step % 5) as f64 / 10.0,
            ));
            if flow.emit_ssl.unwrap_or(false) {
                ssl.push(zeek_ssl_line(
                    &identifier,
                    ts + 0.1,
                    &flow.source,
                    51000 + (step % 1_000) as u16,
                    &flow.destination,
                    flow.destination_port,
                    &format!("service{flow_index}.example.test"),
                ));
            }
        }
    }

    for (dns_index, spec) in scenario.dns.iter().enumerate() {
        for step in 0..spec.count {
            let ts = scenario.start_epoch + step as f64 * spec.interval_seconds;
            let query = spec
                .query_name
                .clone()
                .unwrap_or_else(|| format!("host{dns_index}-{step}.example.test"));
            let rcode = spec.response_code.clone().unwrap_or_else(|| {
                if (step as f64 / (spec.count.max(1) as f64)) < nxdomain_ratio {
                    "NXDOMAIN".to_owned()
                } else {
                    "NOERROR".to_owned()
                }
            });
            let answers: Vec<&str> = if rcode == "NOERROR" {
                vec!["198.51.100.20"]
            } else {
                Vec::new()
            };
            dns.push(zeek_dns_line(
                &uid(&format!("D{dns_index:02}"), step),
                ts,
                &spec.client,
                "192.0.2.53",
                trans_id,
                &query,
                &rcode,
                &answers,
            ));
            trans_id += 1;
        }
    }

    if let Some(inject) = &scenario.inject {
        for index in 0..inject.malformed_lines {
            conn.push(format!(
                "{{\"ts\":1768472430.{index:03},\"uid\":\"BROKEN{index:04}\""
            ));
        }
        for index in 0..inject.oversized_lines {
            let filler = "x".repeat(128 * 1024);
            conn.push(format!(
                "{{\"ts\":1768472430.5,\"uid\":\"OVER{index:04}\",\"filler\":\"{filler}\"}}"
            ));
        }
        for index in 0..inject.clock_skew_records {
            let skewed = scenario.start_epoch + 86_400.0; // one day in the future
            conn.push(zeek_conn_line(
                &uid("SKEW", index),
                skewed,
                "192.0.2.10",
                51000,
                "198.51.100.20",
                443,
                "tcp",
                1.0,
            ));
        }
    }

    (conn, dns, ssl)
}

/// Built-in performance profile: deterministic ≥5,000 records/sec corpus.
/// `duration_seconds` at `rate` connections/sec spread across 250 sources.
pub fn perf_scenario(rate_per_second: usize, duration_seconds: usize) -> Scenario {
    // 250 flows each carrying rate/250 connections/sec for the duration.
    let per_flow = (rate_per_second * duration_seconds / 250).max(1);
    let interval = 1.0 / rate_per_second as f64 * 250.0;
    let flows: Vec<FlowSpec> = (0..250)
        .map(|index| FlowSpec {
            source: format!("192.0.2.{}", 10 + index % 240),
            destination: format!("198.51.100.{}", 10 + index % 240),
            destination_port: (1000 + index) as u16,
            count: per_flow,
            interval_seconds: interval,
            jitter_seconds: None,
            emit_ssl: Some(false),
        })
        .collect();
    Scenario {
        start_epoch: 1_768_472_430.0,
        flows,
        dns: Vec::new(),
        nxdomain_ratio: None,
        inject: None,
    }
}

/// Parse a YAML scenario document.
pub fn parse_scenario(yaml: &str) -> Result<Scenario, String> {
    serde_yaml::from_str(yaml).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_yaml() -> &'static str {
        r#"
start_epoch: 1768472430.0
nxdomain_ratio: 0.9
flows:
  - source: 192.0.2.10
    destination: 198.51.100.77
    destination_port: 8443
    count: 12
    interval_seconds: 30.0
    emit_ssl: true
dns:
  - client: 192.0.2.10
    count: 50
    interval_seconds: 1.0
    response_code: NXDOMAIN
inject:
  malformed_lines: 2
  oversized_lines: 1
  clock_skew_records: 1
  skew_seconds: 86400.0
"#
    }

    #[test]
    fn yaml_scenario_parses_and_generates() {
        let scenario = parse_scenario(sample_yaml()).unwrap();
        let (conn, dns, ssl) = generate(&scenario);
        assert_eq!(conn.len(), 12 + 2 + 1 + 1, "flows + inject");
        assert_eq!(dns.len(), 50);
        assert_eq!(ssl.len(), 12);
        assert!(dns.iter().all(|line| line.contains("NXDOMAIN")));
    }

    #[test]
    fn generation_is_deterministic() {
        let scenario = parse_scenario(sample_yaml()).unwrap();
        let first = generate(&scenario);
        let second = generate(&scenario);
        assert_eq!(first.0, second.0);
        assert_eq!(first.1, second.1);
        assert_eq!(first.2, second.2);
    }

    #[test]
    fn perf_scenario_meets_rate_target() {
        let scenario = perf_scenario(5_000, 60);
        let (conn, dns, _ssl) = generate(&scenario);
        // 250 flows x (5000x60/250) = 300_000 conn records over 60s = 5k/s.
        assert_eq!(conn.len(), 300_000);
        let seconds = 60.0;
        let rate = conn.len() as f64 / seconds;
        assert!(rate >= 5_000.0, "rate {rate} must reach 5000/s");
        let _ = dns;
    }

    #[test]
    fn oversized_lines_exceed_the_line_bound() {
        let scenario = Scenario {
            start_epoch: 1_768_472_430.0,
            inject: Some(InjectSpec {
                malformed_lines: 0,
                oversized_lines: 2,
                clock_skew_records: 0,
                skew_seconds: 0.0,
            }),
            ..Default::default()
        };
        let (conn, _, _) = generate(&scenario);
        let oversized: Vec<&String> = conn.iter().filter(|line| line.len() > 64 * 1024).collect();
        assert_eq!(oversized.len(), 2);
    }
}
