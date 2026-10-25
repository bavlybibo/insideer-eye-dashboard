use serde::{Deserialize, Serialize};

use super::{
    bounded, validate_base, BaseFields, ContractViolation, Direction, Endpoint, Protocol,
    Provenance, Quality, Scope, SourceType, TruthState, SCHEMA_VERSION,
};

/// Canonical network flow record (PROPOSED `NetworkFlowV1`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NetworkFlowV1 {
    pub schema_version: String,
    pub record_type: FlowRecordType,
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
    pub flow_id: String,
    pub source: Endpoint,
    pub destination: Endpoint,
    pub protocol: Protocol,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub application_protocol: Option<String>,
    pub direction: Direction,
    pub first_seen: String,
    pub last_seen: String,
    pub duration_milliseconds: u64,
    pub bytes_source_to_destination: u64,
    pub bytes_destination_to_source: u64,
    pub packets_source_to_destination: u64,
    pub packets_destination_to_source: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub connection_state: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum FlowRecordType {
    Flow,
}

impl NetworkFlowV1 {
    pub fn validate(&self) -> Result<(), ContractViolation> {
        if self.schema_version != SCHEMA_VERSION {
            return Err(ContractViolation::new(
                "flow.schemaVersion",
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
        bounded(&self.flow_id, 8, 200, "flow.flowId")?;
        self.source.validate()?;
        self.destination.validate()?;
        if let Some(app) = &self.application_protocol {
            bounded(app, 0, 80, "flow.applicationProtocol")?;
        }
        super::rfc3339(&self.first_seen, "flow.firstSeen")?;
        super::rfc3339(&self.last_seen, "flow.lastSeen")?;
        if let Some(state) = &self.connection_state {
            bounded(state, 0, 80, "flow.connectionState")?;
        }
        Ok(())
    }
}
