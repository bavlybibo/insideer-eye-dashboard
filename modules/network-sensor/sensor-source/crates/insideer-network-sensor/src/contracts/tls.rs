use serde::{Deserialize, Serialize};

use super::{
    bounded, validate_base, BaseFields, ContractViolation, Endpoint, Provenance, Quality, Scope,
    SourceType, TruthState, SCHEMA_VERSION,
};

/// Canonical TLS metadata observation (PROPOSED `TLSObservationV1`).
/// SNI/certificate metadata only; no decryption, no key material.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TLSObservationV1 {
    pub schema_version: String,
    pub record_type: TlsRecordType,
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
    pub tls_id: String,
    pub client: Endpoint,
    pub server: Endpoint,
    pub version: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub server_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cipher: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub certificate_sha256: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub certificate_subject: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub certificate_issuer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub certificate_not_before: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub certificate_not_after: Option<String>,
    pub established: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum TlsRecordType {
    Tls,
}

impl TLSObservationV1 {
    pub fn validate(&self) -> Result<(), ContractViolation> {
        if self.schema_version != SCHEMA_VERSION {
            return Err(ContractViolation::new(
                "tls.schemaVersion",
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
        bounded(&self.tls_id, 0, 200, "tls.tlsId")?;
        self.client.validate()?;
        self.server.validate()?;
        bounded(&self.version, 0, 40, "tls.version")?;
        if let Some(name) = &self.server_name {
            bounded(name, 0, 253, "tls.serverName")?;
        }
        if let Some(cipher) = &self.cipher {
            bounded(cipher, 0, 120, "tls.cipher")?;
        }
        if let Some(hash) = &self.certificate_sha256 {
            if hash.len() != 64
                || !hash
                    .bytes()
                    .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
            {
                return Err(ContractViolation::new(
                    "tls.certificateSha256",
                    super::ViolationReason::Pattern,
                ));
            }
        }
        if let Some(subject) = &self.certificate_subject {
            bounded(subject, 0, 512, "tls.certificateSubject")?;
        }
        if let Some(issuer) = &self.certificate_issuer {
            bounded(issuer, 0, 512, "tls.certificateIssuer")?;
        }
        if let Some(value) = &self.certificate_not_before {
            super::rfc3339(value, "tls.certificateNotBefore")?;
        }
        if let Some(value) = &self.certificate_not_after {
            super::rfc3339(value, "tls.certificateNotAfter")?;
        }
        Ok(())
    }
}
