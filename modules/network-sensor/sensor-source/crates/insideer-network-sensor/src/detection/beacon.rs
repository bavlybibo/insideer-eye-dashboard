//! NET-BEACON-001 — beacon-like periodic connection (T1071).
//!
//! At least 8 connections to one destination with an interval coefficient of
//! variation <= 0.10 and total span >= 7 minutes. Approved monitoring
//! endpoints produce explicit suppression.

use super::{
    build_detection, evidence_ids, observed_millis, DetectionContext, DetectionRule, RuleOutcome,
};
use crate::contracts::{CanonicalRecord, Completeness, Severity};

pub const RULE_ID: &str = "NET-BEACON-001";
pub const MIN_CONNECTIONS: usize = 8;
pub const MAXIMUM_INTERVAL_CV: f64 = 0.10;
pub const MINIMUM_SPAN_MILLIS: i64 = 420_000;

pub struct BeaconRule;

/// Population coefficient of variation of the inter-arrival intervals.
pub fn interval_coefficient_of_variation(millis: &[i64]) -> Option<f64> {
    if millis.len() < 2 {
        return None;
    }
    let mean = millis.iter().sum::<i64>() as f64 / millis.len() as f64;
    if mean == 0.0 {
        return None;
    }
    let variance = millis
        .iter()
        .map(|value| {
            let delta = *value as f64 - mean;
            delta * delta
        })
        .sum::<f64>()
        / millis.len() as f64;
    Some(variance.sqrt() / mean)
}

impl DetectionRule for BeaconRule {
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
            .filter(|record| matches!(record, CanonicalRecord::Flow(_)))
            .collect();
        flows.sort_by(|left, right| {
            left.observed_at()
                .cmp(right.observed_at())
                .then_with(|| left.observation_id().cmp(right.observation_id()))
        });

        // Group by (source ip, destination ip, destination port).
        let mut by_destination: Vec<(String, Vec<&CanonicalRecord>)> = Vec::new();
        for record in flows.iter().copied() {
            let CanonicalRecord::Flow(flow) = record else {
                continue;
            };
            let key = format!(
                "{}>{}:{}",
                flow.source.ip, flow.destination.ip, flow.destination.port
            );
            match by_destination
                .iter_mut()
                .find(|(existing, _)| *existing == key)
            {
                Some((_, group)) => group.push(record),
                None => by_destination.push((key, vec![record])),
            }
        }

        for (subject, group) in by_destination {
            if group.len() < MIN_CONNECTIONS {
                continue;
            }
            let mut timestamps: Vec<i64> = group
                .iter()
                .filter_map(|record| observed_millis(record))
                .collect();
            timestamps.sort_unstable();
            if timestamps.len() < MIN_CONNECTIONS {
                continue;
            }
            let span = timestamps.last().unwrap() - timestamps.first().unwrap();
            let intervals: Vec<i64> = timestamps
                .windows(2)
                .map(|pair| pair[1] - pair[0])
                .collect();
            let Some(cv) = interval_coefficient_of_variation(&intervals) else {
                continue;
            };
            let within_thresholds = group.len() >= MIN_CONNECTIONS
                && span >= MINIMUM_SPAN_MILLIS
                && cv <= MAXIMUM_INTERVAL_CV;
            if !within_thresholds {
                continue;
            }
            let evidence = evidence_ids(&group);
            let matched_facts = vec![
                format!("connections={}", group.len()),
                format!("interval_coefficient_of_variation={cv:.3}"),
                format!("span_seconds={}", span / 1000),
                format!("subject={subject}"),
                format!("minimum_connections={MIN_CONNECTIONS}"),
                format!("maximum_interval_cv={MAXIMUM_INTERVAL_CV}"),
            ];
            if context.is_warm_up(&subject_sensor(&group)) {
                outcomes.push(RuleOutcome::Suppressed {
                    rule_id: RULE_ID.to_owned(),
                    subject: subject.clone(),
                    window_start_millis: timestamps[0],
                    reason: super::SuppressionReason::SensorWarmUp,
                    evidence_ids: evidence.clone(),
                    matched_facts: matched_facts.clone(),
                });
                continue;
            }
            if context.is_approved_monitoring(&monitoring_key(&group)) {
                outcomes.push(RuleOutcome::Suppressed {
                    rule_id: RULE_ID.to_owned(),
                    subject,
                    window_start_millis: timestamps[0],
                    reason: super::SuppressionReason::ApprovedMonitoring,
                    evidence_ids: evidence.clone(),
                    matched_facts: matched_facts.clone(),
                });
                continue;
            }
            let window_observed_at = group
                .first()
                .map(|record| record.observed_at().to_owned())
                .unwrap_or_default();
            let detection = build_detection(
                &group[0].scope().clone(),
                group[0].sensor_id(),
                RULE_ID,
                "Beacon-like periodic connection",
                Severity::Medium,
                65,
                &subject,
                timestamps[0],
                &window_observed_at,
                evidence,
                matched_facts,
                vec!["T1071".to_owned()],
                Vec::new(),
                Completeness::Complete,
            );
            outcomes.push(RuleOutcome::Detection(detection));
        }
        outcomes
    }
}

fn subject_sensor(records: &[&CanonicalRecord]) -> String {
    records
        .first()
        .map(|record| record.sensor_id().to_owned())
        .unwrap_or_default()
}

/// Monitoring allowlists match on destination ip:port.
fn monitoring_key(records: &[&CanonicalRecord]) -> String {
    records
        .first()
        .and_then(|record| match record {
            CanonicalRecord::Flow(flow) => {
                Some(format!("{}:{}", flow.destination.ip, flow.destination.port))
            }
            _ => None,
        })
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cv_is_low_for_regular_intervals() {
        let intervals = vec![30_000, 30_000, 30_000, 30_000];
        let cv = interval_coefficient_of_variation(&intervals).unwrap();
        assert!(cv <= MAXIMUM_INTERVAL_CV);
    }

    #[test]
    fn cv_is_high_for_irregular_intervals() {
        let intervals = vec![5_000, 90_000, 12_000, 60_000];
        let cv = interval_coefficient_of_variation(&intervals).unwrap();
        assert!(cv > MAXIMUM_INTERVAL_CV);
    }

    #[test]
    fn cv_undefined_for_single_interval() {
        assert!(interval_coefficient_of_variation(&[]).is_none());
    }
}
