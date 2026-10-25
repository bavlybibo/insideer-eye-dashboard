//! Detection pack v0.1 (`detection-pack/network-detections-v0.1.json`).
//!
//! Four deterministic rules over canonical records. Every rule:
//! - fires only on exact thresholds from the rule spec;
//! - references the exact contributing observation IDs as evidence;
//! - records missing evidence and completeness explicitly;
//! - treats allowlists and sensor warm-up as explicit, auditable suppression
//!   outcomes — never as silent drops (bonus D).
//!
//! Correlation is temporal evidence, never claimed as causation.

pub mod beacon;
pub mod dns_burst;
pub mod rare_destination;
pub mod scan;

pub use beacon::BeaconRule;
pub use dns_burst::DnsBurstRule;
pub use rare_destination::RareDestinationRule;
pub use scan::ScanRule;

use crate::contracts::{
    CanonicalRecord, Completeness, DetectionRecordType, NetworkDetectionV1, Provenance,
    ProviderState, Quality, Scope, Severity, SourceType, TruthState, SCHEMA_VERSION,
};
use crate::normalization::identity;
use crate::normalization::time::rfc3339_to_epoch_millis;

pub const RULE_VERSION: &str = "1.0.0";

/// Why a rule that matched its thresholds did not produce a finding.
/// Suppression is always an explicit, auditable outcome.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SuppressionReason {
    /// Destination is on the approved-destination allowlist.
    ApprovedDestination,
    /// Source is an approved scanner identity.
    ApprovedScanner,
    /// Client is an approved resolver or documented update service.
    ApprovedResolver,
    /// Destination is approved monitoring / health checking.
    ApprovedMonitoring,
    /// Sensor is inside its warm-up window; baseline not yet trustworthy.
    SensorWarmUp,
}

impl SuppressionReason {
    pub fn code(&self) -> &'static str {
        match self {
            SuppressionReason::ApprovedDestination => "approved_destination",
            SuppressionReason::ApprovedScanner => "approved_scanner",
            SuppressionReason::ApprovedResolver => "approved_resolver",
            SuppressionReason::ApprovedMonitoring => "approved_monitoring",
            SuppressionReason::SensorWarmUp => "sensor_warm_up",
        }
    }
}

/// Result of evaluating one rule over one window/subject.
#[derive(Debug, Clone)]
#[allow(clippy::large_enum_variant)]
pub enum RuleOutcome {
    /// A canonical detection with exact evidence IDs.
    Detection(NetworkDetectionV1),
    /// Thresholds matched but an allowlist/warm-up control applied; the
    /// suppression is recorded, not silently dropped.
    Suppressed {
        rule_id: String,
        subject: String,
        window_start_millis: i64,
        reason: SuppressionReason,
        evidence_ids: Vec<String>,
        matched_facts: Vec<String>,
    },
    /// Thresholds not reached; nothing to report.
    NoMatch,
}

/// Detection input context: scoped baselines and allowlists. Baselines are
/// provider-neutral sets of destination identities observed in the trailing
/// 7-day window; warm-up sensors have no trustworthy baseline yet.
#[derive(Debug, Clone, Default)]
pub struct DetectionContext {
    /// Destinations (IP or domain, lowercased) approved by policy.
    pub approved_destinations: Vec<String>,
    /// Source IPs approved as legitimate scanners (e.g. vulnerability scans).
    pub approved_scanners: Vec<String>,
    /// Clients approved as resolvers / update services.
    pub approved_resolvers: Vec<String>,
    /// Destinations approved as monitoring/health-check endpoints.
    pub approved_monitoring: Vec<String>,
    /// Sensors still inside their warm-up window.
    pub warm_up_sensors: Vec<String>,
    /// Destination IPs seen in the scoped 7-day baseline.
    pub baseline_destinations: Vec<String>,
    /// True when the baseline was actually loaded (vs. absent).
    pub baseline_available: bool,
}

impl DetectionContext {
    pub fn is_approved_destination(&self, value: &str) -> bool {
        self.approved_destinations
            .iter()
            .any(|approved| approved.eq_ignore_ascii_case(value))
    }
    pub fn is_approved_scanner(&self, value: &str) -> bool {
        self.approved_scanners
            .iter()
            .any(|approved| approved.eq_ignore_ascii_case(value))
    }
    pub fn is_approved_resolver(&self, value: &str) -> bool {
        self.approved_resolvers
            .iter()
            .any(|approved| approved.eq_ignore_ascii_case(value))
    }
    pub fn is_approved_monitoring(&self, value: &str) -> bool {
        self.approved_monitoring
            .iter()
            .any(|approved| approved.eq_ignore_ascii_case(value))
    }
    pub fn is_warm_up(&self, sensor_id: &str) -> bool {
        self.warm_up_sensors
            .iter()
            .any(|sensor| sensor == sensor_id)
    }
    pub fn baseline_seen(&self, destination_ip: &str) -> bool {
        self.baseline_destinations
            .iter()
            .any(|seen| seen.eq_ignore_ascii_case(destination_ip))
    }
}

/// Build the canonical quality block for a detection derived from input
/// records.
pub fn detection_quality(input: &[&CanonicalRecord]) -> Quality {
    let first = input.first();
    Quality {
        provider_id: "insideer.network.detection".to_owned(),
        provider_state: ProviderState::Active,
        collection_mode: crate::contracts::CollectionMode::NativeEvent,
        coverage: crate::contracts::Coverage::Partial,
        coverage_scope: "detection_window_inputs".to_owned(),
        loss_counter: 0,
        restart_counter: 0,
        observed_at: first
            .map(|record| record.observed_at())
            .unwrap_or_default()
            .to_owned(),
    }
}

