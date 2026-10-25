//! NET-DNS-BURST-001 — DNS failure burst (T1071.004).
//!
//! One client issues at least 50 queries in 60 seconds with an NXDOMAIN
//! ratio of at least 0.70. Approved resolvers / update services produce
//! explicit suppression.

use super::{
    build_detection, evidence_ids, observed_millis, DetectionContext, DetectionRule, RuleOutcome,
};
use crate::contracts::{CanonicalRecord, Completeness, Severity};

pub const RULE_ID: &str = "NET-DNS-BURST-001";
pub const MINIMUM_QUERIES: usize = 50;
pub const WINDOW_MILLIS: i64 = 60_000;
pub const MINIMUM_NXDOMAIN_RATIO: f64 = 0.70;

pub struct DnsBurstRule;

impl DetectionRule for DnsBurstRule {
    fn rule_id(&self) -> &'static str {
        RULE_ID
    }

    fn evaluate(
        &self,
        records: &[CanonicalRecord],
        context: &DetectionContext,
    ) -> Vec<RuleOutcome> {
        let mut outcomes = Vec::new();
        let mut queries: Vec<&CanonicalRecord> = records
            .iter()
            .filter(|record| matches!(record, CanonicalRecord::Dns(_)))
            .collect();
        queries.sort_by(|left, right| {
            left.observed_at()
                .cmp(right.observed_at())
                .then_with(|| left.observation_id().cmp(right.observation_id()))
        });

        let mut by_client: Vec<(String, Vec<&CanonicalRecord>)> = Vec::new();
        for record in queries.iter().copied() {
            let CanonicalRecord::Dns(dns) = record else {
                continue;
            };
            let client = dns.client.ip.clone();
            match by_client
                .iter_mut()
                .find(|(existing, _)| *existing == client)
            {
                Some((_, group)) => group.push(record),
                None => by_client.push((client, vec![record])),
            }
        }

        for (client, group) in by_client {
            let mut window: Option<(i64, usize, usize, Vec<&CanonicalRecord>)> = None;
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
                let total = inside.len();
                if total < MINIMUM_QUERIES {
                    continue;
                }
                let nxdomain = inside
                    .iter()
                    .filter(|record| {
                        matches!(record, CanonicalRecord::Dns(dns) if dns.response_code.eq_ignore_ascii_case("NXDOMAIN"))
                    })
                    .count();
                if nxdomain as f64 / total as f64 >= MINIMUM_NXDOMAIN_RATIO {
                    window = Some((start, total, nxdomain, inside));
                    break;
                }
            }
            let Some((start, total, nxdomain, inside)) = window else {
                continue;
            };
            let evidence = evidence_ids(&inside);
            let ratio = nxdomain as f64 / total as f64;
            let matched_facts = vec![
                format!("queries={total}"),
                format!("nxdomain_ratio={ratio:.2}"),
                format!("window_seconds={}", WINDOW_MILLIS / 1000),
                format!("client={client}"),
                format!("minimum_queries={MINIMUM_QUERIES}"),
                format!("minimum_nxdomain_ratio={MINIMUM_NXDOMAIN_RATIO}"),
            ];
            if context.is_warm_up(&client_sensor(&inside)) {
                outcomes.push(RuleOutcome::Suppressed {
                    rule_id: RULE_ID.to_owned(),
                    subject: client.clone(),
                    window_start_millis: start,
                    reason: super::SuppressionReason::SensorWarmUp,
                    evidence_ids: evidence.clone(),
                    matched_facts: matched_facts.clone(),
                });
                continue;
            }
            if context.is_approved_resolver(&client) {
                outcomes.push(RuleOutcome::Suppressed {
                    rule_id: RULE_ID.to_owned(),
                    subject: client,
                    window_start_millis: start,
                    reason: super::SuppressionReason::ApprovedResolver,
                    evidence_ids: evidence.clone(),
                    matched_facts: matched_facts.clone(),
                });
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
                "DNS failure burst",
                Severity::Medium,
                55,
                &client,
                start,
                &window_observed_at,
                evidence,
                matched_facts,
                vec!["T1071.004".to_owned()],
                Vec::new(),
                Completeness::Complete,
            );
            outcomes.push(RuleOutcome::Detection(detection));
        }
        outcomes
    }
}

fn client_sensor(records: &[&CanonicalRecord]) -> String {
    records
        .first()
        .map(|record| record.sensor_id().to_owned())
        .unwrap_or_default()
}
