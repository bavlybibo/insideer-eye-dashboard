//! Independent N1 transport binding; original closed v1 records are unchanged.
//! Callers supply persisted generation/ordinal context. Runtime instance IDs or
//! fresh timestamps are never invented as a substitute for source generation.
use crate::contracts::NetworkObservationEnvelopeV1;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

pub const OBSERVATIONS_PATH: &str = "/api/network-sensor/v1/observations/batches";
pub const HEARTBEAT_PATH: &str = "/api/network-sensor/v1/heartbeat";
pub const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SourceRecordContext {
    pub ordinal: u64,
    pub source_record_sha256: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub evaluated_at: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TransportBatch {
    pub identity_version: String,
    pub source_epoch_id: String,
    pub envelope: NetworkObservationEnvelopeV1,
    pub source_records: Vec<SourceRecordContext>,
}
pub fn canonical_json(value: &Value) -> String {
    match value {
        Value::Array(items) => format!(
            "[{}]",
            items
                .iter()
                .map(canonical_json)
                .collect::<Vec<_>>()
                .join(",")
        ),
        Value::Object(object) => {
            let mut entries: Vec<_> = object.iter().collect();
            entries.sort_by(|a, b| a.0.as_bytes().cmp(b.0.as_bytes()));
            format!(
                "{{{}}}",
                entries
                    .iter()
                    .map(|(key, value)| format!(
                        "{}:{}",
                        serde_json::to_string(key).unwrap_or_default(),
                        canonical_json(value)
                    ))
                    .collect::<Vec<_>>()
                    .join(",")
            )
        }
        _ => value.to_string(),
    }
}
pub fn digest(value: &Value) -> String {
    hex::encode(Sha256::digest(canonical_json(value).as_bytes()))
}
fn identity_hash(parts: &[&str]) -> String {
    let mut hash = Sha256::new();
    for part in parts {
        hash.update((part.len() as u64).to_be_bytes());
        hash.update(part.as_bytes());
    }
    hex::encode(hash.finalize())
}
fn valid_epoch(epoch: &str) -> bool {
    if let Some(value) = epoch
        .strip_prefix("replay:")
        .and_then(|v| v.strip_suffix(":zeek-metadata-v1"))
    {
        return value.len() == 64
            && value
                .bytes()
                .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c));
    }
    if let Some(value) = epoch.strip_prefix("generation:") {
        return value.len() == 36
            && value.bytes().enumerate().all(|(i, c)| {
                if [8, 13, 18, 23].contains(&i) {
                    c == b'-'
                } else {
                    c.is_ascii_digit() || (b'a'..=b'f').contains(&c)
                }
            });
    }
    false
}
impl TransportBatch {
    pub fn prepare(
        mut envelope: NetworkObservationEnvelopeV1,
        epoch: &str,
        ordinals: &[u64],
        evaluated_at: &[Option<String>],
    ) -> Result<Self, String> {
        envelope
            .validate()
            .map_err(|_| "invalid canonical source envelope")?;
        if envelope.observations.is_empty()
            || ordinals.len() != envelope.observations.len()
            || evaluated_at.len() != ordinals.len()
            || !valid_epoch(epoch)
        {
            return Err("bounded persisted source context is required".into());
        }
        let mut source_records = Vec::new();
        for (index, record) in envelope.observations.iter().enumerate() {
            if ordinals[index] > 9_007_199_254_740_991
                || record.sensor_id() != envelope.sensor_id
                || record.scope().tenant_id != envelope.scope.tenant_id
                || record.scope().organization_id != envelope.scope.organization_id
                || record.scope().environment_id != envelope.scope.environment_id
            {
                return Err("source scope or ordinal is invalid".into());
            }
            let value = serde_json::to_value(record).map_err(|_| "source serialization failed")?;
            if canonical_json(&value).len() > 65536 {
                return Err("source record exceeds 64 KiB".into());
            }
            if record.record_type() == "detection" && evaluated_at[index].is_none() {
                return Err("immutable detector evaluation time is required".into());
            }
            if let Some(at) = &evaluated_at[index] {
                crate::normalization::time::rfc3339_to_epoch_millis(at)
                    .map_err(|_| "invalid evaluation time")?;
            }
            source_records.push(SourceRecordContext {
                ordinal: ordinals[index],
                source_record_sha256: digest(&value),
                evaluated_at: evaluated_at[index].clone(),
            });
        }
        envelope.batch_id = "pending_network_v2_batch".into();
        let mut batch = Self {
            identity_version: "network-observation-v2".into(),
            source_epoch_id: epoch.into(),
            envelope,
            source_records,
        };
        let value = serde_json::to_value(&batch).map_err(|_| "batch serialization failed")?;
        batch.envelope.batch_id = format!("network_batch_v2_{}", digest(&value));
        if serde_json::to_vec(&batch)
            .map_err(|_| "batch serialization failed")?
            .len()
            > MAX_BODY_BYTES
        {
            return Err("batch exceeds transport bound".into());
        }
        Ok(batch)
    }
    pub fn validate(&self) -> Result<(), String> {
        let expected = Self::prepare(
            self.envelope.clone(),
            &self.source_epoch_id,
            &self
                .source_records
                .iter()
                .map(|s| s.ordinal)
                .collect::<Vec<_>>(),
            &self
                .source_records
                .iter()
                .map(|s| s.evaluated_at.clone())
                .collect::<Vec<_>>(),
        )?;
        if serde_json::to_value(self).ok() != serde_json::to_value(expected).ok() {
            return Err("transport profile changed immutable context".into());
        }
        Ok(())
    }
    pub fn route(&self) -> Result<&'static str, String> {
        let health = self
            .envelope
            .observations
            .iter()
            .filter(|r| r.record_type() == "sensor_health")
            .count();
        if health == 0 {
            Ok(OBSERVATIONS_PATH)
        } else if health == 1 && self.envelope.observations.len() == 1 {
            Ok(HEARTBEAT_PATH)
        } else {
            Err("health and observation batches are separate".into())
        }
    }
    pub fn observation_ids(&self) -> Result<Vec<String>, String> {
        let scope = &self.envelope.scope;
        self.envelope
            .observations
            .iter()
            .zip(&self.source_records)
            .map(|(record, source)| {
                let value =
                    serde_json::to_value(record).map_err(|_| "source serialization failed")?;
                let raw = value
                    .get("sourceRecordId")
                    .and_then(Value::as_str)
                    .ok_or("source identity missing")?;
                let key = canonical_json(&serde_json::json!([source.ordinal, raw]));
                let stream = match record.record_type() {
                    "flow" => "conn",
                    "dns" => "dns",
                    "tls" => "ssl",
                    "sensor_health" => "health",
                    other => other,
                };
                Ok(format!(
                    "network-observation-v2_{}",
                    identity_hash(&[
                        "network-observation-v2",
                        &scope.tenant_id,
                        &scope.organization_id,
                        &scope.environment_id,
                        &self.envelope.sensor_id,
                        "independent_network_sensor",
                        &self.source_epoch_id,
                        stream,
                        &key,
                        &source.source_record_sha256
                    ])
                ))
            })
            .collect()
    }
}
