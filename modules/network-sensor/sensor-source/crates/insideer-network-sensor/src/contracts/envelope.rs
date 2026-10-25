use serde::{Deserialize, Serialize};

use super::{
    bounded_vec, ContractViolation, DNSObservationV1, NetworkAssetV1, NetworkDetectionV1,
    NetworkEndpointCorrelationV1, NetworkFlowV1, NetworkSensorHealthV1, Scope, SourceType,
    TLSObservationV1,
};

/// Maximum observations per producer batch. Enforced identically by the
/// sensor transport, the ingestion API validators, and the proposed envelope
/// schema (`maxItems`).
pub const MAX_BATCH_OBSERVATIONS: usize = 1000;

/// A polymorphic canonical record tagged by its `recordType` field.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CanonicalRecord {
    Flow(NetworkFlowV1),
    Dns(DNSObservationV1),
    Tls(TLSObservationV1),
    Asset(NetworkAssetV1),
    Detection(NetworkDetectionV1),
    SensorHealth(NetworkSensorHealthV1),
    Correlation(NetworkEndpointCorrelationV1),
}

impl CanonicalRecord {
    pub fn record_type(&self) -> &'static str {
        match self {
            CanonicalRecord::Flow(_) => "flow",
            CanonicalRecord::Dns(_) => "dns",
            CanonicalRecord::Tls(_) => "tls",
            CanonicalRecord::Asset(_) => "asset",
            CanonicalRecord::Detection(_) => "detection",
            CanonicalRecord::SensorHealth(_) => "sensor_health",
            CanonicalRecord::Correlation(_) => "correlation",
        }
    }

    pub fn observation_id(&self) -> &str {
        match self {
            CanonicalRecord::Flow(record) => &record.observation_id,
            CanonicalRecord::Dns(record) => &record.observation_id,
            CanonicalRecord::Tls(record) => &record.observation_id,
            CanonicalRecord::Asset(record) => &record.observation_id,
            CanonicalRecord::Detection(record) => &record.observation_id,
            CanonicalRecord::SensorHealth(record) => &record.observation_id,
            CanonicalRecord::Correlation(record) => &record.observation_id,
        }
    }

    pub fn sensor_id(&self) -> &str {
        match self {
            CanonicalRecord::Flow(record) => &record.sensor_id,
            CanonicalRecord::Dns(record) => &record.sensor_id,
            CanonicalRecord::Tls(record) => &record.sensor_id,
            CanonicalRecord::Asset(record) => &record.sensor_id,
            CanonicalRecord::Detection(record) => &record.sensor_id,
            CanonicalRecord::SensorHealth(record) => &record.sensor_id,
            CanonicalRecord::Correlation(record) => &record.sensor_id,
        }
    }

    pub fn source_type(&self) -> SourceType {
        match self {
            CanonicalRecord::Flow(record) => record.source_type,
            CanonicalRecord::Dns(record) => record.source_type,
            CanonicalRecord::Tls(record) => record.source_type,
            CanonicalRecord::Asset(record) => record.source_type,
            CanonicalRecord::Detection(record) => record.source_type,
            CanonicalRecord::SensorHealth(record) => record.source_type,
            CanonicalRecord::Correlation(record) => record.source_type,
        }
    }

    pub fn observed_at(&self) -> &str {
        match self {
            CanonicalRecord::Flow(record) => &record.observed_at,
            CanonicalRecord::Dns(record) => &record.observed_at,
            CanonicalRecord::Tls(record) => &record.observed_at,
            CanonicalRecord::Asset(record) => &record.observed_at,
            CanonicalRecord::Detection(record) => &record.observed_at,
            CanonicalRecord::SensorHealth(record) => &record.observed_at,
            CanonicalRecord::Correlation(record) => &record.observed_at,
        }
    }

    pub fn ingested_at(&self) -> &str {
        match self {
            CanonicalRecord::Flow(record) => &record.ingested_at,
            CanonicalRecord::Dns(record) => &record.ingested_at,
            CanonicalRecord::Tls(record) => &record.ingested_at,
            CanonicalRecord::Asset(record) => &record.ingested_at,
            CanonicalRecord::Detection(record) => &record.ingested_at,
            CanonicalRecord::SensorHealth(record) => &record.ingested_at,
            CanonicalRecord::Correlation(record) => &record.ingested_at,
        }
    }

    pub fn scope(&self) -> &Scope {
        match self {
            CanonicalRecord::Flow(record) => &record.scope,
            CanonicalRecord::Dns(record) => &record.scope,
            CanonicalRecord::Tls(record) => &record.scope,
            CanonicalRecord::Asset(record) => &record.scope,
            CanonicalRecord::Detection(record) => &record.scope,
            CanonicalRecord::SensorHealth(record) => &record.scope,
            CanonicalRecord::Correlation(record) => &record.scope,
        }
    }

    pub fn validate(&self) -> Result<(), ContractViolation> {
        match self {
            CanonicalRecord::Flow(record) => record.validate(),
            CanonicalRecord::Dns(record) => record.validate(),
            CanonicalRecord::Tls(record) => record.validate(),
            CanonicalRecord::Asset(record) => record.validate(),
            CanonicalRecord::Detection(record) => record.validate(),
            CanonicalRecord::SensorHealth(record) => record.validate(),
            CanonicalRecord::Correlation(record) => record.validate(),
        }
    }
}

