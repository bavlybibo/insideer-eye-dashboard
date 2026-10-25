use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Scope {
    pub tenant_id: String,
    pub organization_id: String,
    pub environment_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub site_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub workspace_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Quality {
    pub provider_id: String,
    pub provider_state: String,
    pub collection_mode: String,
    pub coverage: String,
    pub coverage_scope: String,
    pub loss_counter: u64,
    pub restart_counter: u64,
    pub observed_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NetworkEndpoint {
    pub ip: String,
    pub port: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mac: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hostname: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub zone: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NetworkFlowV1 {
    pub schema_version: String,
    pub record_type: String,
    pub observation_id: String,
    pub sensor_id: String,
    pub scope: Scope,
    pub source_type: String,
    pub source_record_id: String,
    pub observed_at: String,
    pub ingested_at: String,
    pub truth_state: String,
    pub provenance: String,
    pub quality: Quality,
    pub flow_id: String,
    pub source: NetworkEndpoint,
    pub destination: NetworkEndpoint,
    pub protocol: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub application_protocol: Option<String>,
    pub direction: String,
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
