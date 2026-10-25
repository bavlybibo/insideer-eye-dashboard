//! Zeek JSON adapters for `conn.log`, `dns.log`, and `ssl.log`.
//!
//! Supported input: Zeek JSON logs (ASCII JSON output, unset fields omitted),
//! validated against Zeek 6.0 (pinned container `zeek/zeek:6.0`). Records
//! missing required Zeek fields or carrying values outside the canonical
//! contract are rejected with a closed error code; nothing is guessed.

use serde::Deserialize;

use super::{AdapterContext, AdapterError, AdapterErrorCode, SourceAdapter};
use crate::contracts::{
    CanonicalRecord, DNSObservationV1, DnsRecordType, Endpoint, FlowRecordType, NetworkFlowV1,
    Protocol, Provenance, ProviderState, TLSObservationV1, TlsRecordType, SCHEMA_VERSION,
};
use crate::normalization::identity;
use crate::normalization::quality::zeek_quality;
use crate::normalization::time::zeek_timestamp_to_rfc3339;

/// Zeek writes `-` for unset fields in some exports; treat it as absent.
fn present(value: &Option<String>) -> Option<&str> {
    value
        .as_deref()
        .filter(|inner| !inner.is_empty() && *inner != "-")
}

#[derive(Debug, Clone, Deserialize)]
pub struct ZeekConnRecord {
    pub ts: f64,
    pub uid: String,
    #[serde(rename = "id.orig_h")]
    pub origin_ip: String,
    #[serde(rename = "id.orig_p")]
    pub origin_port: u16,
    #[serde(rename = "id.resp_h")]
    pub responder_ip: String,
    #[serde(rename = "id.resp_p")]
    pub responder_port: u16,
    pub proto: Option<String>,
    pub service: Option<String>,
    pub duration: Option<f64>,
    pub orig_bytes: Option<u64>,
    pub resp_bytes: Option<u64>,
    pub conn_state: Option<String>,
    pub orig_pkts: Option<u64>,
    pub resp_pkts: Option<u64>,
}

pub fn adapt_zeek_conn(
    record: ZeekConnRecord,
    context: &AdapterContext,
    line_number: u64,
) -> Result<CanonicalRecord, AdapterError> {
    let source_name = "zeek.conn";
    let fail = |code, message: String| AdapterError::new(code, source_name, line_number, message);
    if record.uid.trim().is_empty() {
        return Err(fail(
            AdapterErrorCode::MissingRequiredField,
            "uid is required".to_owned(),
        ));
    }
    let observed_at = zeek_timestamp_to_rfc3339(record.ts)
        .map_err(|message| fail(AdapterErrorCode::TimestampInvalid, message))?;
    let duration = record.duration.unwrap_or(0.0).max(0.0);
    if !duration.is_finite() {
        return Err(fail(
            AdapterErrorCode::InvalidFieldValue,
            "duration must be finite".to_owned(),
        ));
    }
    let duration_ms = (duration * 1_000.0).round() as u64;
    let last_seen = zeek_timestamp_to_rfc3339(record.ts + duration)
        .map_err(|message| fail(AdapterErrorCode::TimestampInvalid, message))?;
    let ingested_at = context.ingest_at(&observed_at)?;

    let observation_id = identity::observation_id(
        &context.scope,
        &context.sensor_id,
        &serde_json::to_string(&context.source_type).unwrap_or_default(),
        &record.uid,
    );
    let source = Endpoint {
        ip: record.origin_ip.clone(),
        port: record.origin_port,
        mac: None,
        hostname: None,
        zone: None,
    };
    let destination = Endpoint {
        ip: record.responder_ip.clone(),
        port: record.responder_port,
        mac: None,
        hostname: None,
        zone: None,
    };
    let protocol = normalize_protocol(record.proto.as_deref());
    let first_seen_millis = crate::normalization::time::rfc3339_to_epoch_millis(&observed_at)
        .map_err(|message| fail(AdapterErrorCode::TimestampInvalid, message))?;
    let last_seen_millis = crate::normalization::time::rfc3339_to_epoch_millis(&last_seen)
        .map_err(|message| fail(AdapterErrorCode::TimestampInvalid, message))?;
    let flow_id = identity::flow_id(
        &context.scope,
        &context.sensor_id,
        protocol,
        &source.identity_string(),
        &destination.identity_string(),
        first_seen_millis,
        last_seen_millis,
        Some(&record.uid),
    );
    let direction =
        super::classify_direction(&context.zoning, &record.origin_ip, &record.responder_ip);

    let flow = NetworkFlowV1 {
        schema_version: SCHEMA_VERSION.to_owned(),
        record_type: FlowRecordType::Flow,
        observation_id,
        sensor_id: context.sensor_id.clone(),
        scope: context.scope.clone(),
        source_type: context.source_type,
        source_record_id: record.uid.clone(),
        observed_at: observed_at.clone(),
        ingested_at,
        truth_state: context.truth_state,
        provenance: Provenance::NetworkObserved,
        quality: zeek_quality(
            "zeek.conn",
            ProviderState::Active,
            context.collection_mode,
            context.loss_counter,
            context.restart_counter,
            &observed_at,
        ),
        flow_id,
        source,
        destination,
        protocol,
        application_protocol: present(&record.service).map(str::to_owned),
        direction,
        first_seen: observed_at,
        last_seen,
        duration_milliseconds: duration_ms,
        bytes_source_to_destination: record.orig_bytes.unwrap_or(0),
        bytes_destination_to_source: record.resp_bytes.unwrap_or(0),
        packets_source_to_destination: record.orig_pkts.unwrap_or(0),
        packets_destination_to_source: record.resp_pkts.unwrap_or(0),
        connection_state: present(&record.conn_state).map(str::to_owned),
    };
    flow.validate()
        .map_err(|violation| fail(AdapterErrorCode::InvalidFieldValue, violation.to_string()))?;
    Ok(CanonicalRecord::Flow(flow))
}