impl Serialize for CanonicalRecord {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            CanonicalRecord::Flow(record) => record.serialize(serializer),
            CanonicalRecord::Dns(record) => record.serialize(serializer),
            CanonicalRecord::Tls(record) => record.serialize(serializer),
            CanonicalRecord::Asset(record) => record.serialize(serializer),
            CanonicalRecord::Detection(record) => record.serialize(serializer),
            CanonicalRecord::SensorHealth(record) => record.serialize(serializer),
            CanonicalRecord::Correlation(record) => record.serialize(serializer),
        }
    }
}

impl<'de> Deserialize<'de> for CanonicalRecord {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = serde_json::Value::deserialize(deserializer)?;
        let record_type = value
            .get("recordType")
            .and_then(|field| field.as_str())
            .ok_or_else(|| {
                serde::de::Error::custom("recordType is required on every canonical record")
            })?;
        match record_type {
            "flow" => serde_json::from_value(value).map(CanonicalRecord::Flow),
            "dns" => serde_json::from_value(value).map(CanonicalRecord::Dns),
            "tls" => serde_json::from_value(value).map(CanonicalRecord::Tls),
            "asset" => serde_json::from_value(value).map(CanonicalRecord::Asset),
            "detection" => serde_json::from_value(value).map(CanonicalRecord::Detection),
            "sensor_health" => serde_json::from_value(value).map(CanonicalRecord::SensorHealth),
            "correlation" => serde_json::from_value(value).map(CanonicalRecord::Correlation),
            other => Err(serde::de::Error::custom(format!(
                "unsupported recordType {other:?}"
            ))),
        }
        .map_err(serde::de::Error::custom)
    }
}

/// Producer batch envelope (PROPOSED `NetworkObservationEnvelopeV1`).
///
/// This contract is not part of the handoff's `network-common-v1.schema.json`
/// `$defs`; it is the team's additive proposal for the producer API body and
/// lives at `contracts-proposed/network-observation-envelope-v1.schema.json`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NetworkObservationEnvelopeV1 {
    pub schema_version: String,
    pub batch_id: String,
    pub sensor_id: String,
    pub scope: Scope,
    pub generated_at: String,
    pub observations: Vec<CanonicalRecord>,
}

impl NetworkObservationEnvelopeV1 {
    pub fn validate(&self) -> Result<(), ContractViolation> {
        super::bounded(&self.batch_id, 8, 200, "envelope.batchId")?;
        super::bounded(&self.sensor_id, 8, 200, "envelope.sensorId")?;
        super::rfc3339(&self.generated_at, "envelope.generatedAt")?;
        self.scope.validate()?;
        bounded_vec(
            &self.observations,
            MAX_BATCH_OBSERVATIONS,
            "envelope.observations",
        )?;
        for record in &self.observations {
            record.validate()?;
        }
        Ok(())
    }
}
