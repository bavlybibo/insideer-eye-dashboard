//! NET-SCAN-001 — possible scanning behavior (T1046).
//!
//! One source reaches at least 20 unique destination IP/port pairs within 60
//! seconds. Approved scanner identities produce explicit suppression.

use std::collections::BTreeSet;

use super::{
    build_detection, evidence_ids, observed_millis, DetectionContext, DetectionRule, RuleOutcome,
};
use crate::contracts::{CanonicalRecord, Completeness, Direction, Severity};

pub const RULE_ID: &str = "NET-SCAN-001";
pub const UNIQUE_DESTINATION_PAIRS: usize = 20;
pub const WINDOW_MILLIS: i64 = 60_000;

pub struct ScanRule;

impl DetectionRule for ScanRule {
    fn rule_id(&self) -> &'static str {
        RULE_ID
    }

    fn evaluate(
        &self,
        records: &[CanonicalRecord],
        context: &DetectionContext,
    ) -> Vec<RuleOutcome> {
        let mut outcomes = Vec::new();
        let mut flows: Vec<&CanonicalRecord> = records
            .iter()
            .filter(|record| {
                matches!(record, CanonicalRecord::Flow(flow)
                    if matches!(flow.direction, Direction::Outbound | Direction::Lateral))
            })
            .collect();
        flows.sort_by(|left, right| {
            left.observed_at()
                .cmp(right.observed_at())
                .then_with(|| left.observation_id().cmp(right.observation_id()))
        });

        // Group by source IP.
        let mut by_source: Vec<(String, Vec<&CanonicalRecord>)> = Vec::new();
        for record in flows {
            let CanonicalRecord::Flow(flow) = record else {
                continue;
            };
            let source = flow.source.ip.clone();
            match by_source
                .iter_mut()
                .find(|(existing, _)| *existing == source)
            {
                Some((_, group)) => group.push(record),
                None => by_source.push((source, vec![record])),
            }
        }

        for (source, group) in by_source {
            // Sliding 60-second window over sorted timestamps; find the
            // earliest window reaching the unique-pair threshold.
            #[allow(clippy::type_complexity)]
            let mut window: Option<(
                i64,
                BTreeSet<(String, u16)>,
                Vec<&CanonicalRecord>,
            )> = None;
            for start in group.iter().filter_map(|record| observed_millis(record)) {
                let inside: Vec<&CanonicalRecord> = group
                    .iter()
                    .copied()
                    .filter(|record| {
                        observed_millis(record)
                            .map(|millis| millis >= start && millis <= start + WINDOW_MILLIS)
                            .unwrap_or(false)
                    })
                    .collect();
                let pairs: BTreeSet<(String, u16)> = inside
                    .iter()
                    .filter_map(|record| match record {
                        CanonicalRecord::Flow(flow) => {
                            Some((flow.destination.ip.clone(), flow.destination.port))
                        }
                        _ => None,
                    })
                    .collect();
                if pairs.len() >= UNIQUE_DESTINATION_PAIRS {
                    window = Some((start, pairs, inside));
                    break;
                }
            }
            let Some((start, pairs, inside)) = window else {
                continue;
            };
            let evidence = evidence_ids(&inside);
            let matched_facts = vec![
                format!("unique_destination_pairs={}", pairs.len()),
                format!("window_seconds={}", WINDOW_MILLIS / 1000),
                format!("source={source}"),
                format!("unique_destination_pairs_threshold={UNIQUE_DESTINATION_PAIRS}"),
            ];
            if context.is_warm_up(&source_sensor(&inside)) {
                outcomes.push(RuleOutcome::Suppressed {
                    rule_id: RULE_ID.to_owned(),
                    subject: source.clone(),
                    window_start_millis: start,
                    reason: super::SuppressionReason::SensorWarmUp,
                    evidence_ids: evidence.clone(),
                    matched_facts: matched_facts.clone(),
                });
                continue;
            }
            if context.is_approved_scanner(&source) {
                outcomes.push(RuleOutcome::Suppressed {
                    rule_id: RULE_ID.to_owned(),
                    subject: source,
                    window_start_millis: start,
                    reason: super::SuppressionReason::ApprovedScanner,
                    evidence_ids: evidence.clone(),
                    matched_facts: matched_facts.clone(),
                });
                continue;
            }
            let severity = if pairs.len() >= 50 {
                Severity::High
            } else {
                Severity::Medium
            };
            let window_observed_at = inside
                .first()
                .map(|record| record.observed_at().to_owned())
                .unwrap_or_default();
            let detection = build_detection(
                &inside[0].scope().clone(),
                inside[0].sensor_id(),
                RULE_ID,
                "Possible scanning behavior",
                severity,
                70,
                &source,
                start,
                &window_observed_at,
                evidence,
                matched_facts,
                vec!["T1046".to_owned()],
                Vec::new(),
                Completeness::Complete,
            );
            outcomes.push(RuleOutcome::Detection(detection));
        }
        outcomes
    }
}

fn source_sensor(records: &[&CanonicalRecord]) -> String {
    records
        .first()
        .map(|record| record.sensor_id().to_owned())
        .unwrap_or_default()
}
