//! PROPOSED canonical network contracts v1.
//!
//! These Rust types are a 1:1 binding of
//! `contracts/proposed/network-common-v1.schema.json` (PROPOSED, not current
//! production authority). Every struct serializes with camelCase keys and
//! rejects unknown fields, mirroring `additionalProperties:false` /
//! `unevaluatedProperties:false` in the JSON Schemas. Enum variants mirror the
//! schema enums exactly; adding a variant is a contract change requiring
//! approval.

pub mod asset;
pub mod correlation;
pub mod detection;
pub mod dns;
pub mod envelope;
pub mod flow;
pub mod health;
pub mod tls;

pub use asset::{AssetRecordType, NetworkAssetV1};
pub use correlation::{CorrelationRecordType, NetworkEndpointCorrelationV1};
pub use detection::{DetectionRecordType, NetworkDetectionV1};
pub use dns::{DNSObservationV1, DnsRecordType};
pub use envelope::{CanonicalRecord, NetworkObservationEnvelopeV1};
pub use flow::{FlowRecordType, NetworkFlowV1};
pub use health::{HealthRecordType, NetworkSensorHealthV1};
pub use tls::{TLSObservationV1, TlsRecordType};

use serde::{Deserialize, Serialize};

/// Contract schema version. The schema pins this with a `const`.
pub const SCHEMA_VERSION: &str = "1.0";

/// Exact tenant/org/environment scope plus optional site/workspace.
/// Mirrors `EntityScope` in the Dashboard tenancy types; reused unchanged.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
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

impl Scope {
    /// Stable, canonical textual form used as identity-hash input. Field order
    /// is fixed and optional fields are skipped when absent.
    pub fn identity_string(&self) -> String {
        let mut value = format!(
            "{}\u{0}{}\u{0}{}",
            self.tenant_id, self.organization_id, self.environment_id
        );
        if let Some(site) = &self.site_id {
            value.push_str("\u{0}site=");
            value.push_str(site);
        }
        if let Some(workspace) = &self.workspace_id {
            value.push_str("\u{0}workspace=");
            value.push_str(workspace);
        }
        value
    }

    pub fn validate(&self) -> Result<(), ContractViolation> {
        bounded(&self.tenant_id, 1, 160, "scope.tenantId")?;
        bounded(&self.organization_id, 1, 160, "scope.organizationId")?;
        bounded(&self.environment_id, 1, 160, "scope.environmentId")?;
        if let Some(site) = &self.site_id {
            bounded(site, 1, 160, "scope.siteId")?;
        }
        if let Some(workspace) = &self.workspace_id {
            bounded(workspace, 1, 160, "scope.workspaceId")?;
        }
        Ok(())
    }
}

/// Provider quality block shared by every canonical record.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Quality {
    pub provider_id: String,
    pub provider_state: ProviderState,
    pub collection_mode: CollectionMode,
    pub coverage: Coverage,
    pub coverage_scope: String,
    pub loss_counter: u64,
    pub restart_counter: u64,
    pub observed_at: String,
}

impl Quality {
    pub fn validate(&self) -> Result<(), ContractViolation> {
        bounded(&self.provider_id, 1, 160, "quality.providerId")?;
        bounded(&self.coverage_scope, 1, 256, "quality.coverageScope")?;
        rfc3339(&self.observed_at, "quality.observedAt")?;
        Ok(())
    }
}

/// Endpoint (network endpoint, not endpoint-agent device).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Endpoint {
    pub ip: String,
    pub port: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mac: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hostname: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub zone: Option<String>,
}

impl Endpoint {
    pub fn validate(&self) -> Result<(), ContractViolation> {
        bounded(&self.ip, 2, 64, "endpoint.ip")?;
        if let Some(mac) = &self.mac {
            bounded(mac, 0, 32, "endpoint.mac")?;
        }
        if let Some(hostname) = &self.hostname {
            bounded(hostname, 0, 253, "endpoint.hostname")?;
        }
        if let Some(zone) = &self.zone {
            bounded(zone, 0, 160, "endpoint.zone")?;
        }
        Ok(())
    }

