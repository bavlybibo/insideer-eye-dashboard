//! Truthful sensor health (handoff §20, bonus C).
//!
//! The sensor health state is a closed set of ten:
//! starting, active, degraded, error, disabled, not_configured,
//! authentication_failed, permission_missing, rate_limited, offline.
//!
//! Health degrades on EVIDENCE, never on a timer: `active` requires both a
//! source record AND a successful ingest inside the freshness window. A
//! heartbeat alone can never claim active. The runtime state maps onto the
//! canonical contract's six `providerState` values as documented; the
//! heartbeat API carries the precise ten-state value.

use crate::contracts::{
    CollectionMode, Coverage, HealthRecordType, NetworkSensorHealthV1, Provenance, ProviderState,
    Quality, Scope, SourceType, TruthState, SCHEMA_VERSION,
};
use crate::normalization::identity;
use crate::normalization::time::{now_rfc3339, rfc3339_to_epoch_millis};

/// Closed ten-state set (handoff §20).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SensorHealthState {
    Starting,
    Active,
    Degraded,
    Error,
    Disabled,
    NotConfigured,
    AuthenticationFailed,
    PermissionMissing,
    RateLimited,
    Offline,
}

impl SensorHealthState {
    pub fn as_str(&self) -> &'static str {
        match self {
            SensorHealthState::Starting => "starting",
            SensorHealthState::Active => "active",
            SensorHealthState::Degraded => "degraded",
            SensorHealthState::Error => "error",
            SensorHealthState::Disabled => "disabled",
            SensorHealthState::NotConfigured => "not_configured",
            SensorHealthState::AuthenticationFailed => "authentication_failed",
            SensorHealthState::PermissionMissing => "permission_missing",
            SensorHealthState::RateLimited => "rate_limited",
            SensorHealthState::Offline => "offline",
        }
    }

    /// Documented mapping into the canonical contract's six provider states.
    /// The precise ten-state value always travels on the heartbeat API.
    pub fn provider_state(&self) -> ProviderState {
        match self {
            SensorHealthState::Starting => ProviderState::Starting,
            SensorHealthState::Active => ProviderState::Active,
            SensorHealthState::Degraded
            | SensorHealthState::RateLimited
            | SensorHealthState::PermissionMissing => ProviderState::Degraded,
            SensorHealthState::Error | SensorHealthState::AuthenticationFailed => {
                ProviderState::Error
            }
            SensorHealthState::Disabled | SensorHealthState::NotConfigured => {
                ProviderState::Disabled
            }
            SensorHealthState::Offline => ProviderState::Offline,
        }
    }

    /// All ten states, in declaration order (for closed-set tests).
    pub const ALL: [SensorHealthState; 10] = [
        SensorHealthState::Starting,
        SensorHealthState::Active,
        SensorHealthState::Degraded,
        SensorHealthState::Error,
        SensorHealthState::Disabled,
        SensorHealthState::NotConfigured,
        SensorHealthState::AuthenticationFailed,
        SensorHealthState::PermissionMissing,
        SensorHealthState::RateLimited,
        SensorHealthState::Offline,
    ];
}

