//! Optional endpoint enrichment (handoff §13, §20).
//!
//! A network record is valid without any correlation. When endpoint claims
//! exist, correlation is emitted as its own record with an explicit method,
//! window, confidence, evidence ids, and state. The relationship remains
//! correlated even when an endpoint has separately asserted its own fact.

use crate::contracts::{
    CorrelationMethod, CorrelationRecordType, CorrelationState, NetworkEndpointCorrelationV1,
    Provenance, Quality, Scope, SourceType, TruthState, SCHEMA_VERSION,
};
use crate::normalization::identity;

/// An endpoint-side claim supplied by an endpoint provider (optional).
#[derive(Debug, Clone)]
pub struct EndpointClaim {
    pub scope: Scope,
    pub endpoint_id: String,
    pub device_id: Option<String>,
    pub user_id: Option<String>,
    pub process_instance_key: Option<String>,
    pub ip: String,
    pub observed_from_millis: i64,
    pub observed_to_millis: i64,
    /// True when the provider asserts the identity mapping itself (e.g. the
    /// flow was captured on-device), not merely co-located in time.
    pub provider_asserted: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CorrelationResult {
    Correlated,
    Ambiguous,
    NoMatch,
}

/// Evaluate one network observation against endpoint claims. Never mutates
/// the network record; emits at most one correlation record.
#[allow(clippy::too_many_arguments)]
pub fn correlate(
    scope: &Scope,
    sensor_id: &str,
    network_observation_id: &str,
    network_ip: &str,
    network_observed_millis: i64,
    claims: &[EndpointClaim],
    source_type: SourceType,
) -> Result<Option<NetworkEndpointCorrelationV1>, crate::contracts::ContractViolation> {
    scope.validate()?;
    crate::contracts::bounded_vec(claims, 1000, "correlation.claims")?;
    let overlapping: Vec<&EndpointClaim> = claims
        .iter()
        .filter(|claim| {
            claim.scope.tenant_id == scope.tenant_id
                && claim.scope.organization_id == scope.organization_id
                && claim.scope.environment_id == scope.environment_id
        })
        .filter(|claim| claim.ip == network_ip)
        .filter(|claim| {
            claim
                .observed_to_millis
                .checked_sub(claim.observed_from_millis)
                .is_some_and(|duration| (0..=86_400_000).contains(&duration))
        })
        .filter(|claim| {
            network_observed_millis >= claim.observed_from_millis
                && network_observed_millis <= claim.observed_to_millis
        })
        .collect();
    match overlapping.len() {
        0 => Ok(None),
        1 => {
            let claim = overlapping[0];
            // Matching inputs contain IP/time, not a five-tuple. A source's
            // provider_asserted flag cannot upgrade the relationship.
            let (method, state, confidence) = (
                CorrelationMethod::IpAndTime,
                CorrelationState::Correlated,
                55u8,
            );
            let correlation_id =
                identity::correlation_id(scope, network_observation_id, &claim.endpoint_id);
            let window_start =
                crate::normalization::time::epoch_millis_to_rfc3339(claim.observed_from_millis)
                    .map_err(|_| {
                        crate::contracts::ContractViolation::new(
                            "correlation.windowStart",
                            crate::contracts::ViolationReason::NotRfc3339,
                        )
                    })?;
            let window_end =
                crate::normalization::time::epoch_millis_to_rfc3339(claim.observed_to_millis)
                    .map_err(|_| {
                        crate::contracts::ContractViolation::new(
                            "correlation.windowEnd",
                            crate::contracts::ViolationReason::NotRfc3339,
                        )
                    })?;
            let observed_at =
                crate::normalization::time::epoch_millis_to_rfc3339(network_observed_millis)
                    .map_err(|_| {
                        crate::contracts::ContractViolation::new(
                            "correlation.observedAt",
                            crate::contracts::ViolationReason::NotRfc3339,
                        )
                    })?;
            let record = NetworkEndpointCorrelationV1 {
                schema_version: SCHEMA_VERSION.to_owned(),
                record_type: CorrelationRecordType::Correlation,
                observation_id: correlation_id.clone(),
                sensor_id: sensor_id.to_owned(),
                scope: scope.clone(),
                source_type,
                source_record_id: correlation_id.clone(),
                observed_at: observed_at.clone(),
                ingested_at: observed_at.clone(),
                truth_state: if matches!(
                    source_type,
                    SourceType::Synthetic | SourceType::PcapReplay
                ) {
                    TruthState::Simulated
                } else {
                    TruthState::ProviderObserved
                },
                provenance: Provenance::Correlated,
                quality: Quality {
                    provider_id: "insideer.network.correlation".to_owned(),
                    provider_state: crate::contracts::ProviderState::Active,
                    collection_mode: if matches!(
                        source_type,
                        SourceType::Synthetic | SourceType::PcapReplay
                    ) {
                        crate::contracts::CollectionMode::Simulated
                    } else {
                        crate::contracts::CollectionMode::NativeEvent
                    },
                    coverage: crate::contracts::Coverage::Partial,
                    coverage_scope: "endpoint_claims_window".to_owned(),
                    loss_counter: 0,
                    restart_counter: 0,
                    observed_at,
                },
                correlation_id,
                network_observation_id: network_observation_id.to_owned(),
                endpoint_id: Some(claim.endpoint_id.clone()),
                device_id: claim.device_id.clone(),
                user_id: claim.user_id.clone(),
                process_instance_key: claim.process_instance_key.clone(),
                state,
                method,
                confidence,
                evidence_ids: vec![network_observation_id.to_owned()],
                window_start,
                window_end,
            };
            record.validate()?;
            Ok(Some(record))
        }
        _ => {
            // Multiple overlapping claims for one IP: ambiguous, stay separate,
            // never merge (handoff §21 ambiguous asset identity).
            Ok(None)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contracts::{CollectionMode, Coverage, ProviderState};

    fn scope() -> Scope {
        Scope {
            tenant_id: "tenant_fixture".to_owned(),
            organization_id: "organization_fixture".to_owned(),
            environment_id: "environment_fixture".to_owned(),
            site_id: None,
            workspace_id: None,
        }
    }

    fn claim(ip: &str, from: i64, to: i64, provider_asserted: bool) -> EndpointClaim {
        EndpointClaim {
            scope: scope(),
            endpoint_id: format!("endpoint_{ip}"),
            device_id: Some(format!("device_{ip}")),
            user_id: None,
            process_instance_key: None,
            ip: ip.to_owned(),
            observed_from_millis: from,
            observed_to_millis: to,
            provider_asserted,
        }
    }

    const T0: i64 = 1_768_472_430_000;

    #[test]
    fn foreign_scope_and_unbounded_claims_cannot_correlate() {
        let mut candidate = claim("192.0.2.10", T0 - 1000, T0 + 1000, true);
        candidate.scope.tenant_id = "foreign_tenant".into();
        assert!(correlate(
            &scope(),
            "sensor_corr_01",
            "network-observation_test_1",
            "192.0.2.10",
            T0,
            &[candidate],
            SourceType::Zeek
        )
        .unwrap()
        .is_none());
        let wide = claim("192.0.2.10", T0 - 86_400_000, T0 + 1000, false);
        assert!(correlate(
            &scope(),
            "sensor_corr_01",
            "network-observation_test_1",
            "192.0.2.10",
            T0,
            &[wide],
            SourceType::Zeek
        )
        .unwrap()
        .is_none());
    }

    #[test]
    fn provider_asserted_claim_does_not_promote_the_relationship() {
        let result = correlate(
            &scope(),
            "sensor_corr_01",
            "network-observation_test_1",
            "192.0.2.10",
            T0,
            &[claim("192.0.2.10", T0 - 1_000, T0 + 1_000, true)],
            SourceType::Zeek,
        )
        .unwrap()
        .expect("single overlapping claim correlates");
        assert_eq!(result.state, CorrelationState::Correlated);
        assert_eq!(result.method, CorrelationMethod::IpAndTime);
        assert_eq!(result.confidence, 55);
        assert!(result.validate().is_ok());
    }

    #[test]
    fn temporal_only_claim_is_correlated_never_verified() {
        let result = correlate(
            &scope(),
            "sensor_corr_01",
            "network-observation_test_1",
            "192.0.2.10",
            T0,
            &[claim("192.0.2.10", T0 - 1_000, T0 + 1_000, false)],
            SourceType::Zeek,
        )
        .unwrap()
        .unwrap();
        assert_eq!(result.state, CorrelationState::Correlated);
        assert_eq!(result.method, CorrelationMethod::IpAndTime);
        assert_eq!(result.confidence, 55);
    }

    #[test]
    fn no_overlap_yields_no_record() {
        let result = correlate(
            &scope(),
            "sensor_corr_01",
            "network-observation_test_1",
            "192.0.2.10",
            T0,
            &[claim("192.0.2.10", T0 + 1_000_000, T0 + 2_000_000, false)],
            SourceType::Zeek,
        )
        .unwrap();
        assert!(result.is_none());
    }

    #[test]
    fn ambiguous_overlap_yields_no_record_not_a_guess() {
        let claims = vec![
            claim("192.0.2.10", T0 - 1_000, T0 + 1_000, false),
            EndpointClaim {
                scope: scope(),
                endpoint_id: "endpoint_other".to_owned(),
                device_id: None,
                user_id: None,
                process_instance_key: None,
                ip: "192.0.2.10".to_owned(),
                observed_from_millis: T0 - 500,
                observed_to_millis: T0 + 500,
                provider_asserted: false,
            },
        ];
        let result = correlate(
            &scope(),
            "sensor_corr_01",
            "network-observation_test_1",
            "192.0.2.10",
            T0,
            &claims,
            SourceType::Zeek,
        )
        .unwrap();
        assert!(
            result.is_none(),
            "multiple overlapping claims stay ambiguous"
        );
    }

    #[test]
    fn correlation_record_carries_window_and_evidence() {
        let result = correlate(
            &scope(),
            "sensor_corr_01",
            "network-observation_abc",
            "192.0.2.10",
            T0,
            &[claim("192.0.2.10", T0 - 1_000, T0 + 1_000, false)],
            SourceType::Zeek,
        )
        .unwrap()
        .unwrap();
        assert_eq!(
            result.evidence_ids,
            vec!["network-observation_abc".to_owned()]
        );
        assert_eq!(
            result.window_start,
            crate::normalization::time::epoch_millis_to_rfc3339(T0 - 1_000).unwrap()
        );
        assert_eq!(
            result.window_end,
            crate::normalization::time::epoch_millis_to_rfc3339(T0 + 1_000).unwrap()
        );
        assert_eq!(result.provenance, Provenance::Correlated);
        assert_eq!(result.quality.provider_state, ProviderState::Active);
        assert_eq!(result.quality.collection_mode, CollectionMode::NativeEvent);
        assert_eq!(result.quality.coverage, Coverage::Partial);
    }
}