    /// Canonical identity input: ip:port plus present optional claims.
    pub fn identity_string(&self) -> String {
        let mut value = format!("{}\u{0}{}", self.ip, self.port);
        if let Some(mac) = &self.mac {
            value.push_str("\u{0}mac=");
            value.push_str(mac);
        }
        if let Some(hostname) = &self.hostname {
            value.push_str("\u{0}host=");
            value.push_str(hostname);
        }
        if let Some(zone) = &self.zone {
            value.push_str("\u{0}zone=");
            value.push_str(zone);
        }
        value
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum ProviderState {
    Starting,
    Active,
    Degraded,
    Error,
    Disabled,
    Offline,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum CollectionMode {
    NativeEvent,
    FlowExport,
    Replay,
    PollingMetadata,
    Simulated,
    Unavailable,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Coverage {
    Full,
    Partial,
    Unavailable,
    Unknown,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum SourceType {
    Zeek,
    Ipfix,
    PcapReplay,
    Synthetic,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum TruthState {
    ProviderObserved,
    Simulated,
    Delayed,
    Partial,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Provenance {
    NetworkObserved,
    EndpointObserved,
    Correlated,
    ProviderVerified,
    Inferred,
    Unknown,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Protocol {
    Tcp,
    Udp,
    Icmp,
    Other,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Direction {
    Inbound,
    Outbound,
    Lateral,
    Unknown,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum IdentityState {
    Verified,
    StableObserved,
    Provisional,
    Ambiguous,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Classification {
    Workstation,
    Server,
    Gateway,
    Printer,
    Unknown,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum RelatedEndpointState {
    ProviderVerified,
    Correlated,
    Inferred,
    Unknown,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Low,
    Medium,
    High,
    Critical,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Completeness {
    Complete,
    Partial,
    ProviderLimited,
    Simulated,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum CorrelationState {
    Correlated,
    ProviderVerified,
    Inferred,
    Unknown,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum CorrelationMethod {
    ExactFiveTupleAndTime,
    IpAndTime,
    AssetLink,
    Manual,
    None,
}

/// One contract violation with a JSON path, closed over the same categories a
/// JSON Schema validator would report.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ContractViolation {
    pub field: String,
    pub reason: ViolationReason,
}

impl ContractViolation {
    pub fn new(field: &str, reason: ViolationReason) -> Self {
        Self {
            field: field.to_owned(),
            reason,
        }
    }
}

impl std::fmt::Display for ContractViolation {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.field, self.reason)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ViolationReason {
    Missing,
    Empty,
    TooLong,
    Pattern,
    Range,
    NotRfc3339,
    TooManyItems,
    Duplicate,
}

impl std::fmt::Display for ViolationReason {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let text = match self {
            ViolationReason::Missing => "required value is missing",
            ViolationReason::Empty => "value must not be empty",
            ViolationReason::TooLong => "value exceeds its maximum length",
            ViolationReason::Pattern => "value does not match its pattern",
            ViolationReason::Range => "value is outside its allowed range",
            ViolationReason::NotRfc3339 => "value must be an RFC3339 UTC timestamp",
            ViolationReason::TooManyItems => "collection exceeds its maximum size",
            ViolationReason::Duplicate => "collection contains duplicate values",
        };
        f.write_str(text)
    }
}

pub fn bounded(value: &str, min: usize, max: usize, field: &str) -> Result<(), ContractViolation> {
    if value.len() < min {
        return Err(ContractViolation::new(field, ViolationReason::Empty));
    }
    if value.len() > max {
        return Err(ContractViolation::new(field, ViolationReason::TooLong));
    }
    Ok(())
}

pub fn rfc3339(value: &str, field: &str) -> Result<(), ContractViolation> {
    if chrono::DateTime::parse_from_rfc3339(value).is_err() {
        return Err(ContractViolation::new(field, ViolationReason::NotRfc3339));
    }
    Ok(())
}

pub fn bounded_vec<T>(value: &[T], max: usize, field: &str) -> Result<(), ContractViolation> {
    if value.len() > max {
        return Err(ContractViolation::new(field, ViolationReason::TooManyItems));
    }
    Ok(())
}

/// Shared base-field validation used by every canonical record.
pub struct BaseFields<'a> {
    pub observation_id: &'a str,
    pub sensor_id: &'a str,
    pub source_record_id: &'a str,
    pub observed_at: &'a str,
    pub ingested_at: &'a str,
}

pub fn validate_base(
    base: &BaseFields<'_>,
    scope: &Scope,
    quality: &Quality,
) -> Result<(), ContractViolation> {
    bounded(base.observation_id, 8, 200, "base.observationId")?;
    bounded(base.sensor_id, 8, 200, "base.sensorId")?;
    bounded(base.source_record_id, 1, 256, "base.sourceRecordId")?;
    rfc3339(base.observed_at, "base.observedAt")?;
    rfc3339(base.ingested_at, "base.ingestedAt")?;
    scope.validate()?;
    quality.validate()?;
    Ok(())
}
