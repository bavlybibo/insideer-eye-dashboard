//! Detection pack tests: positive, negative, boundary, and allowlist/warm-up
//! suppression outcomes for all four rules. Synthetic fixtures use RFC 5737
//! documentation addresses and `.test` names only.

use insideer_network_sensor::contracts::{
    CanonicalRecord, CollectionMode, Coverage, DNSObservationV1, Direction, DnsRecordType,
    Endpoint, FlowRecordType, NetworkFlowV1, Protocol, Provenance, ProviderState, Quality, Scope,
    SourceType, TruthState, SCHEMA_VERSION,
};
use insideer_network_sensor::detection::{
    evaluate_all, BeaconRule, DetectionContext, DetectionRule, DnsBurstRule, RareDestinationRule,
    RuleOutcome, ScanRule, SuppressionReason,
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

fn quality(provider: &str, observed_at: &str) -> Quality {
    Quality {
        provider_id: provider.to_owned(),
        provider_state: ProviderState::Active,
        collection_mode: CollectionMode::Simulated,
        coverage: Coverage::Partial,
        coverage_scope: "test".to_owned(),
        loss_counter: 0,
        restart_counter: 0,
        observed_at: observed_at.to_owned(),
    }
}

fn flow(
    observed_at: &str,
    source_ip: &str,
    source_port: u16,
    dest_ip: &str,
    dest_port: u16,
    direction: Direction,
    uid: &str,
) -> CanonicalRecord {
    CanonicalRecord::Flow(NetworkFlowV1 {
        schema_version: SCHEMA_VERSION.to_owned(),
        record_type: FlowRecordType::Flow,
        observation_id: format!("network-observation_test_{uid}"),
        sensor_id: "sensor_test_01".to_owned(),
        scope: scope(),
        source_type: SourceType::Synthetic,
        source_record_id: uid.to_owned(),
        observed_at: observed_at.to_owned(),
        ingested_at: observed_at.to_owned(),
        truth_state: TruthState::Simulated,
        provenance: Provenance::NetworkObserved,
        quality: quality("zeek.conn", observed_at),
        flow_id: format!("network-flow_test_{uid}"),
        source: Endpoint {
            ip: source_ip.to_owned(),
            port: source_port,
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
        direction,
        first_seen: observed_at.to_owned(),
        last_seen: observed_at.to_owned(),
        duration_milliseconds: 0,
        bytes_source_to_destination: 0,
        bytes_destination_to_source: 0,
        packets_source_to_destination: 0,
        packets_destination_to_source: 0,
        connection_state: None,
    })
}

fn dns_query(observed_at: &str, client_ip: &str, rcode: &str, uid: &str) -> CanonicalRecord {
    CanonicalRecord::Dns(DNSObservationV1 {
        schema_version: SCHEMA_VERSION.to_owned(),
        record_type: DnsRecordType::Dns,
        observation_id: format!("network-observation_dns_{uid}"),
        sensor_id: "sensor_test_01".to_owned(),
        scope: scope(),
        source_type: SourceType::Synthetic,
        source_record_id: uid.to_owned(),
        observed_at: observed_at.to_owned(),
        ingested_at: observed_at.to_owned(),
        truth_state: TruthState::Simulated,
        provenance: Provenance::NetworkObserved,
        quality: quality("zeek.dns", observed_at),
        query_id: format!("dns-query-{uid}"),
        client: Endpoint {
            ip: client_ip.to_owned(),
            port: 53000,
            mac: None,
            hostname: None,
            zone: None,
        },
        resolver: Endpoint {
            ip: "192.0.2.53".to_owned(),
            port: 53,
            mac: None,
            hostname: None,
            zone: None,
        },
        query_name: format!("host{uid}.example.test"),
        query_type: "A".to_owned(),
        response_code: rcode.to_owned(),
        answers: Vec::new(),
        authoritative: false,
        latency_milliseconds: None,
    })
}

fn plain_context() -> DetectionContext {
    DetectionContext {
        baseline_available: true,
        ..DetectionContext::default()
    }
}

// ---------- NET-RARE-DEST-001 ----------

#[test]
fn rare_destination_fires_on_unknown_destination_with_three_connections() {
    let records: Vec<CanonicalRecord> = (0..3)
        .map(|index| {
            flow(
                &format!("2026-05-01T10:00:{index:02}.000Z"),
                "192.0.2.10",
                50000 + index as u16,
                "198.51.100.77",
                8443,
                Direction::Outbound,
                &format!("rare{index}"),
            )
        })
        .collect();
    let outcomes = RareDestinationRule.evaluate(&records, &plain_context());
    assert_eq!(outcomes.len(), 1);
    let RuleOutcome::Detection(detection) = &outcomes[0] else {
        panic!("expected detection");
    };
    assert_eq!(detection.rule_id, "NET-RARE-DEST-001");
    assert_eq!(
        detection.mitre_techniques.as_deref(),
        Some(&["T1041".to_owned()][..])
    );
    assert_eq!(detection.evidence_ids.len(), 3);
    assert!(detection.validate().is_ok());
    // Every evidence id is a real contributing observation id.
    for evidence in &detection.evidence_ids {
        assert!(records
            .iter()
            .any(|record| record.observation_id() == *evidence));
    }
}

#[test]
fn rare_destination_does_not_fire_for_baseline_destination() {
    let records: Vec<CanonicalRecord> = (0..3)
        .map(|index| {
            flow(
                &format!("2026-05-01T10:00:{index:02}.000Z"),
                "192.0.2.10",
                50000 + index as u16,
                "198.51.100.20",
                443,
                Direction::Outbound,
                &format!("base{index}"),
            )
        })
        .collect();
    let context = DetectionContext {
        baseline_destinations: vec!["198.51.100.20".to_owned()],
        ..plain_context()
    };
    let outcomes = RareDestinationRule.evaluate(&records, &context);
    assert!(
        outcomes.is_empty(),
        "baseline destination must not fire: {outcomes:?}"
    );
}

#[test]
fn rare_destination_boundary_two_connections_does_not_fire() {
    let records: Vec<CanonicalRecord> = (0..2)
        .map(|index| {
            flow(
                &format!("2026-05-01T10:00:{index:02}.000Z"),
                "192.0.2.10",
                50000 + index as u16,
                "198.51.100.77",
                8443,
                Direction::Outbound,
                &format!("two{index}"),
            )
        })
        .collect();
    let outcomes = RareDestinationRule.evaluate(&records, &plain_context());
    assert!(outcomes.is_empty());
}

#[test]
fn rare_destination_window_boundary_outside_15_minutes_does_not_fire() {
    // 3 connections, but spread over more than the 15-minute window.
    let records = vec![
        flow(
            "2026-05-01T10:00:00.000Z",
            "192.0.2.10",
            50000,
            "198.51.100.77",
            8443,
            Direction::Outbound,
            "w0",
        ),
        flow(
            "2026-05-01T10:15:01.000Z",
            "192.0.2.10",
            50001,
            "198.51.100.77",
            8443,
            Direction::Outbound,
            "w1",
        ),
        flow(
            "2026-05-01T10:30:02.000Z",
            "192.0.2.10",
            50002,
            "198.51.100.77",
            8443,
            Direction::Outbound,
            "w2",
        ),
    ];
    let outcomes = RareDestinationRule.evaluate(&records, &plain_context());
    assert!(outcomes.is_empty());
}

#[test]
fn rare_destination_approved_destination_is_explicit_suppression() {
    let records: Vec<CanonicalRecord> = (0..3)
        .map(|index| {
            flow(
                &format!("2026-05-01T10:00:{index:02}.000Z"),
                "192.0.2.10",
                50000 + index as u16,
                "198.51.100.77",
                8443,
                Direction::Outbound,
                &format!("appr{index}"),
            )
        })
        .collect();
    let context = DetectionContext {
        approved_destinations: vec!["198.51.100.77".to_owned()],
        ..plain_context()
    };
    let outcomes = RareDestinationRule.evaluate(&records, &context);
    match &outcomes[0] {
        RuleOutcome::Suppressed {
            reason,
            evidence_ids,
            ..
        } => {
            assert_eq!(*reason, SuppressionReason::ApprovedDestination);
            assert_eq!(evidence_ids.len(), 3, "suppression keeps its evidence");
        }
        other => panic!("expected suppression, got {other:?}"),
    }
}

#[test]
fn rare_destination_warm_up_sensor_is_explicit_suppression() {
    let records: Vec<CanonicalRecord> = (0..3)
        .map(|index| {
            flow(
                &format!("2026-05-01T10:00:{index:02}.000Z"),
                "192.0.2.10",
                50000 + index as u16,
                "198.51.100.77",
                8443,
                Direction::Outbound,
                &format!("warm{index}"),
            )
        })
        .collect();
    let context = DetectionContext {
        warm_up_sensors: vec!["sensor_test_01".to_owned()],
        ..plain_context()
    };
    let outcomes = RareDestinationRule.evaluate(&records, &context);
    match &outcomes[0] {
        RuleOutcome::Suppressed { reason, .. } => {
            assert_eq!(*reason, SuppressionReason::SensorWarmUp)
        }
        other => panic!("expected warm-up suppression, got {other:?}"),
    }
}

#[test]
fn rare_destination_missing_baseline_records_partial_completeness() {
    let records: Vec<CanonicalRecord> = (0..3)
        .map(|index| {
            flow(
                &format!("2026-05-01T10:00:{index:02}.000Z"),
                "192.0.2.10",
                50000 + index as u16,
                "198.51.100.77",
                8443,
                Direction::Outbound,
                &format!("miss{index}"),
            )
        })
        .collect();
    let context = DetectionContext {
        baseline_available: false,
        ..DetectionContext::default()
    };
    let outcomes = RareDestinationRule.evaluate(&records, &context);
    let RuleOutcome::Detection(detection) = &outcomes[0] else {
        panic!("expected detection");
    };
    assert_eq!(
        detection.completeness,
        insideer_network_sensor::contracts::Completeness::Partial
    );
    assert_eq!(
        detection.missing_evidence,
        vec!["baseline.destinationSeen".to_owned()]
    );
}

// ---------- NET-SCAN-001 ----------

#[test]
fn scan_fires_at_20_unique_pairs() {
    let records: Vec<CanonicalRecord> = (0..20)
        .map(|index| {
            flow(
                &format!("2026-05-01T11:00:{:02}.000Z", index % 60),
                "192.0.2.66",
                40000 + index as u16,
                &format!("198.51.100.{}", 20 + index),
                (1024 + index) as u16,
                Direction::Outbound,
                &format!("scan{index}"),
            )
        })
        .collect();
    let outcomes = ScanRule.evaluate(&records, &plain_context());
    assert_eq!(outcomes.len(), 1);
    let RuleOutcome::Detection(detection) = &outcomes[0] else {
        panic!("expected detection");
    };
    assert_eq!(detection.rule_id, "NET-SCAN-001");
    assert_eq!(
        detection.mitre_techniques.as_deref(),
        Some(&["T1046".to_owned()][..])
    );
    assert_eq!(detection.evidence_ids.len(), 20);
    assert!(detection
        .matched_facts
        .iter()
        .any(|fact| fact.contains("unique_destination_pairs=20")));
    assert!(detection.validate().is_ok());
}

#[test]
fn scan_boundary_19_pairs_does_not_fire() {
    let records: Vec<CanonicalRecord> = (0..19)
        .map(|index| {
            flow(
                &format!("2026-05-01T11:00:{:02}.000Z", index % 60),
                "192.0.2.66",
                40000 + index as u16,
                &format!("198.51.100.{}", 20 + index),
                (1024 + index) as u16,
                Direction::Outbound,
                &format!("s19_{index}"),
            )
        })
        .collect();
    assert!(ScanRule.evaluate(&records, &plain_context()).is_empty());
}

#[test]
fn scan_repeat_pairs_within_window_do_not_count_twice() {
    // 30 connections but only 10 unique destination pairs: no fire.
    let records: Vec<CanonicalRecord> = (0..30)
        .map(|index| {
            flow(
                &format!("2026-05-01T11:00:{:02}.000Z", index),
                "192.0.2.66",
                40000,
                "198.51.100.5",
                (2000 + (index % 10)) as u16,
                Direction::Outbound,
                &format!("dup{index}"),
            )
        })
        .collect();
    assert!(ScanRule.evaluate(&records, &plain_context()).is_empty());
}

#[test]
fn scan_approved_scanner_is_explicit_suppression() {
    let records: Vec<CanonicalRecord> = (0..20)
        .map(|index| {
            flow(
                &format!("2026-05-01T11:00:{:02}.000Z", index % 60),
                "192.0.2.200",
                40000 + index as u16,
                &format!("198.51.100.{}", 20 + index),
                (1024 + index) as u16,
                Direction::Outbound,
                &format!("apprscan{index}"),
            )
        })
        .collect();
    let context = DetectionContext {
        approved_scanners: vec!["192.0.2.200".to_owned()],
        ..plain_context()
    };
    let outcomes = ScanRule.evaluate(&records, &context);
    match &outcomes[0] {
        RuleOutcome::Suppressed { reason, .. } => {
            assert_eq!(*reason, SuppressionReason::ApprovedScanner)
        }
        other => panic!("expected suppression, got {other:?}"),
    }
}

// ---------- NET-DNS-BURST-001 ----------

#[test]
fn dns_burst_fires_at_50_queries_with_70_percent_nxdomain() {
    let records: Vec<CanonicalRecord> = (0..50)
        .map(|index| {
            let rcode = if index < 35 { "NXDOMAIN" } else { "NOERROR" };
            dns_query(
                &format!("2026-05-01T12:00:{:02}.000Z", index % 60),
                "192.0.2.10",
                rcode,
                &format!("dns{index}"),
            )
        })
        .collect();
    let outcomes = DnsBurstRule.evaluate(&records, &plain_context());
    assert_eq!(outcomes.len(), 1);
    let RuleOutcome::Detection(detection) = &outcomes[0] else {
        panic!("expected detection");
    };
    assert_eq!(detection.rule_id, "NET-DNS-BURST-001");
    assert_eq!(
        detection.mitre_techniques.as_deref(),
        Some(&["T1071.004".to_owned()][..])
    );
    assert_eq!(detection.evidence_ids.len(), 50);
    assert!(detection
        .matched_facts
        .iter()
        .any(|fact| fact.contains("nxdomain_ratio=0.70")));
    assert!(detection.validate().is_ok());
}

#[test]
fn dns_burst_low_ratio_does_not_fire() {
    // 50 queries but only 30% NXDOMAIN.
    let records: Vec<CanonicalRecord> = (0..50)
        .map(|index| {
            let rcode = if index < 15 { "NXDOMAIN" } else { "NOERROR" };
            dns_query(
                &format!("2026-05-01T12:00:{:02}.000Z", index % 60),
                "192.0.2.10",
                rcode,
                &format!("low{index}"),
            )
        })
        .collect();
    assert!(DnsBurstRule.evaluate(&records, &plain_context()).is_empty());
}

#[test]
fn dns_burst_boundary_49_queries_does_not_fire() {
    let records: Vec<CanonicalRecord> = (0..49)
        .map(|index| {
            dns_query(
                &format!("2026-05-01T12:00:{:02}.000Z", index % 60),
                "192.0.2.10",
                "NXDOMAIN",
                &format!("b49_{index}"),
            )
        })
        .collect();
    assert!(DnsBurstRule.evaluate(&records, &plain_context()).is_empty());
}

#[test]
fn dns_burst_queries_outside_60s_window_do_not_fire() {
    let records: Vec<CanonicalRecord> = (0..50)
        .map(|index| {
            dns_query(
                &format!("2026-05-01T12:{:02}:00.000Z", index),
                "192.0.2.10",
                "NXDOMAIN",
                &format!("slow{index}"),
            )
        })
        .collect();
    assert!(DnsBurstRule.evaluate(&records, &plain_context()).is_empty());
}

#[test]
fn dns_burst_approved_resolver_is_explicit_suppression() {
    let records: Vec<CanonicalRecord> = (0..50)
        .map(|index| {
            dns_query(
                &format!("2026-05-01T12:00:{:02}.000Z", index % 60),
                "192.0.2.53",
                "NXDOMAIN",
                &format!("res{index}"),
            )
        })
        .collect();
    let context = DetectionContext {
        approved_resolvers: vec!["192.0.2.53".to_owned()],
        ..plain_context()
    };
    let outcomes = DnsBurstRule.evaluate(&records, &context);
    match &outcomes[0] {
        RuleOutcome::Suppressed { reason, .. } => {
            assert_eq!(*reason, SuppressionReason::ApprovedResolver)
        }
        other => panic!("expected suppression, got {other:?}"),
    }
}

// ---------- NET-BEACON-001 ----------

#[test]
fn beacon_fires_for_regular_30s_intervals() {
    // 10 connections at exactly 30s intervals: span 270s? Need >= 420s span.
    // Use 15 connections at 30s: span 420s, 8+ connections.
    let records: Vec<CanonicalRecord> = (0..15)
        .map(|index| {
            let seconds = index * 30;
            flow(
                &beacon_time(seconds),
                "192.0.2.10",
                51000,
                "198.51.100.90",
                443,
                Direction::Outbound,
                &format!("bea{index}"),
            )
        })
        .collect();
    let outcomes = BeaconRule.evaluate(&records, &plain_context());
    assert_eq!(outcomes.len(), 1, "outcomes: {outcomes:?}");
    let RuleOutcome::Detection(detection) = &outcomes[0] else {
        panic!("expected detection");
    };
    assert_eq!(detection.rule_id, "NET-BEACON-001");
    assert_eq!(
        detection.mitre_techniques.as_deref(),
        Some(&["T1071".to_owned()][..])
    );
    assert_eq!(detection.evidence_ids.len(), 15);
    assert!(detection.validate().is_ok());
}

fn beacon_time(total_seconds: usize) -> String {
    let hours = 13 + total_seconds / 3600;
    let remainder = total_seconds % 3600;
    format!(
        "2026-05-01T{hours:02}:{:02}:{:02}.000Z",
        remainder / 60,
        remainder % 60
    )
}
#[test]
fn beacon_irregular_intervals_do_not_fire() {
    // 15 connections over >= 420s span with irregular (bursty) intervals.
    let offsets = [
        0usize, 60, 70, 180, 190, 300, 310, 421, 425, 500, 610, 620, 700, 810, 830,
    ];
    let records: Vec<CanonicalRecord> = offsets
        .iter()
        .enumerate()
        .map(|(index, seconds)| {
            flow(
                &beacon_time(*seconds),
                "192.0.2.10",
                51001,
                "198.51.100.91",
                443,
                Direction::Outbound,
                &format!("irr{index}"),
            )
        })
        .collect();
    let outcomes = BeaconRule.evaluate(&records, &plain_context());
    assert!(
        outcomes.is_empty(),
        "irregular intervals must not fire: {outcomes:?}"
    );
}

#[test]
fn beacon_span_below_7_minutes_does_not_fire() {
    let records: Vec<CanonicalRecord> = (0..10)
        .map(|index| {
            let seconds = index * 30; // span 270s < 420s
            flow(
                &beacon_time(seconds),
                "192.0.2.10",
                51002,
                "198.51.100.92",
                443,
                Direction::Outbound,
                &format!("short{index}"),
            )
        })
        .collect();
    assert!(BeaconRule.evaluate(&records, &plain_context()).is_empty());
}

#[test]
fn beacon_approved_monitoring_is_explicit_suppression() {
    let records: Vec<CanonicalRecord> = (0..15)
        .map(|index| {
            let seconds = index * 30;
            flow(
                &beacon_time(seconds),
                "192.0.2.10",
                51003,
                "198.51.100.93",
                161,
                Direction::Outbound,
                &format!("mon{index}"),
            )
        })
        .collect();
    let context = DetectionContext {
        approved_monitoring: vec!["198.51.100.93:161".to_owned()],
        ..plain_context()
    };
    let outcomes = BeaconRule.evaluate(&records, &context);
    match &outcomes[0] {
        RuleOutcome::Suppressed { reason, .. } => {
            assert_eq!(*reason, SuppressionReason::ApprovedMonitoring)
        }
        other => panic!("expected suppression, got {other:?}"),
    }
}

// ---------- evaluate_all ----------

#[test]
fn evaluate_all_is_deterministic_across_calls() {
    let mut records: Vec<CanonicalRecord> = Vec::new();
    for index in 0..3 {
        records.push(flow(
            &format!("2026-05-01T14:00:{index:02}.000Z"),
            "192.0.2.10",
            52000 + index as u16,
            "198.51.100.77",
            8443,
            Direction::Outbound,
            &format!("det{index}"),
        ));
    }
    let first = evaluate_all(&records, &plain_context());
    let second = evaluate_all(&records, &plain_context());
    let first_json: Vec<String> = first
        .iter()
        .map(|outcome| match outcome {
            RuleOutcome::Detection(detection) => serde_json::to_string(detection).unwrap(),
            RuleOutcome::Suppressed {
                subject, reason, ..
            } => format!("{subject}:{}", reason.code()),
            RuleOutcome::NoMatch => "no_match".to_owned(),
        })
        .collect();
    let second_json: Vec<String> = second
        .iter()
        .map(|outcome| match outcome {
            RuleOutcome::Detection(detection) => serde_json::to_string(detection).unwrap(),
            RuleOutcome::Suppressed {
                subject, reason, ..
            } => format!("{subject}:{}", reason.code()),
            RuleOutcome::NoMatch => "no_match".to_owned(),
        })
        .collect();
    assert_eq!(first_json, second_json);
    assert!(first_json
        .iter()
        .any(|line| line.contains("NET-RARE-DEST-001")));
}

#[test]
fn duplicate_replay_does_not_double_count_detections() {
    let records: Vec<CanonicalRecord> = (0..3)
        .map(|index| {
            flow(
                &format!("2026-05-01T15:00:{index:02}.000Z"),
                "192.0.2.10",
                53000 + index as u16,
                "198.51.100.77",
                8443,
                Direction::Outbound,
                &format!("dupdet{index}"),
            )
        })
        .collect();
    // Replay the same corpus twice: detection identity is deterministic, so
    // the same detection id results and dedupe on the backend collapses it.
    let first = evaluate_all(&records, &plain_context());
    let second = evaluate_all(&records, &plain_context());
    let ids = |outcomes: &[RuleOutcome]| -> Vec<String> {
        outcomes
            .iter()
            .filter_map(|outcome| match outcome {
                RuleOutcome::Detection(detection) => Some(detection.detection_id.clone()),
                _ => None,
            })
            .collect()
    };
    assert_eq!(ids(&first), ids(&second));
    assert_eq!(ids(&first).len(), 1);
}