#[derive(Debug, Clone, Deserialize)]
pub struct ZeekDnsRecord {
    pub ts: f64,
    pub uid: String,
    #[serde(rename = "id.orig_h")]
    pub origin_ip: String,
    #[serde(rename = "id.orig_p")]
    pub origin_port: u16,
    #[serde(rename = "id.resp_h")]
    pub resolver_ip: String,
    #[serde(rename = "id.resp_p")]
    pub resolver_port: u16,
    pub proto: Option<String>,
    pub trans_id: Option<i64>,
    pub query: Option<String>,
    pub qtype_name: Option<String>,
    pub rcode_name: Option<String>,
    #[serde(rename = "AA")]
    pub authoritative: Option<bool>,
    pub answers: Option<Vec<String>>,
}

pub fn adapt_zeek_dns(
    record: ZeekDnsRecord,
    context: &AdapterContext,
    line_number: u64,
) -> Result<CanonicalRecord, AdapterError> {
    let source_name = "zeek.dns";
    let fail = |code, message: String| AdapterError::new(code, source_name, line_number, message);
    if record.uid.trim().is_empty() {
        return Err(fail(
            AdapterErrorCode::MissingRequiredField,
            "uid is required".to_owned(),
        ));
    }
    let query_name = present(&record.query)
        .ok_or_else(|| {
            fail(
                AdapterErrorCode::MissingRequiredField,
                "query is required".to_owned(),
            )
        })?
        .to_owned();
    let query_type = present(&record.qtype_name)
        .ok_or_else(|| {
            fail(
                AdapterErrorCode::MissingRequiredField,
                "qtype_name is required".to_owned(),
            )
        })?
        .to_owned();
    let response_code = present(&record.rcode_name)
        .ok_or_else(|| {
            fail(
                AdapterErrorCode::MissingRequiredField,
                "rcode_name is required".to_owned(),
            )
        })?
        .to_owned();
    let observed_at = zeek_timestamp_to_rfc3339(record.ts)
        .map_err(|message| fail(AdapterErrorCode::TimestampInvalid, message))?;
    let ingested_at = context.ingest_at(&observed_at)?;

    let transaction_id = record.trans_id.unwrap_or(0);
    let query_identity =
        identity::dns_query_identity(&record.uid, transaction_id, &query_name, &query_type);
    let observation_id = identity::observation_id(
        &context.scope,
        &context.sensor_id,
        &serde_json::to_string(&context.source_type).unwrap_or_default(),
        &query_identity,
    );

    let answers = record.answers.unwrap_or_default();
    if answers.len() > 64 {
        return Err(fail(
            AdapterErrorCode::InvalidFieldValue,
            "answers exceed the 64-entry bound".to_owned(),
        ));
    }
    for answer in &answers {
        if answer.len() > 512 {
            return Err(fail(
                AdapterErrorCode::InvalidFieldValue,
                "answer exceeds the 512-byte bound".to_owned(),
            ));
        }
    }

    let dns = DNSObservationV1 {
        schema_version: SCHEMA_VERSION.to_owned(),
        record_type: DnsRecordType::Dns,
        observation_id,
        sensor_id: context.sensor_id.clone(),
        scope: context.scope.clone(),
        source_type: context.source_type,
        source_record_id: query_identity,
        observed_at: observed_at.clone(),
        ingested_at,
        truth_state: context.truth_state,
        provenance: Provenance::NetworkObserved,
        quality: zeek_quality(
            "zeek.dns",
            ProviderState::Active,
            context.collection_mode,
            context.loss_counter,
            context.restart_counter,
            &observed_at,
        ),
        query_id: format!("dns-query-{transaction_id}"),
        client: Endpoint {
            ip: record.origin_ip,
            port: record.origin_port,
            mac: None,
            hostname: None,
            zone: None,
        },
        resolver: Endpoint {
            ip: record.resolver_ip,
            port: record.resolver_port,
            mac: None,
            hostname: None,
            zone: None,
        },
        query_name,
        query_type,
        response_code,
        answers,
        authoritative: record.authoritative.unwrap_or(false),
        latency_milliseconds: None,
    };
    dns.validate()
        .map_err(|violation| fail(AdapterErrorCode::InvalidFieldValue, violation.to_string()))?;
    Ok(CanonicalRecord::Dns(dns))
}

