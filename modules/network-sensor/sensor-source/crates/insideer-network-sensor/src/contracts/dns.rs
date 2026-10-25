use serde::{Deserialize, Serialize};

use super::{
    bounded, bounded_vec, validate_base, BaseFields, ContractViolation, Endpoint, Provenance,
    Quality, Scope, SourceType, TruthState, SCHEMA_VERSION,
};

/// Canonical DNS observation (PROPOSED `DNSObservationV1`). Query/answer
/// metadata only; DNS packet payloads are never collected.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DNSObservationV1 {
    pub schema_version: String,
    pub record_type: DnsRecordType,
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
    pub query_id: String,
    pub client: Endpoint,
    pub resolver: Endpoint,
    pub query_name: String,
    pub query_type: String,
    pub response_code: String,
    pub answers: Vec<String>,
    pub authoritative: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub latency_milliseconds: Option<u64>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum DnsRecordType {
    Dns,
}

impl DNSObservationV1 {
    pub fn validate(&self) -> Result<(), ContractViolation> {
        if self.schema_version != SCHEMA_VERSION {
            return Err(ContractViolation::new(
                "dns.schemaVersion",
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
        bounded(&self.query_id, 0, 200, "dns.queryId")?;
        self.client.validate()?;
        self.resolver.validate()?;
        bounded(&self.query_name, 1, 253, "dns.queryName")?;
        bounded(&self.query_type, 1, 32, "dns.queryType")?;
        bounded(&self.response_code, 1, 32, "dns.responseCode")?;
        bounded_vec(&self.answers, 64, "dns.answers")?;
        for answer in &self.answers {
            bounded(answer, 0, 512, "dns.answers[]")?;
        }
        Ok(())
    }
}
