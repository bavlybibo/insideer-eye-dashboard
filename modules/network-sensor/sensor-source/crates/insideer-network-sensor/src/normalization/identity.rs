//! Deterministic record identity (handoff §13).
//!
//! - `observationId`: deterministic provider namespace + scope + sensor +
//!   source record identity/hash; unique inside the exact scope.
//! - `flowId`: canonical hash of scope, sensor, protocol, endpoints,
//!   normalized time window, and source UID where present. The source record
//!   ID is stored separately and never overloaded into these identities.
//!
//! All identities are SHA-256 over NUL-separated components with a fixed
//! namespace prefix; the encoded digest is appended after `<kind>_`.

use sha2::{Digest, Sha256};

use crate::contracts::{Protocol, Scope};

pub fn sha256_hex(parts: &[&str]) -> String {
    let mut hasher = Sha256::new();
    for (index, part) in parts.iter().enumerate() {
        if index > 0 {
            hasher.update([0]);
        }
        hasher.update(part.as_bytes());
    }
    hex::encode(hasher.finalize())
}

/// Deterministic observation identity for a source record.
pub fn observation_id(
    scope: &Scope,
    sensor_id: &str,
    source_type: &str,
    source_record_id: &str,
) -> String {
    format!(
        "network-observation_{}",
        sha256_hex(&[
            "network-observation",
            &scope.identity_string(),
            sensor_id,
            source_type,
            source_record_id
        ])
    )
}

/// Canonical flow identity: scope, sensor, protocol, endpoints, normalized
/// time window, and source UID where present.
#[allow(clippy::too_many_arguments)]
pub fn flow_id(
    scope: &Scope,
    sensor_id: &str,
    protocol: Protocol,
    source: &str,
    destination: &str,
    first_seen_millis: i64,
    last_seen_millis: i64,
    source_uid: Option<&str>,
) -> String {
    let protocol_text = match protocol {
        Protocol::Tcp => "tcp",
        Protocol::Udp => "udp",
        Protocol::Icmp => "icmp",
        Protocol::Other => "other",
    };
    let uid = source_uid.unwrap_or("-");
    format!(
        "network-flow_{}",
        sha256_hex(&[
            "network-flow",
            &scope.identity_string(),
            sensor_id,
            protocol_text,
            source,
            destination,
            &first_seen_millis.to_string(),
            &last_seen_millis.to_string(),
            uid,
        ])
    )
}

/// Deterministic DNS query identity. Zeek's `uid` identifies a transport
/// connection, not a query; the query identity additionally binds transaction
/// id, query name, and query type so repeated queries on one connection stay
/// distinct.
pub fn dns_query_identity(
    uid: &str,
    transaction_id: i64,
    query_name: &str,
    query_type: &str,
) -> String {
    format!("{uid}:{transaction_id}:{query_name}:{query_type}")
}

/// Deterministic asset identity. Verified MAC wins; IP-only identity is
/// provisional and time-bounded (bucketed by lease window) by the caller.
pub fn asset_id(
    scope: &Scope,
    sensor_id: &str,
    mac: Option<&str>,
    ip: &str,
    lease_bucket: i64,
) -> String {
    match mac {
        Some(mac) => format!(
            "network-asset_{}",
            sha256_hex(&[
                "network-asset",
                &scope.identity_string(),
                sensor_id,
                "mac",
                mac
            ])
        ),
        None => format!(
            "network-asset_{}",
            sha256_hex(&[
                "network-asset",
                &scope.identity_string(),
                sensor_id,
                "ip-lease",
                ip,
                &lease_bucket.to_string(),
            ])
        ),
    }
}

