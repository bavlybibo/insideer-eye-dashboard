use serde::{Deserialize, Serialize};

use super::{
    bounded, bounded_vec, validate_base, BaseFields, ContractViolation, CorrelationMethod,
    CorrelationState, Provenance, Quality, Scope, SourceType, TruthState, SCHEMA_VERSION,
};

/// Optional endpoint correlation (PROPOSED `NetworkEndpointCorrelationV1`).
///
/// A network record never requires this correlation and temporal correlation
/// is never claimed as causation: method, window, confidence, evidence IDs,
/// and state are always explicit.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NetworkEndpointCorrelationV1 {
    pub schema_version: String,
    pub record_type: CorrelationRecordType,
    pub observation_id: String,
    pub sensor_id: String,
    pub scope: Scope,
    pub source_type: SourceType,
    pub source_record_id: String,
    pub observed_at: String,
    pub ingested_at: String,
    pub truth_state: TruthState,
    pub provenance: Provenance,
    pub quality: Quality,
    pub correlation_id: String,
    pub network_observation_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub endpoint_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub user_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub process_instance_key: Option<String>,
    pub state: CorrelationState,
    pub method: CorrelationMethod,
    pub confidence: u8,
    pub evidence_ids: Vec<String>,
    pub window_start: String,
    pub window_end: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum CorrelationRecordType {
    Correlation,
}

impl NetworkEndpointCorrelationV1 {
    pub fn validate(&self) -> Result<(), ContractViolation> {
        if self.schema_version != SCHEMA_VERSION {
            return Err(ContractViolation::new(
                "correlation.schemaVersion",
                super::ViolationReason::Pattern,
            ));
        }
        validate_base(
            &BaseFields {
                observation_id: &self.observation_id,
                sensor_id: &self.sensor_id,
                source_record_id: &self.source_record_id,
                observed_at: &self.observed_at,
                ingested_at: &self.ingested_at,
            },
            &self.scope,
            &self.quality,
        )?;
        bounded(&self.correlation_id, 0, 200, "correlation.correlationId")?;
        bounded(
            &self.network_observation_id,
            0,
            200,
            "correlation.networkObservationId",
        )?;
        if let Some(id) = &self.endpoint_id {
            bounded(id, 0, 200, "correlation.endpointId")?;
        }
        if let Some(id) = &self.device_id {
            bounded(id, 0, 200, "correlation.deviceId")?;
        }
        if let Some(id) = &self.user_id {
            bounded(id, 0, 200, "correlation.userId")?;
        }
        if let Some(key) = &self.process_instance_key {
            bounded(key, 0, 256, "correlation.processInstanceKey")?;
        }
        if self.confidence > 100 {
            return Err(ContractViolation::new(
                "correlation.confidence",
                super::ViolationReason::Range,
            ));
        }
        bounded_vec(&self.evidence_ids, 32, "correlation.evidenceIds")?;
        for evidence in &self.evidence_ids {
            bounded(evidence, 0, 200, "correlation.evidenceIds[]")?;
        }
        super::rfc3339(&self.window_start, "correlation.windowStart")?;
        super::rfc3339(&self.window_end, "correlation.windowEnd")?;
        Ok(())
    }
}
