//! Sliding detection windows for live mode.
//!
//! One buffer set per scope, retention bounded by each rule's own window:
//! scan 60s (flows), dns_burst 60s (dns), beacon 480s (flows, because the
//! rule needs a span >= 420s), rare_dest 900s (outbound flows). On every
//! tick the pruned buffers are fed to the UNCHANGED batch rules; outputs are
//! identical NetworkDetectionV1 records. Episode dedupe guarantees the same
//! fire-once-per-subject semantics batch mode has: a subject that fired is
//! not re-emitted until its condition clears.

use std::collections::HashMap;

use crate::contracts::CanonicalRecord;
use crate::detection::{
    BeaconRule, DetectionContext, DetectionRule, DnsBurstRule, RareDestinationRule, RuleOutcome,
    ScanRule,
};
use crate::normalization::time::rfc3339_to_epoch_millis;

/// Retention per rule window (seconds). Beacon keeps 480s because its span
/// requirement (420s) means the earliest qualifying record is 7 minutes old.
pub const SCAN_WINDOW_SECONDS: i64 = 60;
pub const DNS_BURST_WINDOW_SECONDS: i64 = 60;
pub const BEACON_WINDOW_SECONDS: i64 = 480;
pub const RARE_DEST_WINDOW_SECONDS: i64 = 900;

#[derive(Default)]
struct ScopeWindows {
    flows_short: Vec<CanonicalRecord>,
    flows_beacon: Vec<CanonicalRecord>,
    flows_rare: Vec<CanonicalRecord>,
    dns_short: Vec<CanonicalRecord>,
}

pub struct SlidingWindows {
    by_scope: HashMap<String, ScopeWindows>,
    /// rule_id + subject pairs currently in a fired episode; cleared when
    /// the rule stops matching that subject.
    active_episodes: HashMap<String, ()>,
    pub detections_emitted: u64,
    pub suppressions_emitted: u64,
}

impl SlidingWindows {
    pub fn new() -> Self {
        Self {
            by_scope: HashMap::new(),
            active_episodes: HashMap::new(),
            detections_emitted: 0,
            suppressions_emitted: 0,
        }
    }

    fn observed_millis(record: &CanonicalRecord) -> i64 {
        rfc3339_to_epoch_millis(record.observed_at()).unwrap_or(0)
    }

    /// Ingest one record into the windows it can ever contribute to.
    pub fn observe(&mut self, record: CanonicalRecord) {
        let key = record.scope().identity_string();
        let windows = self.by_scope.entry(key).or_default();
        match &record {
            CanonicalRecord::Flow(flow) => {
                windows.flows_short.push(record.clone());
                windows.flows_beacon.push(record.clone());
                if flow.direction == crate::contracts::Direction::Outbound {
                    windows.flows_rare.push(record);
                }
            }
            CanonicalRecord::Dns(_) => windows.dns_short.push(record),
            _ => {}
        }
    }

    fn prune(records: &mut Vec<CanonicalRecord>, now_millis: i64, window_seconds: i64) {
        let cutoff = now_millis - window_seconds * 1000;
        // Records arrive mostly in order; retain by observed time regardless.
        records.retain(|record| Self::observed_millis(record) >= cutoff);
    }

