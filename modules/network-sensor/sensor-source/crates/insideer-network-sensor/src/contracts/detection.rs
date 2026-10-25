use serde::{Deserialize, Serialize};

use super::{
    bounded, bounded_vec, validate_base, BaseFields, Completeness, ContractViolation, Provenance,
    Quality, Scope, Severity, SourceType, TruthState, SCHEMA_VERSION,
};

/// Canonical detection record (PROPOSED `NetworkDetectionV1`). Every detection
/// references exact evidence observation IDs and records completeness and
/// missing evidence explicitly.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NetworkDetectionV1 {
    pub schema_version: String,
    pub record_type: DetectionRecordType,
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
    pub detection_id: String,
    pub rule_id: String,
    pub rule_version: String,
    pub title: String,
    pub severity: Severity,
    pub score: u8,
    pub evidence_ids: Vec<String>,
    pub matched_facts: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mitre_techniques: Option<Vec<String>>,
    pub completeness: Completeness,
    pub missing_evidence: Vec<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum DetectionRecordType {
    Detection,
}

fn is_mitre_base(value: &str) -> bool {
    value.len() == 5 && value.starts_with('T') && value[1..].bytes().all(|b| b.is_ascii_digit())
}

impl NetworkDetectionV1 {
    pub fn validate(&self) -> Result<(), ContractViolation> {
        if self.schema_version != SCHEMA_VERSION {
            return Err(ContractViolation::new(
                "detection.schemaVersion",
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
        bounded(&self.detection_id, 0, 200, "detection.detectionId")?;
        bounded(&self.rule_id, 0, 160, "detection.ruleId")?;
        bounded(&self.rule_version, 0, 40, "detection.ruleVersion")?;
        bounded(&self.title, 0, 240, "detection.title")?;
        if self.score > 100 {
            return Err(ContractViolation::new(
                "detection.score",
                super::ViolationReason::Range,
            ));
        }
        if self.evidence_ids.is_empty() || self.evidence_ids.len() > 256 {
            return Err(ContractViolation::new(
                "detection.evidenceIds",
                super::ViolationReason::TooManyItems,
            ));
        }
        for evidence in &self.evidence_ids {
            bounded(evidence, 0, 200, "detection.evidenceIds[]")?;
        }
        bounded_vec(&self.matched_facts, 64, "detection.matchedFacts")?;
        for fact in &self.matched_facts {
            bounded(fact, 0, 512, "detection.matchedFacts[]")?;
        }
        if let Some(techniques) = &self.mitre_techniques {
            bounded_vec(techniques, 12, "detection.mitreTechniques")?;
            for technique in techniques {
                let ok = match technique.split_once('.') {
                    Some((base, sub)) => {
                        technique.len() == 9
                            && is_mitre_base(base)
                            && sub.len() == 3
                            && sub.bytes().all(|b| b.is_ascii_digit())
                    }
                    None => is_mitre_base(technique),
                };
                if !ok {
                    return Err(ContractViolation::new(
                        "detection.mitreTechniques[]",
                        super::ViolationReason::Pattern,
                    ));
                }
            }
        }
        bounded_vec(&self.missing_evidence, 32, "detection.missingEvidence")?;
        for missing in &self.missing_evidence {
            bounded(missing, 0, 200, "detection.missingEvidence[]")?;
        }
        Ok(())
    }
}
