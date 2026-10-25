use chrono::{DateTime, SecondsFormat, Utc};
use serde::Deserialize;
use sha2::{Digest, Sha256};

use crate::contracts::{NetworkEndpoint, NetworkFlowV1, Quality, Scope};

#[derive(Debug, Clone)]
pub struct AdapterContext {
    pub scope: Scope,
    pub sensor_id: String,
    pub ingested_at: String,
    pub truth_state: String,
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
    pub proto: String,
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
    context: AdapterContext,
) -> Result<NetworkFlowV1, String> {
    let observed_at = timestamp(record.ts)?;
    let duration_ms = non_negative_milliseconds(record.duration.unwrap_or(0.0));
    let last_seen = timestamp(record.ts + record.duration.unwrap_or(0.0).max(0.0))?;
    let observation_id = stable_id("network-observation", &context.sensor_id, &record.uid);
    let flow_id = stable_id("network-flow", &context.sensor_id, &record.uid);

    Ok(NetworkFlowV1 {
        schema_version: "1.0".to_owned(),
        record_type: "flow".to_owned(),
        observation_id,
        sensor_id: context.sensor_id.clone(),
        scope: context.scope,
        source_type: "zeek".to_owned(),
        source_record_id: record.uid,
        observed_at: observed_at.clone(),
        ingested_at: context.ingested_at,
        truth_state: context.truth_state,
        provenance: "network_observed".to_owned(),
        quality: Quality {
            provider_id: "zeek.conn".to_owned(),
            provider_state: "active".to_owned(),
            collection_mode: "native_event".to_owned(),
            coverage: "partial".to_owned(),
            coverage_scope: "configured_capture_interfaces".to_owned(),
            loss_counter: 0,
            restart_counter: 0,
            observed_at: observed_at.clone(),
        },
        flow_id,
        source: NetworkEndpoint {
            ip: record.origin_ip,
            port: record.origin_port,
            mac: None,
            hostname: None,
            zone: None,
        },
        destination: NetworkEndpoint {
            ip: record.responder_ip,
            port: record.responder_port,
            mac: None,
            hostname: None,
            zone: None,
        },
        protocol: normalize_protocol(&record.proto),
        application_protocol: record.service.filter(|value| value != "-"),
        direction: "unknown".to_owned(),
        first_seen: observed_at,
        last_seen,
        duration_milliseconds: duration_ms,
        bytes_source_to_destination: record.orig_bytes.unwrap_or(0),
        bytes_destination_to_source: record.resp_bytes.unwrap_or(0),
        packets_source_to_destination: record.orig_pkts.unwrap_or(0),
        packets_destination_to_source: record.resp_pkts.unwrap_or(0),
        connection_state: record.conn_state.filter(|value| value != "-"),
    })
}

fn timestamp(seconds: f64) -> Result<String, String> {
    if !seconds.is_finite() || seconds.is_sign_negative() {
        return Err("Zeek timestamp must be a finite non-negative number".to_owned());
    }
    let millis = (seconds * 1_000.0).round() as i64;
    DateTime::<Utc>::from_timestamp_millis(millis)
        .map(|value| value.to_rfc3339_opts(SecondsFormat::Millis, true))
        .ok_or_else(|| "Zeek timestamp is outside the supported range".to_owned())
}

fn non_negative_milliseconds(seconds: f64) -> u64 {
    if !seconds.is_finite() || seconds <= 0.0 {
        0
    } else {
        (seconds * 1_000.0).round() as u64
    }
}

fn normalize_protocol(protocol: &str) -> String {
    match protocol.to_ascii_lowercase().as_str() {
        "tcp" => "tcp".to_owned(),
        "udp" => "udp".to_owned(),
        "icmp" | "icmp6" => "icmp".to_owned(),
        _ => "other".to_owned(),
    }
}

fn stable_id(kind: &str, sensor_id: &str, source_id: &str) -> String {
    let digest = Sha256::digest(format!("{kind}\0{sensor_id}\0{source_id}"));
    format!("{kind}_{}", hex::encode(digest))
}