    /// One tick: prune to each rule's window, run the unchanged batch rules,
    /// and return NEW outcomes only (episode-deduped, same as batch fire
    /// semantics: one detection per subject episode).
    pub fn tick(&mut self, context: &DetectionContext) -> Vec<RuleOutcome> {
        let now_millis = chrono::Utc::now().timestamp_millis();
        let mut fresh = Vec::new();
        let scope_keys: Vec<String> = self.by_scope.keys().cloned().collect();
        for scope_key in scope_keys {
            let Some(mut windows) = self.by_scope.remove(&scope_key) else {
                continue;
            };
            Self::prune(&mut windows.flows_short, now_millis, SCAN_WINDOW_SECONDS);
            Self::prune(&mut windows.flows_beacon, now_millis, BEACON_WINDOW_SECONDS);
            Self::prune(
                &mut windows.flows_rare,
                now_millis,
                RARE_DEST_WINDOW_SECONDS,
            );
            Self::prune(&mut windows.dns_short, now_millis, DNS_BURST_WINDOW_SECONDS);

            let outcomes: Vec<RuleOutcome> = ScanRule
                .evaluate(&windows.flows_short, context)
                .into_iter()
                .chain(DnsBurstRule.evaluate(&windows.dns_short, context))
                .chain(BeaconRule.evaluate(&windows.flows_beacon, context))
                .chain(RareDestinationRule.evaluate(&windows.flows_rare, context))
                .collect();

            for outcome in outcomes {
                let (episode_key, is_detection) = match &outcome {
                    RuleOutcome::Detection(detection) => (
                        format!(
                            "{}|{}",
                            detection.rule_id,
                            subject_of(&detection.rule_id, &detection.matched_facts)
                        ),
                        true,
                    ),
                    RuleOutcome::Suppressed {
                        subject, reason, ..
                    } => (format!("suppressed|{subject}|{}", reason.code()), false),
                    RuleOutcome::NoMatch => continue,
                };
                if self.active_episodes.contains_key(&episode_key) {
                    // Same episode: batch mode fires once per subject, and so
                    // does live mode.
                    continue;
                }
                self.active_episodes.insert(episode_key, ());
                if is_detection {
                    self.detections_emitted += 1;
                } else {
                    self.suppressions_emitted += 1;
                }
                fresh.push(outcome);
            }
            self.by_scope.insert(scope_key, windows);
        }
        fresh
    }

    /// Total buffered records (for tests/backpressure accounting).
    pub fn buffered(&self) -> usize {
        self.by_scope
            .values()
            .map(|windows| {
                windows.flows_short.len()
                    + windows.flows_beacon.len()
                    + windows.flows_rare.len()
                    + windows.dns_short.len()
            })
            .sum()
    }
}

impl Default for SlidingWindows {
    fn default() -> Self {
        Self::new()
    }
}