/// Assemble a canonical detection record with deterministic identity.
#[allow(clippy::too_many_arguments)]
pub fn build_detection(
    scope: &Scope,
    sensor_id: &str,
    rule_id: &str,
    title: &str,
    severity: Severity,
    score: u8,
    subject: &str,
    window_start_millis: i64,
    window_observed_at: &str,
    evidence_ids: Vec<String>,
    matched_facts: Vec<String>,
    mitre_techniques: Vec<String>,
    missing_evidence: Vec<String>,
    completeness: Completeness,
) -> NetworkDetectionV1 {
    let observation_id =
        identity::detection_id(scope, sensor_id, rule_id, subject, window_start_millis);
    let mut quality = detection_quality(&[]);
    quality.observed_at = window_observed_at.to_owned();
    NetworkDetectionV1 {
        schema_version: SCHEMA_VERSION.to_owned(),
        record_type: DetectionRecordType::Detection,
        observation_id: observation_id.clone(),
        sensor_id: sensor_id.to_owned(),
        scope: scope.clone(),
        source_type: SourceType::Zeek,
        source_record_id: observation_id.clone(),
        observed_at: window_observed_at.to_owned(),
        ingested_at: window_observed_at.to_owned(),
        truth_state: TruthState::ProviderObserved,
        provenance: Provenance::NetworkObserved,
        quality,
        detection_id: observation_id,
        rule_id: rule_id.to_owned(),
        rule_version: RULE_VERSION.to_owned(),
        title: title.to_owned(),
        severity,
        score,
        evidence_ids,
        matched_facts,
        mitre_techniques: Some(mitre_techniques),
        completeness,
        missing_evidence,
    }
}

/// Build the auditable allowlist/warm-up evidence record (bonus D): a
/// canonical detection-shaped record with provenance provider_verified that
/// documents WHY a threshold-matching subject was not reported. Never a
/// silent drop.
pub fn build_suppression_record(
    scope: &Scope,
    sensor_id: &str,
    rule_id: &str,
    subject: &str,
    reason: SuppressionReason,
    evidence_ids: Vec<String>,
    matched_facts: Vec<String>,
) -> NetworkDetectionV1 {
    let now = crate::normalization::time::now_rfc3339();
    let mut facts = matched_facts;
    facts.push(format!("suppression_reason={}", reason.code()));
    facts.push(format!("suppressed_subject={subject}"));
    let mut evidence = evidence_ids;
    evidence.sort();
    evidence.dedup();
    evidence.truncate(256);
    let observation_id = identity::detection_id(scope, sensor_id, rule_id, subject, 0);
    NetworkDetectionV1 {
        schema_version: SCHEMA_VERSION.to_owned(),
        record_type: DetectionRecordType::Detection,
        observation_id: observation_id.clone(),
        sensor_id: sensor_id.to_owned(),
        scope: scope.clone(),
        source_type: SourceType::Zeek,
        source_record_id: observation_id.clone(),
        observed_at: now.clone(),
        ingested_at: now,
        truth_state: TruthState::ProviderObserved,
        provenance: Provenance::ProviderVerified,
        quality: {
            let mut quality = detection_quality(&[]);
            quality.observed_at = crate::normalization::time::now_rfc3339();
            quality
        },
        detection_id: observation_id,
        rule_id: rule_id.to_owned(),
        rule_version: RULE_VERSION.to_owned(),
        title: format!("Allowlist/warm-up suppression evidence ({rule_id})"),
        severity: Severity::Low,
        score: 10,
        evidence_ids: evidence,
        matched_facts: facts,
        mitre_techniques: None,
        completeness: Completeness::Complete,
        missing_evidence: Vec::new(),
    }
}

/// Bounded, deterministic evidence list: sorted, deduplicated, capped at 256.
pub fn evidence_ids(records: &[&CanonicalRecord]) -> Vec<String> {
    let mut ids: Vec<String> = records
        .iter()
        .map(|record| record.observation_id().to_owned())
        .collect();
    ids.sort();
    ids.dedup();
    ids.truncate(256);
    ids
}

/// Window helper: epoch millis of a record, or None when unparseable.
pub fn observed_millis(record: &CanonicalRecord) -> Option<i64> {
    rfc3339_to_epoch_millis(record.observed_at()).ok()
}

/// Sort records deterministically by (observed time, observation id).
pub fn sort_records(records: &mut [CanonicalRecord]) {
    records.sort_by(|left, right| {
        left.observed_at()
            .cmp(right.observed_at())
            .then_with(|| left.observation_id().cmp(right.observation_id()))
    });
}

/// Evaluate all four rules over a corpus of canonical records. Suppressed
/// matches are returned as explicit outcomes, never dropped silently.
pub fn evaluate_all(records: &[CanonicalRecord], context: &DetectionContext) -> Vec<RuleOutcome> {
    let mut outcomes = Vec::new();
    outcomes.extend(RareDestinationRule.evaluate(records, context));
    outcomes.extend(ScanRule.evaluate(records, context));
    outcomes.extend(DnsBurstRule.evaluate(records, context));
    outcomes.extend(BeaconRule.evaluate(records, context));
    outcomes
}

/// Shared rule interface.
pub trait DetectionRule {
    fn rule_id(&self) -> &'static str;
    fn evaluate(&self, records: &[CanonicalRecord], context: &DetectionContext)
        -> Vec<RuleOutcome>;
}