#[derive(Debug, Clone, Deserialize)]
pub struct ZeekSslRecord {
    pub ts: f64,
    pub uid: String,
    #[serde(rename = "id.orig_h")]
    pub origin_ip: String,
    #[serde(rename = "id.orig_p")]
    pub origin_port: u16,
    #[serde(rename = "id.resp_h")]
    pub responder_ip: String,
    #[serde(rename = "id.resp_p")]
    pub responder_port: u16,
    pub version: Option<String>,
    pub cipher: Option<String>,
    pub server_name: Option<String>,
    pub established: Option<bool>,
    pub subject: Option<String>,
    pub issuer: Option<String>,
}

pub fn adapt_zeek_ssl(
    record: ZeekSslRecord,
    context: &AdapterContext,
    line_number: u64,
) -> Result<CanonicalRecord, AdapterError> {
    let source_name = "zeek.ssl";
    let fail = |code, message: String| AdapterError::new(code, source_name, line_number, message);
    if record.uid.trim().is_empty() {
        return Err(fail(
            AdapterErrorCode::MissingRequiredField,
            "uid is required".to_owned(),
        ));
    }
    let observed_at = zeek_timestamp_to_rfc3339(record.ts)
        .map_err(|message| fail(AdapterErrorCode::TimestampInvalid, message))?;
    let ingested_at = context.ingest_at(&observed_at)?;
    let observation_id = identity::observation_id(
        &context.scope,
        &context.sensor_id,
        &serde_json::to_string(&context.source_type).unwrap_or_default(),
        &record.uid,
    );
    let tls = TLSObservationV1 {
        schema_version: SCHEMA_VERSION.to_owned(),
        record_type: TlsRecordType::Tls,
        observation_id,
        sensor_id: context.sensor_id.clone(),
        scope: context.scope.clone(),
        source_type: context.source_type,
        source_record_id: record.uid.clone(),
        observed_at: observed_at.clone(),
        ingested_at,
        truth_state: context.truth_state,
        provenance: Provenance::NetworkObserved,
        quality: zeek_quality(
            "zeek.ssl",
            ProviderState::Active,
            context.collection_mode,
            context.loss_counter,
            context.restart_counter,
            &observed_at,
        ),
        tls_id: format!("tls-{}", record.uid),
        client: Endpoint {
            ip: record.origin_ip,
            port: record.origin_port,
            mac: None,
            hostname: None,
            zone: None,
        },
        server: Endpoint {
            ip: record.responder_ip,
            port: record.responder_port,
            mac: None,
            hostname: None,
            zone: None,
        },
        version: present(&record.version)
            .map(str::to_owned)
            .unwrap_or_default(),
        server_name: present(&record.server_name).map(str::to_owned),
        cipher: present(&record.cipher).map(str::to_owned),
        certificate_sha256: None,
        certificate_subject: present(&record.subject).map(str::to_owned),
        certificate_issuer: present(&record.issuer).map(str::to_owned),
        certificate_not_before: None,
        certificate_not_after: None,
        established: record.established.unwrap_or(false),
    };
    tls.validate()
        .map_err(|violation| fail(AdapterErrorCode::InvalidFieldValue, violation.to_string()))?;
    Ok(CanonicalRecord::Tls(tls))
}

