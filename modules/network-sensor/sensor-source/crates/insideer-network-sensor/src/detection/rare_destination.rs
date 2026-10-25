//! NET-RARE-DEST-001 — rare outbound destination (T1041).
//!
//! Destination absent from the scoped 7-day baseline and at least 3 outbound
//! connections within 15 minutes. Approved destinations and sensors inside
//! their warm-up window produce explicit suppression outcomes, never silent
//! drops.

use super::{
    build_detection, evidence_ids, observed_millis, DetectionContext, DetectionRule, RuleOutcome,
};
use crate::contracts::{CanonicalRecord, Completeness, Severity};

pub const RULE_ID: &str = "NET-RARE-DEST-001";
pub const MIN_CONNECTIONS: usize = 3;
pub const WINDOW_MILLIS: i64 = 900_000;
pub const BASELINE_DAYS: i64 = 7;

pub struct RareDestinationRule;

impl DetectionRule for RareDestinationRule {
    fn rule_id(&self) -> &'static str {
        RULE_ID
    }

    fn evaluate(
        &self,
        records: &[CanonicalRecord],
        context: &DetectionContext,
    ) -> Vec<RuleOutcome> {
        let mut outcomes = Vec::new();
        // Deterministic corpus: outbound flows sorted by time then id.
        let mut flows: Vec<&CanonicalRecord> = records
            .iter()
            .filter(|record| matches!(record, CanonicalRecord::Flow(flow) if flow.direction == crate::contracts::Direction::Outbound))
            .collect();
        flows.sort_by(|left, right| {
            left.observed_at()
                .cmp(right.observed_at())
                .then_with(|| left.observation_id().cmp(right.observation_id()))
        });

        // Group by destination IP, then find the earliest qualifying window.
        let mut by_destination: Vec<(String, Vec<&CanonicalRecord>)> = Vec::new();
        for record in flows {
            let CanonicalRecord::Flow(flow) = record else {
                continue;
            };
            let destination = flow.destination.ip.clone();
            match by_destination
                .iter_mut()
                .find(|(existing, _)| *existing == destination)
            {
                Some((_, group)) => group.push(record),
                None => by_destination.push((destination, vec![record])),
            }
        }

        for (destination, group) in by_destination {
            let timestamps: Vec<i64> = group
                .iter()
                .filter_map(|record| observed_millis(record))
                .collect();
            if timestamps.len() < MIN_CONNECTIONS {
                continue;
            }
            // Sliding window: earliest start whose window holds the minimum.
            let mut window_start: Option<(i64, Vec<&CanonicalRecord>)> = None;
            for start in &timestamps {
                let inside: Vec<&CanonicalRecord> = group
                    .iter()
                    .copied()
                    .filter(|record| {
                        observed_millis(record)
                            .map(|millis| millis >= *start && millis <= start + WINDOW_MILLIS)
                            .unwrap_or(false)
                    })
                    .collect();
                if inside.len() >= MIN_CONNECTIONS {
                    window_start = Some((*start, inside));
                    break;
                }
            }
            let Some((start, inside)) = window_start else {
                continue;
            };
            let evidence = evidence_ids(&inside);
            let matched_facts = vec![
                format!("connections={}", inside.len()),
                format!("window_seconds={}", WINDOW_MILLIS / 1000),
                format!("destination={destination}"),
                format!("minimum_connections={MIN_CONNECTIONS}"),
            ];
            if context.is_warm_up(&first_sensor(&inside)) {
                outcomes.push(RuleOutcome::Suppressed {
                    rule_id: RULE_ID.to_owned(),
                    subject: destination.clone(),
                    window_start_millis: start,
                    reason: super::SuppressionReason::SensorWarmUp,
                    evidence_ids: evidence.clone(),
                    matched_facts: matched_facts.clone(),
                });
                continue;
            }
            if context.is_approved_destination(&destination) {
                outcomes.push(RuleOutcome::Suppressed {
                    rule_id: RULE_ID.to_owned(),
                    subject: destination,
                    window_start_millis: start,
                    reason: super::SuppressionReason::ApprovedDestination,
                    evidence_ids: evidence.clone(),
                    matched_facts: matched_facts.clone(),
                });
                continue;
            }
            let mut missing_evidence = Vec::new();
            let mut completeness = Completeness::Complete;
            if !context.baseline_available {
                completeness = Completeness::Partial;
                missing_evidence.push("baseline.destinationSeen".to_owned());
            } else if context.baseline_seen(&destination) {
                // Seen in the trailing baseline window: not rare. This is a
                // deterministic non-fire, recorded as no match.
                continue;
            }
            let window_observed_at = inside
                .first()
                .map(|record| record.observed_at().to_owned())
                .unwrap_or_default();
            let detection = build_detection(
                &inside[0].scope().clone(),
                inside[0].sensor_id(),
                RULE_ID,
                "Rare outbound destination",
                Severity::Medium,
                60,
                &destination,
                start,
                &window_observed_at,
                evidence,
                matched_facts,
                vec!["T1041".to_owned()],
                missing_evidence,
                completeness,
            );
            outcomes.push(RuleOutcome::Detection(detection));
        }
        outcomes
    }
}

fn first_sensor(records: &[&CanonicalRecord]) -> String {
    records
        .first()
        .map(|record| record.sensor_id().to_owned())
        .unwrap_or_default()
}