/// Deterministic detection identity, scoped per rule and match window so a
/// duplicate evaluation of the same window deduplicates instead of
/// double-counting.
pub fn detection_id(
    scope: &Scope,
    sensor_id: &str,
    rule_id: &str,
    subject: &str,
    window_start_millis: i64,
) -> String {
    format!(
        "network-detection_{}",
        sha256_hex(&[
            "network-detection",
            &scope.identity_string(),
            sensor_id,
            rule_id,
            subject,
            &window_start_millis.to_string(),
        ])
    )
}

/// Deterministic correlation identity.
pub fn correlation_id(scope: &Scope, network_observation_id: &str, endpoint_id: &str) -> String {
    format!(
        "network-correlation_{}",
        sha256_hex(&[
            "network-correlation",
            &scope.identity_string(),
            network_observation_id,
            endpoint_id
        ])
    )
}

/// Deterministic sensor-health observation identity, bucketed by emit time.
pub fn sensor_health_observation_id(
    scope: &Scope,
    sensor_id: &str,
    emitted_at_millis: i64,
) -> String {
    format!(
        "network-health_{}",
        sha256_hex(&[
            "network-health",
            &scope.identity_string(),
            sensor_id,
            &emitted_at_millis.to_string()
        ])
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scope() -> Scope {
        Scope {
            tenant_id: "tenant_fixture".to_owned(),
            organization_id: "organization_fixture".to_owned(),
            environment_id: "environment_fixture".to_owned(),
            site_id: None,
            workspace_id: None,
        }
    }

    #[test]
    fn observation_ids_are_stable_and_scope_unique() {
        let base = observation_id(&scope(), "sensor_fixture_01", "zeek", "CFixture00000001");
        assert_eq!(
            base,
            observation_id(&scope(), "sensor_fixture_01", "zeek", "CFixture00000001")
        );
        assert_ne!(
            base,
            observation_id(&scope(), "sensor_fixture_02", "zeek", "CFixture00000001")
        );
        let mut other = scope();
        other.environment_id = "environment_other".to_owned();
        assert_ne!(
            base,
            observation_id(&other, "sensor_fixture_01", "zeek", "CFixture00000001")
        );
        assert!(base.starts_with("network-observation_"));
        assert_eq!(base.len(), "network-observation_".len() + 64);
    }

    #[test]
    fn flow_id_is_deterministic_and_uid_sensitive() {
        let a = flow_id(
            &scope(),
            "sensor_fixture_01",
            Protocol::Tcp,
            "192.0.2.10:52144",
            "198.51.100.20:443",
            1_768_472_430_125,
            1_768_472_431_500,
            Some("CFixture00000001"),
        );
        let b = flow_id(
            &scope(),
            "sensor_fixture_01",
            Protocol::Tcp,
            "192.0.2.10:52144",
            "198.51.100.20:443",
            1_768_472_430_125,
            1_768_472_431_500,
            Some("CFixture00000001"),
        );
        assert_eq!(a, b);
        let c = flow_id(
            &scope(),
            "sensor_fixture_01",
            Protocol::Tcp,
            "192.0.2.10:52144",
            "198.51.100.20:443",
            1_768_472_430_125,
            1_768_472_431_500,
            None,
        );
        assert_ne!(a, c);
    }

    #[test]
    fn mac_wins_over_ip_lease_for_asset_identity() {
        let mac = asset_id(
            &scope(),
            "sensor_fixture_01",
            Some("02:00:5a:00:00:01"),
            "192.0.2.10",
            0,
        );
        let mac_other_ip = asset_id(
            &scope(),
            "sensor_fixture_01",
            Some("02:00:5a:00:00:01"),
            "198.51.100.99",
            0,
        );
        assert_eq!(mac, mac_other_ip, "verified MAC binds identity across IPs");
        let ip_a = asset_id(&scope(), "sensor_fixture_01", None, "192.0.2.10", 0);
        let ip_b = asset_id(&scope(), "sensor_fixture_01", None, "192.0.2.10", 1);
        assert_ne!(
            ip_a, ip_b,
            "IP-only identity is time-bounded by lease bucket"
        );
    }
}