fn normalize_protocol(protocol: Option<&str>) -> Protocol {
    match protocol.map(|value| value.to_ascii_lowercase()).as_deref() {
        Some("tcp") => Protocol::Tcp,
        Some("udp") => Protocol::Udp,
        Some("icmp") | Some("icmp6") => Protocol::Icmp,
        _ => Protocol::Other,
    }
}

/// Adapter over a stream of Zeek `conn.log` JSON lines.
pub struct ZeekConnAdapter;

impl SourceAdapter for ZeekConnAdapter {
    fn name(&self) -> &'static str {
        "zeek.conn"
    }

    fn adapt_line(
        &self,
        line: &str,
        line_number: u64,
        context: &AdapterContext,
    ) -> Result<CanonicalRecord, AdapterError> {
        if line.len() > context.max_line_bytes {
            return Err(AdapterError::new(
                AdapterErrorCode::OversizedLine,
                self.name(),
                line_number,
                format!("line exceeds {} bytes", context.max_line_bytes),
            ));
        }
        let record: ZeekConnRecord = serde_json::from_str(line).map_err(|error| {
            AdapterError::new(
                AdapterErrorCode::MalformedJson,
                self.name(),
                line_number,
                error.to_string(),
            )
        })?;
        adapt_zeek_conn(record, context, line_number)
    }
}

/// Adapter over a stream of Zeek `dns.log` JSON lines.
pub struct ZeekDnsAdapter;

impl SourceAdapter for ZeekDnsAdapter {
    fn name(&self) -> &'static str {
        "zeek.dns"
    }

    fn adapt_line(
        &self,
        line: &str,
        line_number: u64,
        context: &AdapterContext,
    ) -> Result<CanonicalRecord, AdapterError> {
        if line.len() > context.max_line_bytes {
            return Err(AdapterError::new(
                AdapterErrorCode::OversizedLine,
                self.name(),
                line_number,
                format!("line exceeds {} bytes", context.max_line_bytes),
            ));
        }
        let record: ZeekDnsRecord = serde_json::from_str(line).map_err(|error| {
            AdapterError::new(
                AdapterErrorCode::MalformedJson,
                self.name(),
                line_number,
                error.to_string(),
            )
        })?;
        adapt_zeek_dns(record, context, line_number)
    }
}

/// Adapter over a stream of Zeek `ssl.log` JSON lines.
pub struct ZeekSslAdapter;