#[derive(Debug, Clone)]
pub struct HealthInputs {
    pub configured: bool,
    pub enabled: bool,
    pub last_source_record_at: Option<String>,
    pub last_successful_ingest_at: Option<String>,
    pub freshness_window_seconds: i64,
    pub queue_utilization_percent: u8,
    pub parse_failures: u64,
    pub parse_failure_threshold: u64,
    pub dropped_records: u64,
    pub transport_error: Option<TransportErrorKind>,
    pub source_connected: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransportErrorKind {
    Authentication,
    Permission,
    RateLimit,
    Unreachable,
    Server,
}

/// Compute health from evidence. Priority: configuration/auth failures first,
/// then source/ingest freshness, then queue/parse pressure.
pub fn compute_health(inputs: &HealthInputs, now_millis: i64) -> SensorHealthState {
    use SensorHealthState::*;
    if !inputs.configured {
        return NotConfigured;
    }
    if !inputs.enabled {
        return Disabled;
    }
    match inputs.transport_error {
        Some(TransportErrorKind::Authentication) => return AuthenticationFailed,
        Some(TransportErrorKind::Permission) => return PermissionMissing,
        Some(TransportErrorKind::RateLimit) => return RateLimited,
        _ => {}
    }
    if !inputs.source_connected {
        return Offline;
    }
    let window_millis = inputs.freshness_window_seconds * 1000;
    let source_fresh = inputs
        .last_source_record_at
        .as_ref()
        .and_then(|value| rfc3339_to_epoch_millis(value).ok())
        .map(|observed| now_millis - observed <= window_millis)
        .unwrap_or(false);
    let ingest_fresh = inputs
        .last_successful_ingest_at
        .as_ref()
        .and_then(|value| rfc3339_to_epoch_millis(value).ok())
        .map(|observed| now_millis - observed <= window_millis)
        .unwrap_or(false);
    if !source_fresh && !ingest_fresh {
        return Offline;
    }
    // Active requires BOTH proofs (bonus C): source record and successful
    // ingest inside the window. Anything else is at best degraded.
    if source_fresh && ingest_fresh {
        if inputs.queue_utilization_percent >= 90
            || inputs.parse_failures >= inputs.parse_failure_threshold
            || inputs.dropped_records > 0
        {
            return Degraded;
        }
        if inputs.transport_error.is_some() {
            return Degraded;
        }
        return Active;
    }
    Degraded
}

/// Build a canonical sensor-health record from the runtime view.
#[allow(clippy::too_many_arguments)]
pub fn build_health_record(
    scope: &Scope,
    sensor_id: &str,
    state: SensorHealthState,
    capabilities: &[String],
    source_states: std::collections::BTreeMap<String, ProviderState>,
    queue_depth: u64,
    queue_utilization_percent: u8,
    parse_failures: u64,
    dropped_records: u64,
    last_source_record_at: &str,
    last_successful_ingest_at: &str,
    clock_skew_seconds: i64,
    sensor_version: &str,
    zeek_version: Option<&str>,
) -> NetworkSensorHealthV1 {
    let now = now_rfc3339();
    let emitted_millis = rfc3339_to_epoch_millis(&now).unwrap_or(0);
    let observation_id = identity::sensor_health_observation_id(scope, sensor_id, emitted_millis);
    NetworkSensorHealthV1 {
        schema_version: SCHEMA_VERSION.to_owned(),
        record_type: HealthRecordType::SensorHealth,
        observation_id,
        sensor_id: sensor_id.to_owned(),
        scope: scope.clone(),
        source_type: SourceType::Zeek,
        source_record_id: format!("health:{sensor_id}:{emitted_millis}"),
        observed_at: now.clone(),
        ingested_at: now,
        truth_state: TruthState::ProviderObserved,
        provenance: Provenance::NetworkObserved,
        quality: Quality {
            provider_id: "insideer.network.sensor".to_owned(),
            provider_state: state.provider_state(),
            collection_mode: CollectionMode::NativeEvent,
            coverage: Coverage::Partial,
            coverage_scope: "configured_capture_interfaces".to_owned(),
            loss_counter: dropped_records,
            restart_counter: 0,
            observed_at: String::new(),
        },
        capabilities: capabilities.to_vec(),
        source_states,
        queue_depth,
        queue_utilization_percent,
        parse_failures,
        dropped_records,
        last_source_record_at: last_source_record_at.to_owned(),
        last_successful_ingest_at: last_successful_ingest_at.to_owned(),
        clock_skew_seconds,
        sensor_version: sensor_version.to_owned(),
        zeek_version: zeek_version.map(str::to_owned),
    }
    .with_observed_at()
}

impl NetworkSensorHealthV1 {
    fn with_observed_at(mut self) -> Self {
        let observed = self.observed_at.clone();
        self.quality.observed_at = observed;
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_768_472_431_000;

    fn inputs() -> HealthInputs {
        HealthInputs {
            configured: true,
            enabled: true,
            last_source_record_at: Some("2026-01-15T10:20:30.000Z".to_owned()),
            last_successful_ingest_at: Some("2026-01-15T10:20:31.000Z".to_owned()),
            freshness_window_seconds: 120,
            queue_utilization_percent: 10,
            parse_failures: 0,
            parse_failure_threshold: 100,
            dropped_records: 0,
            transport_error: None,
            source_connected: true,
        }
    }

    fn with_times(
        mut base: HealthInputs,
        source_age_seconds: i64,
        ingest_age_seconds: i64,
    ) -> HealthInputs {
        base.last_source_record_at = Some(
            crate::normalization::time::epoch_millis_to_rfc3339(NOW - source_age_seconds * 1000)
                .unwrap(),
        );
        base.last_successful_ingest_at = Some(
            crate::normalization::time::epoch_millis_to_rfc3339(NOW - ingest_age_seconds * 1000)
                .unwrap(),
        );
        base
    }

    #[test]
    fn ten_states_form_the_closed_set() {
        let codes: Vec<&str> = SensorHealthState::ALL
            .iter()
            .map(|state| state.as_str())
            .collect();
        assert_eq!(
            codes,
            vec![
                "starting",
                "active",
                "degraded",
                "error",
                "disabled",
                "not_configured",
                "authentication_failed",
                "permission_missing",
                "rate_limited",
                "offline",
            ]
        );
    }

    #[test]
    fn active_requires_both_source_and_ingest_proof() {
        let state = compute_health(&inputs(), NOW);
        assert_eq!(state, SensorHealthState::Active);
        // Heartbeat only (no fresh source record): never active.
        let stale_source = with_times(inputs(), 10_000, 5);
        assert_eq!(
            compute_health(&stale_source, NOW),
            SensorHealthState::Degraded
        );
        // Source records flowing but nothing ingested: never active.
        let stale_ingest = with_times(inputs(), 5, 10_000);
        assert_eq!(
            compute_health(&stale_ingest, NOW),
            SensorHealthState::Degraded
        );
    }

    #[test]
    fn no_proof_at_all_is_offline() {
        let mut base = inputs();
        base.last_source_record_at = None;
        base.last_successful_ingest_at = None;
        assert_eq!(compute_health(&base, NOW), SensorHealthState::Offline);
    }

    #[test]
    fn transport_errors_map_to_precise_states() {
        let mut auth = inputs();
        auth.transport_error = Some(TransportErrorKind::Authentication);
        assert_eq!(
            compute_health(&auth, NOW),
            SensorHealthState::AuthenticationFailed
        );
        let mut permission = inputs();
        permission.transport_error = Some(TransportErrorKind::Permission);
        assert_eq!(
            compute_health(&permission, NOW),
            SensorHealthState::PermissionMissing
        );
        let mut rate = inputs();
        rate.transport_error = Some(TransportErrorKind::RateLimit);
        assert_eq!(compute_health(&rate, NOW), SensorHealthState::RateLimited);
    }

    #[test]
    fn configuration_states_precede_everything() {
        let mut unconfigured = inputs();
        unconfigured.configured = false;
        assert_eq!(
            compute_health(&unconfigured, NOW),
            SensorHealthState::NotConfigured
        );
        let mut disabled = inputs();
        disabled.enabled = false;
        assert_eq!(compute_health(&disabled, NOW), SensorHealthState::Disabled);
    }

    #[test]
    fn loss_and_pressure_degrade() {
        let mut dropped = inputs();
        dropped.dropped_records = 1;
        assert_eq!(compute_health(&dropped, NOW), SensorHealthState::Degraded);
        let mut pressure = inputs();
        pressure.queue_utilization_percent = 95;
        assert_eq!(compute_health(&pressure, NOW), SensorHealthState::Degraded);
        let mut parse = inputs();
        parse.parse_failures = 100;
        assert_eq!(compute_health(&parse, NOW), SensorHealthState::Degraded);
    }

    #[test]
    fn provider_state_mapping_is_total() {
        for state in SensorHealthState::ALL {
            let mapped = state.provider_state();
            let valid = matches!(
                mapped,
                ProviderState::Starting
                    | ProviderState::Active
                    | ProviderState::Degraded
                    | ProviderState::Error
                    | ProviderState::Disabled
                    | ProviderState::Offline
            );
            assert!(valid, "state {:?} must map into the six-value enum", state);
        }
    }
}
