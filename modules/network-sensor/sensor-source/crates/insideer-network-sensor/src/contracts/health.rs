use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::{
    bounded, bounded_vec, validate_base, BaseFields, ContractViolation, Provenance, ProviderState,
    Quality, Scope, SourceType, TruthState, SCHEMA_VERSION,
};

/// Canonical sensor health record (PROPOSED `NetworkSensorHealthV1`).
///
/// `source_states` uses the schema's six provider states per source. The
/// sensor runtime's own health model uses the closed ten-state set defined by
/// the handoff (starting, active, degraded, error, disabled, not_configured,
/// authentication_failed, permission_missing, rate_limited, offline); see
/// `crate::runtime::health::SensorHealthState`. The runtime state is carried
/// on the heartbeat API, and its mapping into `provider_state` is documented
/// in SECURITY_PRIVACY_BOUNDARIES.md §health-truth.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NetworkSensorHealthV1 {
    pub schema_version: String,
    pub record_type: HealthRecordType,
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
    pub capabilities: Vec<String>,
    pub source_states: BTreeMap<String, ProviderState>,
    pub queue_depth: u64,
    pub queue_utilization_percent: u8,
    pub parse_failures: u64,
    pub dropped_records: u64,
    pub last_source_record_at: String,
    pub last_successful_ingest_at: String,
    pub clock_skew_seconds: i64,
    pub sensor_version: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub zeek_version: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum HealthRecordType {
    SensorHealth,
}

impl NetworkSensorHealthV1 {
    pub fn validate(&self) -> Result<(), ContractViolation> {
        if self.schema_version != SCHEMA_VERSION {
            return Err(ContractViolation::new(
                "sensorHealth.schemaVersion",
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
        bounded_vec(&self.capabilities, 64, "sensorHealth.capabilities")?;
        for capability in &self.capabilities {
            bounded(capability, 0, 160, "sensorHealth.capabilities[]")?;
        }
        if self.source_states.len() > 32 {
            return Err(ContractViolation::new(
                "sensorHealth.sourceStates",
                super::ViolationReason::TooManyItems,
            ));
        }
        if self.queue_utilization_percent > 100 {
            return Err(ContractViolation::new(
                "sensorHealth.queueUtilizationPercent",
                super::ViolationReason::Range,
            ));
        }
        super::rfc3339(
            &self.last_source_record_at,
            "sensorHealth.lastSourceRecordAt",
        )?;
        super::rfc3339(
            &self.last_successful_ingest_at,
            "sensorHealth.lastSuccessfulIngestAt",
        )?;
        bounded(&self.sensor_version, 0, 80, "sensorHealth.sensorVersion")?;
        if let Some(version) = &self.zeek_version {
            bounded(version, 0, 80, "sensorHealth.zeekVersion")?;
        }
        Ok(())
    }
}