impl SourceAdapter for ZeekSslAdapter {
    fn name(&self) -> &'static str {
        "zeek.ssl"
    }

    fn adapt_line(
        &self,
        line: &str,
        line_number: u64,
        context: &AdapterContext,
    ) -> Result<CanonicalRecord, AdapterError> {
        if line.len() > context.max_line_bytes {
            return Err(AdapterError::new(
                AdapterErrorCode::OversizedLine,
                self.name(),
                line_number,
                format!("line exceeds {} bytes", context.max_line_bytes),
            ));
        }
        let record: ZeekSslRecord = serde_json::from_str(line).map_err(|error| {
            AdapterError::new(
                AdapterErrorCode::MalformedJson,
                self.name(),
                line_number,
                error.to_string(),
            )
        })?;
        adapt_zeek_ssl(record, context, line_number)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contracts::Direction;

    fn context() -> AdapterContext {
        AdapterContext::fixture("sensor_fixture_01")
    }

    #[test]
    fn conn_fixture_maps_to_canonical_flow() {
        let line = include_str!("../../fixtures/source/zeek-conn.json");
        let record = ZeekConnAdapter.adapt_line(line, 1, &context()).unwrap();
        let CanonicalRecord::Flow(flow) = record else {
            panic!("expected flow record");
        };
        assert_eq!(flow.direction, Direction::Outbound);
        assert_eq!(flow.protocol, Protocol::Tcp);
        assert_eq!(flow.application_protocol.as_deref(), Some("ssl"));
        assert_eq!(flow.connection_state.as_deref(), Some("SF"));
        assert_eq!(flow.duration_milliseconds, 1375);
        assert_eq!(flow.first_seen, "2026-01-15T10:20:30.125Z");
        assert_eq!(flow.last_seen, "2026-01-15T10:20:31.500Z");
        assert_eq!(flow.ingested_at, "2026-01-15T10:20:31.125Z");
        assert!(flow.observation_id.starts_with("network-observation_"));
        assert!(flow.flow_id.starts_with("network-flow_"));
    }

    #[test]
    fn dns_fixture_maps_to_canonical_dns() {
        let line = include_str!("../../fixtures/source/zeek-dns.json");
        let record = ZeekDnsAdapter.adapt_line(line, 1, &context()).unwrap();
        let CanonicalRecord::Dns(dns) = record else {
            panic!("expected dns record");
        };
        assert_eq!(dns.query_name, "service.example.test");
        assert_eq!(dns.query_type, "A");
        assert_eq!(dns.response_code, "NOERROR");
        assert_eq!(dns.answers, vec!["198.51.100.20".to_owned()]);
        assert!(!dns.authoritative);
        assert_eq!(
            dns.source_record_id,
            "CFixture00000001:4242:service.example.test:A"
        );
    }

    #[test]
    fn ssl_fixture_maps_to_canonical_tls() {
        let line = include_str!("../../fixtures/source/zeek-ssl.json");
        let record = ZeekSslAdapter.adapt_line(line, 1, &context()).unwrap();
        let CanonicalRecord::Tls(tls) = record else {
            panic!("expected tls record");
        };
        assert_eq!(tls.version, "TLSv13");
        assert_eq!(tls.server_name.as_deref(), Some("service.example.test"));
        assert!(tls.established);
        assert_eq!(tls.tls_id, "tls-CFixture00000001");
    }

    #[test]
    fn oversized_line_is_rejected_not_truncated() {
        let mut context = context();
        context.max_line_bytes = 32;
        let line = include_str!("../../fixtures/source/zeek-conn.json");
        let error = ZeekConnAdapter.adapt_line(line, 7, &context).unwrap_err();
        assert_eq!(error.code, AdapterErrorCode::OversizedLine);
        assert_eq!(error.line_number, 7);
    }

    #[test]
    fn missing_required_dns_query_fails_closed() {
        let line = r#"{"ts":1768472430.225,"uid":"CFixture00000001","id.orig_h":"192.0.2.10","id.orig_p":53000,"id.resp_h":"192.0.2.53","id.resp_p":53,"rcode_name":"NOERROR"}"#;
        let error = ZeekDnsAdapter.adapt_line(line, 1, &context()).unwrap_err();
        assert_eq!(error.code, AdapterErrorCode::MissingRequiredField);
    }

    #[test]
    fn malformed_json_is_quarantined_per_line() {
        let error = ZeekConnAdapter
            .adapt_line("{ not json", 3, &context())
            .unwrap_err();
        assert_eq!(error.code, AdapterErrorCode::MalformedJson);
    }

    #[test]
    fn negative_timestamp_rejected() {
        let line = r#"{"ts":-1.0,"uid":"C1","id.orig_h":"192.0.2.10","id.orig_p":1,"id.resp_h":"198.51.100.20","id.resp_p":443}"#;
        let error = ZeekConnAdapter.adapt_line(line, 1, &context()).unwrap_err();
        assert_eq!(error.code, AdapterErrorCode::TimestampInvalid);
    }

    #[test]
    fn field_values_outside_contract_rejected() {
        // query name over 253 bytes violates the canonical contract
        let long_name = format!("{}.example.test", "a".repeat(300));
        let line = serde_json::json!({
            "ts": 1768472430.225, "uid": "CFixture00000001",
            "id.orig_h": "192.0.2.10", "id.orig_p": 53000,
            "id.resp_h": "192.0.2.53", "id.resp_p": 53,
            "query": long_name, "qtype_name": "A", "rcode_name": "NOERROR"
        })
        .to_string();
        let error = ZeekDnsAdapter.adapt_line(&line, 1, &context()).unwrap_err();
        assert_eq!(error.code, AdapterErrorCode::InvalidFieldValue);
    }
}