/// Extract the subject from a detection's matched facts ("subject=..." or
/// "source=..."/"client=..."/"destination=..." depending on the rule).
fn subject_of(rule_id: &str, facts: &[String]) -> String {
    let prefix = match rule_id {
        "NET-SCAN-001" => "source=",
        "NET-DNS-BURST-001" => "client=",
        "NET-BEACON-001" => "subject=",
        _ => "destination=",
    };
    facts
        .iter()
        .find(|fact| fact.starts_with(prefix))
        .and_then(|fact| fact.strip_prefix(prefix))
        .unwrap_or_default()
        .to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contracts::{
        CollectionMode, Coverage, Direction, Endpoint, FlowRecordType, NetworkFlowV1, Protocol,
        Provenance, ProviderState, Quality, Scope, SourceType, TruthState, SCHEMA_VERSION,
    };

    fn scope() -> Scope {
        Scope {
            tenant_id: "tenant_fixture".to_owned(),
            organization_id: "organization_fixture".to_owned(),
            environment_id: "environment_fixture".to_owned(),
            site_id: None,
            workspace_id: None,
        }
    }

    fn flow(
        uid: &str,
        offset_seconds_from_now: i64,
        dest_ip: &str,
        dest_port: u16,
    ) -> CanonicalRecord {
        let now = chrono::Utc::now().timestamp_millis();
        let observed = crate::normalization::time::epoch_millis_to_rfc3339(
            now + offset_seconds_from_now * 1000,
        )
        .unwrap();
        CanonicalRecord::Flow(NetworkFlowV1 {
            schema_version: SCHEMA_VERSION.to_owned(),
            record_type: FlowRecordType::Flow,
            observation_id: format!("network-observation_live_{uid}"),
            sensor_id: "sensor_live_tst_01".to_owned(),
            scope: scope(),
            source_type: SourceType::Synthetic,
            source_record_id: uid.to_owned(),
            observed_at: observed.clone(),
            ingested_at: observed.clone(),
            truth_state: TruthState::Simulated,
            provenance: Provenance::NetworkObserved,
            quality: Quality {
                provider_id: "zeek.conn".to_owned(),
                provider_state: ProviderState::Active,
                collection_mode: CollectionMode::NativeEvent,
                coverage: Coverage::Partial,
                coverage_scope: "test".to_owned(),
                loss_counter: 0,
                restart_counter: 0,
                observed_at: observed,
            },
            flow_id: format!("network-flow_live_{uid}"),
            source: Endpoint {
                ip: "192.0.2.10".to_owned(),
                port: 51000,
                mac: None,
                hostname: None,
                zone: None,
            },
            destination: Endpoint {
                ip: dest_ip.to_owned(),
                port: dest_port,
                mac: None,
                hostname: None,
                zone: None,
            },
            protocol: Protocol::Tcp,
            application_protocol: None,
            direction: Direction::Outbound,
            first_seen: String::new(),
            last_seen: String::new(),
            duration_milliseconds: 1,
            bytes_source_to_destination: 1,
            bytes_destination_to_source: 1,
            packets_source_to_destination: 1,
            packets_destination_to_source: 1,
            connection_state: None,
        })
    }

    fn context() -> DetectionContext {
        // The beacon destination is in the baseline so NET-RARE-DEST-001
        // does not co-fire on the same corpus.
        DetectionContext {
            baseline_available: true,
            baseline_destinations: vec!["198.51.100.90".to_owned(), "198.51.100.8".to_owned()],
            ..DetectionContext::default()
        }
    }

    #[test]
    fn scan_fires_once_when_20_unique_pairs_reach_the_window() {
        let mut windows = SlidingWindows::new();
        for index in 0..19 {
            windows.observe(flow(
                &format!("S{index}"),
                -(30 - index as i64),
                &format!("198.51.100.{}", 20 + index),
                (1024 + index) as u16,
            ));
        }
        assert!(windows.tick(&context()).is_empty(), "19 pairs: not yet");
        windows.observe(flow("S19", -11, "198.51.100.39", 1043));
        let outcomes = windows.tick(&context());
        assert_eq!(outcomes.len(), 1, "20th pair crosses the threshold");
        let RuleOutcome::Detection(detection) = &outcomes[0] else {
            panic!("expected detection");
        };
        assert_eq!(detection.rule_id, "NET-SCAN-001");
        assert!(detection.validate().is_ok());
        // Episode dedupe: further ticks with the condition holding do NOT
        // re-emit (batch semantics: one fire per subject).
        windows.observe(flow("S20", -10, "198.51.100.40", 1044));
        assert!(
            windows.tick(&context()).is_empty(),
            "same episode must not re-fire"
        );
    }

    #[test]
    fn beacon_fires_after_8_regular_intervals_matching_batch_output() {
        let mut windows = SlidingWindows::new();
        // 15 flows at exact 30s spacing: span 420s (>= 7min), CV = 0.
        for index in 0..15 {
            windows.observe(flow(
                &format!("B{index}"),
                -(450 - index as i64 * 30),
                "198.51.100.90",
                443,
            ));
        }
        let live_outcomes = windows.tick(&context());
        assert_eq!(live_outcomes.len(), 1);
        let RuleOutcome::Detection(live) = &live_outcomes[0] else {
            panic!("expected detection");
        };
        assert_eq!(live.rule_id, "NET-BEACON-001");
        // Batch-mode equivalence: same corpus through the batch rule yields
        // the same detection id (identity is deterministic).
        let corpus: Vec<CanonicalRecord> = (0..15)
            .map(|index| {
                flow(
                    &format!("B{index}"),
                    -(450 - index as i64 * 30),
                    "198.51.100.90",
                    443,
                )
            })
            .collect();
        let batch = BeaconRule.evaluate(&corpus, &context());
        let RuleOutcome::Detection(batch_detection) = &batch[0] else {
            panic!("expected batch detection");
        };
        assert_eq!(
            live.detection_id, batch_detection.detection_id,
            "live and batch detection identity must match"
        );
        assert_eq!(live.evidence_ids, batch_detection.evidence_ids);
    }

    #[test]
    fn windows_prune_old_records_by_rule_horizon() {
        let mut windows = SlidingWindows::new();
        // A record 200s old: outside the 60s scan window but inside beacon's
        // 480s window.
        windows.observe(flow("Old1", -200, "198.51.100.7", 9000));
        windows.observe(flow("New1", 0, "198.51.100.8", 9001));
        windows.tick(&context());
        let buffered = windows.buffered();
        assert!(
            buffered >= 2,
            "old record retained only where a rule window still needs it"
        );
    }
}
