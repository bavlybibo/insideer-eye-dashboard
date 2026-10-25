use serde::{Deserialize, Serialize};

use super::{
    bounded, bounded_vec, validate_base, BaseFields, Classification, ContractViolation,
    IdentityState, Provenance, Quality, RelatedEndpointState, Scope, SourceType, TruthState,
    SCHEMA_VERSION,
};

/// Passively discovered network asset (PROPOSED `NetworkAssetV1`).
/// IP, MAC, hostname, endpoint deviceId, and user are separate claims; they
/// are never merged merely because values co-occur once.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NetworkAssetV1 {
    pub schema_version: String,
    pub record_type: AssetRecordType,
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
    pub asset_id: String,
    pub identity_state: IdentityState,
    pub classification: Classification,
    pub classification_confidence: u8,
    pub first_seen: String,
    pub last_seen: String,
    pub ip_addresses: Vec<String>,
    pub mac_addresses: Vec<String>,
    pub hostnames: Vec<String>,
    pub observed_services: Vec<String>,
    pub protocols: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub related_endpoint_id: Option<String>,
    pub related_endpoint_state: RelatedEndpointState,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum AssetRecordType {
    Asset,
}

impl NetworkAssetV1 {
    pub fn validate(&self) -> Result<(), ContractViolation> {
        if self.schema_version != SCHEMA_VERSION {
            return Err(ContractViolation::new(
                "asset.schemaVersion",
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
        bounded(&self.asset_id, 0, 200, "asset.assetId")?;
        if self.classification_confidence > 100 {
            return Err(ContractViolation::new(
                "asset.classificationConfidence",
                super::ViolationReason::Range,
            ));
        }
        super::rfc3339(&self.first_seen, "asset.firstSeen")?;
        super::rfc3339(&self.last_seen, "asset.lastSeen")?;
        bounded_vec(&self.ip_addresses, 64, "asset.ipAddresses")?;
        for ip in &self.ip_addresses {
            bounded(ip, 0, 64, "asset.ipAddresses[]")?;
        }
        bounded_vec(&self.mac_addresses, 16, "asset.macAddresses")?;
        for mac in &self.mac_addresses {
            bounded(mac, 0, 32, "asset.macAddresses[]")?;
        }
        bounded_vec(&self.hostnames, 32, "asset.hostnames")?;
        for hostname in &self.hostnames {
            bounded(hostname, 0, 253, "asset.hostnames[]")?;
        }
        bounded_vec(&self.observed_services, 128, "asset.observedServices")?;
        for service in &self.observed_services {
            bounded(service, 0, 120, "asset.observedServices[]")?;
        }
        bounded_vec(&self.protocols, 64, "asset.protocols")?;
        for protocol in &self.protocols {
            bounded(protocol, 0, 40, "asset.protocols[]")?;
        }
        if let Some(endpoint_id) = &self.related_endpoint_id {
            bounded(endpoint_id, 0, 200, "asset.relatedEndpointId")?;
        }
        Ok(())
    }
}
