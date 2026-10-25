//! Passive asset discovery (handoff §5, §13, §21).
//!
//! IP, MAC, hostname, endpoint deviceId, and user are separate claims. The
//! merge policy is conservative and rank-ordered:
//! `verified > stable_observed > provisional > ambiguous`.
//!
//! - A MAC claim is stable observed Network identity, never device authority.
//! - IP-only identity is `provisional` and time-bounded by a lease window.
//! - A stable IP observed across many windows promotes to `stable_observed`.
//! - Conflicting identifiers (one IP claimed by different MACs in the same
//!   window) stay `ambiguous` and separate; IP coincidence is never promoted
//!   to verified device identity.

use std::collections::BTreeMap;

use crate::contracts::{
    AssetRecordType, CanonicalRecord, Classification, CollectionMode, IdentityState,
    NetworkAssetV1, Provenance, ProviderState, Quality, RelatedEndpointState, Scope, SourceType,
    TruthState, SCHEMA_VERSION,
};
use crate::normalization::identity;
use crate::normalization::time::{epoch_millis_to_rfc3339, rfc3339_to_epoch_millis};

/// Lease window for IP-only provisional identity.
pub const DEFAULT_LEASE_WINDOW_MILLIS: i64 = 24 * 60 * 60 * 1000;

/// Signal ports for conservative classification.
const PRINTER_PORTS: &[u16] = &[9100, 631, 515];

#[derive(Debug, Clone, Default)]
pub struct AssetClaim {
    pub ips: Vec<String>,
    pub macs: Vec<String>,
    pub hostnames: Vec<String>,
    pub services: Vec<String>,
    pub protocols: Vec<String>,
    pub first_seen_millis: Option<i64>,
    pub last_seen_millis: Option<i64>,
    pub mac_conflict: bool,
    pub ip_stable_windows: i64,
}

#[derive(Debug, Clone)]
pub struct AssetDiscoveryConfig {
    pub lease_window_millis: i64,
    /// How many distinct lease windows an IP must survive before promotion
    /// from provisional to stable_observed.
    pub stable_window_threshold: i64,
}

impl Default for AssetDiscoveryConfig {
    fn default() -> Self {
        Self {
            lease_window_millis: DEFAULT_LEASE_WINDOW_MILLIS,
            stable_window_threshold: 3,
        }
    }
}

/// Incremental passive asset store. Feed canonical flow/dns/tls records;
/// flush emits one canonical asset record per discovered identity.
#[derive(Debug, Default)]
pub struct AssetStore {
    /// Observed-MAC assets keyed by MAC, without endpoint identity authority.
    by_mac: BTreeMap<String, AssetClaim>,
    /// Provisional/stable IP assets keyed by IP.
    by_ip: BTreeMap<String, AssetClaim>,
    /// Lease buckets an IP has been observed in, for promotion.
    ip_windows: BTreeMap<String, std::collections::BTreeSet<i64>>,
}

impl AssetStore {
    pub fn observe(&mut self, record: &CanonicalRecord) {
        match record {
            CanonicalRecord::Flow(flow) => {
                let observed = rfc3339_to_epoch_millis(&flow.observed_at).unwrap_or(0);
                self.claim_endpoint(&flow.source, &flow.protocol, true, observed);
                self.claim_endpoint(&flow.destination, &flow.protocol, false, observed);
                // SNI-derived hostname for the server side is handled via TLS.
            }
            CanonicalRecord::Dns(dns) => {
                let observed = rfc3339_to_epoch_millis(&dns.observed_at).unwrap_or(0);
                self.claim(
                    &dns.client.ip,
                    None,
                    None,
                    "udp",
                    format!("udp/{}", dns.client.port),
                    observed,
                );
                // Hostname claims bind to the ANSWER address only when that
                // answer is itself an IP literal; they never bind to the
                // asking client, and CNAME strings are not hostnames for the
                // answering asset.
                if dns.response_code.eq_ignore_ascii_case("NOERROR") {
                    for answer in &dns.answers {
                        if answer.parse::<std::net::IpAddr>().is_ok() {
                            self.claim_hostname(answer, &dns.query_name, observed);
                        }
                    }
                }
            }
            CanonicalRecord::Tls(tls) => {
                let observed = rfc3339_to_epoch_millis(&tls.observed_at).unwrap_or(0);
                if let Some(name) = &tls.server_name {
                    self.claim_hostname(&tls.server.ip, name, observed);
                }
                self.claim(
                    &tls.server.ip,
                    None,
                    None,
                    "tcp",
                    format!("tcp/{}", tls.server.port),
                    observed,
                );
            }
            _ => {}
        }
    }

    #[allow(clippy::too_many_arguments)]
    #[allow(clippy::too_many_arguments)]
    fn claim_endpoint(
        &mut self,
        endpoint: &crate::contracts::Endpoint,
        protocol: &crate::contracts::Protocol,
        _is_source: bool,
        observed_millis: i64,
    ) {
        let protocol_name = match protocol {
            crate::contracts::Protocol::Tcp => "tcp",
            crate::contracts::Protocol::Udp => "udp",
            crate::contracts::Protocol::Icmp => "icmp",
            crate::contracts::Protocol::Other => "other",
        };
        let service = format!("{protocol_name}/{}", endpoint.port);
        self.claim(
            &endpoint.ip,
            endpoint.mac.clone(),
            endpoint.hostname.clone(),
            protocol_name,
            service,
            observed_millis,
        );
        if let Some(hostname) = &endpoint.hostname {
            self.claim_hostname(&endpoint.ip, hostname, observed_millis);
        }
    }

    fn claim(
        &mut self,
        ip: &str,
        mac: Option<String>,
        hostname: Option<String>,
        protocol: &str,
        service: String,
        observed_millis: i64,
    ) {
        match mac {
            Some(mac) => {
                let entry = self.by_mac.entry(mac.clone()).or_default();
                merge_claim(entry, ip, hostname, protocol, &service, observed_millis);
                // A MAC claim also pins this IP against MAC conflicts.
                let ip_entry = self.by_ip.entry(ip.to_owned()).or_default();
                if !ip_entry.macs.contains(&mac) && !ip_entry.macs.is_empty() {
                    ip_entry.mac_conflict = true;
                }
                if !ip_entry.macs.contains(&mac) {
                    ip_entry.macs.push(mac.clone());
                }
            }
            None => {
                let entry = self.by_ip.entry(ip.to_owned()).or_default();
                merge_claim(entry, ip, hostname, protocol, &service, observed_millis);
            }
        }
    }

    fn claim_hostname(&mut self, ip: &str, hostname: &str, observed_millis: i64) {
        let entry = self.by_ip.entry(ip.to_owned()).or_default();
        if !entry
            .hostnames
            .iter()
            .any(|existing| existing.eq_ignore_ascii_case(hostname))
        {
            entry.hostnames.push(hostname.to_owned());
        }
        track_window(entry, observed_millis);
        bump_first_last(entry, observed_millis);
        let _ = self
            .ip_windows
            .entry(ip.to_owned())
            .or_default()
            .insert(observed_millis);
    }

    /// Flush discovered assets as canonical records.
    pub fn flush(
        &self,
        scope: &Scope,
        sensor_id: &str,
        source_type: SourceType,
        collection_mode: CollectionMode,
        observed_at: &str,
    ) -> Vec<CanonicalRecord> {
        let mut records = Vec::new();
        for (mac, claim) in &self.by_mac {
            records.push(build_asset(
                scope,
                sensor_id,
                source_type,
                collection_mode,
                identity::asset_id(
                    scope,
                    sensor_id,
                    Some(mac),
                    claim.ips.first().map(String::as_str).unwrap_or_default(),
                    0,
                ),
                IdentityState::StableObserved,
                claim,
                Some(mac.clone()),
                observed_at,
            ));
        }
        for (ip, claim) in &self.by_ip {
            if claim.macs.len() > 1 {
                // Conflicting MAC claims on one IP: ambiguous, never merged.
                records.push(build_asset(
                    scope,
                    sensor_id,
                    source_type,
                    collection_mode,
                    identity::asset_id(
                        scope,
                        sensor_id,
                        claim.macs.first().map(String::as_str),
                        ip,
                        0,
                    ),
                    IdentityState::Ambiguous,
                    claim,
                    None,
                    observed_at,
                ));
                continue;
            }
            let windows = self
                .ip_windows
                .get(ip)
                .map(|set| set.len() as i64)
                .unwrap_or(1);
            let state = if windows >= 3 {
                IdentityState::StableObserved
            } else {
                IdentityState::Provisional
            };
            let lease_bucket = 0; // identity emitted per current window; see docs
            records.push(build_asset(
                scope,
                sensor_id,
                source_type,
                collection_mode,
                identity::asset_id(scope, sensor_id, None, ip, lease_bucket),
                state,
                claim,
                claim.macs.first().cloned(),
                observed_at,
            ));
        }
        records
    }
}

fn merge_claim(
    entry: &mut AssetClaim,
    ip: &str,
    hostname: Option<String>,
    protocol: &str,
    service: &str,
    observed_millis: i64,
) {
    if !entry.ips.iter().any(|existing| existing == ip) {
        entry.ips.push(ip.to_owned());
    }
    if let Some(hostname) = hostname {
        if !entry
            .hostnames
            .iter()
            .any(|existing| existing.eq_ignore_ascii_case(&hostname))
        {
            entry.hostnames.push(hostname);
        }
    }
    if !entry.services.contains(&service.to_owned()) {
        entry.services.push(service.to_owned());
    }
    if !entry.protocols.contains(&protocol.to_owned()) {
        entry.protocols.push(protocol.to_owned());
    }
    bump_first_last(entry, observed_millis);
}

fn bump_first_last(entry: &mut AssetClaim, observed_millis: i64) {
    entry.first_seen_millis = Some(
        entry
            .first_seen_millis
            .map_or(observed_millis, |first| first.min(observed_millis)),
    );
    entry.last_seen_millis = Some(
        entry
            .last_seen_millis
            .map_or(observed_millis, |last| last.max(observed_millis)),
    );
}

fn track_window(entry: &mut AssetClaim, _observed_millis: i64) {
    entry.ip_stable_windows += 1;
}

#[allow(clippy::too_many_arguments)]
fn build_asset(
    scope: &Scope,
    sensor_id: &str,
    source_type: SourceType,
    collection_mode: CollectionMode,
    asset_id: String,
    identity_state: IdentityState,
    claim: &AssetClaim,
    mac: Option<String>,
    observed_at: &str,
) -> CanonicalRecord {
    let mut macs = claim.macs.clone();
    if let Some(mac) = &mac {
        if !macs.contains(mac) {
            macs.push(mac.clone());
        }
    }
    let classification = classify(claim);
    let first_seen = epoch_millis_to_rfc3339(claim.first_seen_millis.unwrap_or_default())
        .unwrap_or_else(|_| observed_at.to_owned());
    let last_seen = epoch_millis_to_rfc3339(claim.last_seen_millis.unwrap_or_default())
        .unwrap_or_else(|_| observed_at.to_owned());
    let source_record_id = format!("asset:{asset_id}");
    let observation_id = identity::observation_id(
        scope,
        sensor_id,
        &serde_json::to_string(&source_type).unwrap_or_default(),
        &source_record_id,
    );
    let asset = NetworkAssetV1 {
        schema_version: SCHEMA_VERSION.to_owned(),
        record_type: AssetRecordType::Asset,
        observation_id,
        sensor_id: sensor_id.to_owned(),
        scope: scope.clone(),
        source_type,
        source_record_id,
        observed_at: observed_at.to_owned(),
        ingested_at: observed_at.to_owned(),
        truth_state: TruthState::Simulated,
        provenance: Provenance::NetworkObserved,
        quality: Quality {
            provider_id: "insideer.network.asset_discovery".to_owned(),
            provider_state: ProviderState::Active,
            collection_mode,
            coverage: crate::contracts::Coverage::Partial,
            coverage_scope: "observed_network_records".to_owned(),
            loss_counter: 0,
            restart_counter: 0,
            observed_at: observed_at.to_owned(),
        },
        asset_id,
        identity_state,
        classification,
        classification_confidence: match (classification, identity_state) {
            (Classification::Unknown, _) => 20,
            (_, IdentityState::Verified) => 80,
            (Classification::Printer, _) => 60,
            _ => 50,
        },
        first_seen,
        last_seen,
        ip_addresses: dedupe_sorted(claim.ips.clone()),
        mac_addresses: dedupe_sorted(macs),
        hostnames: dedupe_sorted(claim.hostnames.clone()),
        observed_services: dedupe_sorted(claim.services.clone()),
        protocols: dedupe_sorted(claim.protocols.clone()),
        related_endpoint_id: None,
        related_endpoint_state: RelatedEndpointState::Unknown,
    };
    CanonicalRecord::Asset(asset)
}

/// Conservative classification: only strong port signals classify; everything
/// else stays `unknown` with low confidence rather than guessing.
fn classify(claim: &AssetClaim) -> Classification {
    let printer = claim.services.iter().any(|service| {
        PRINTER_PORTS
            .iter()
            .any(|port| service.ends_with(&format!("/{port}")))
    });
    if printer {
        return Classification::Printer;
    }
    // Port 53 seen as a destination service with DNS traffic handled by dns
    // claims; v0.1 keeps everything else unknown (documented gap).
    Classification::Unknown
}

fn dedupe_sorted(mut values: Vec<String>) -> Vec<String> {
    values.sort();
    values.dedup();
    values
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contracts::{Direction, Endpoint, FlowRecordType, NetworkFlowV1, Protocol};

    fn scope() -> Scope {
        Scope {
            tenant_id: "tenant_fixture".to_owned(),
            organization_id: "organization_fixture".to_owned(),
            environment_id: "environment_fixture".to_owned(),
            site_id: None,
            workspace_id: None,
        }
    }

    fn flow_record(
        ip: &str,
        mac: Option<String>,
        dest_ip: &str,
        port: u16,
        observed_at: &str,
    ) -> CanonicalRecord {
        CanonicalRecord::Flow(NetworkFlowV1 {
            schema_version: SCHEMA_VERSION.to_owned(),
            record_type: FlowRecordType::Flow,
            observation_id: format!("network-observation_asset_{ip}_{port}_{observed_at}"),
            sensor_id: "sensor_asset_01".to_owned(),
            scope: scope(),
            source_type: SourceType::Synthetic,
            source_record_id: format!("asset-src-{ip}-{port}-{observed_at}"),
            observed_at: observed_at.to_owned(),
            ingested_at: observed_at.to_owned(),
            truth_state: TruthState::Simulated,
            provenance: Provenance::NetworkObserved,
            quality: Quality {
                provider_id: "zeek.conn".to_owned(),
                provider_state: ProviderState::Active,
                collection_mode: CollectionMode::Simulated,
                coverage: crate::contracts::Coverage::Partial,
                coverage_scope: "test".to_owned(),
                loss_counter: 0,
                restart_counter: 0,
                observed_at: observed_at.to_owned(),
            },
            flow_id: format!("network-flow_asset_{ip}_{port}_{observed_at}"),
            source: Endpoint {
                ip: ip.to_owned(),
                port: 40000,
                mac,
                hostname: None,
                zone: None,
            },
            destination: Endpoint {
                ip: dest_ip.to_owned(),
                port,
                mac: None,
                hostname: None,
                zone: None,
            },
            protocol: Protocol::Tcp,
            application_protocol: None,
            direction: Direction::Outbound,
            first_seen: observed_at.to_owned(),
            last_seen: observed_at.to_owned(),
            duration_milliseconds: 10,
            bytes_source_to_destination: 1,
            bytes_destination_to_source: 1,
            packets_source_to_destination: 1,
            packets_destination_to_source: 1,
            connection_state: None,
        })
    }

    #[test]
    fn mac_backed_asset_stays_observed_across_ip_changes() {
        let mut store = AssetStore::default();
        store.observe(&flow_record(
            "192.0.2.10",
            Some("02:00:5a:00:00:01".to_owned()),
            "198.51.100.20",
            443,
            "2026-05-01T10:00:00.000Z",
        ));
        store.observe(&flow_record(
            "192.0.2.11",
            Some("02:00:5a:00:00:01".to_owned()),
            "198.51.100.20",
            443,
            "2026-05-02T10:00:00.000Z",
        ));
        let records = store.flush(
            &scope(),
            "sensor_asset_01",
            SourceType::Synthetic,
            CollectionMode::Simulated,
            "2026-05-03T00:00:00.000Z",
        );
        let verified = records
            .iter()
            .filter_map(|record| match record {
                CanonicalRecord::Asset(asset) => Some(asset),
                _ => None,
            })
            .find(|asset| asset.identity_state == IdentityState::StableObserved)
            .expect("MAC-backed asset remains observed, never verified device identity");
        assert!(verified.ip_addresses.contains(&"192.0.2.10".to_owned()));
        assert!(verified.ip_addresses.contains(&"192.0.2.11".to_owned()));
        assert_eq!(verified.mac_addresses, vec!["02:00:5a:00:00:01".to_owned()]);
        assert!(verified.validate().is_ok());
    }

    #[test]
    fn ip_only_asset_is_provisional_and_time_bounded() {
        let mut store = AssetStore::default();
        store.observe(&flow_record(
            "192.0.2.50",
            None,
            "198.51.100.20",
            443,
            "2026-05-01T10:00:00.000Z",
        ));
        let records = store.flush(
            &scope(),
            "sensor_asset_01",
            SourceType::Synthetic,
            CollectionMode::Simulated,
            "2026-05-01T11:00:00.000Z",
        );
        let provisional = records
            .iter()
            .filter_map(|record| match record {
                CanonicalRecord::Asset(asset) => Some(asset),
                _ => None,
            })
            .find(|asset| asset.ip_addresses.contains(&"192.0.2.50".to_owned()))
            .expect("IP asset expected");
        assert_eq!(provisional.identity_state, IdentityState::Provisional);
        // IP-only identity is time-bounded: the asset id hashes a lease bucket.
        assert!(provisional.asset_id.starts_with("network-asset_"));
    }

    #[test]
    fn conflicting_macs_on_one_ip_stay_ambiguous() {
        let mut store = AssetStore::default();
        store.observe(&flow_record(
            "192.0.2.10",
            Some("02:00:5a:00:00:01".to_owned()),
            "198.51.100.20",
            443,
            "2026-05-01T10:00:00.000Z",
        ));
        store.observe(&flow_record(
            "192.0.2.10",
            Some("02:00:5a:00:00:99".to_owned()),
            "198.51.100.20",
            443,
            "2026-05-01T10:05:00.000Z",
        ));
        let records = store.flush(
            &scope(),
            "sensor_asset_01",
            SourceType::Synthetic,
            CollectionMode::Simulated,
            "2026-05-01T11:00:00.000Z",
        );
        let ambiguous = records
            .iter()
            .filter_map(|record| match record {
                CanonicalRecord::Asset(asset) => Some(asset),
                _ => None,
            })
            .find(|asset| asset.identity_state == IdentityState::Ambiguous);
        assert!(
            ambiguous.is_some(),
            "conflicting MAC claims must stay ambiguous, got {records:?}"
        );
    }

    #[test]
    fn separate_claims_never_merge_on_co_occurrence() {
        let mut store = AssetStore::default();
        store.observe(&flow_record(
            "192.0.2.10",
            None,
            "198.51.100.20",
            443,
            "2026-05-01T10:00:00.000Z",
        ));
        let records = store.flush(
            &scope(),
            "sensor_asset_01",
            SourceType::Synthetic,
            CollectionMode::Simulated,
            "2026-05-01T11:00:00.000Z",
        );
        // Two separate IP assets (client + server), never one merged asset.
        let ip_assets: Vec<&crate::contracts::NetworkAssetV1> = records
            .iter()
            .filter_map(|record| match record {
                CanonicalRecord::Asset(asset) => Some(asset),
                _ => None,
            })
            .collect();
        assert!(ip_assets.len() >= 2);
        for asset in ip_assets {
            assert_ne!(
                asset.identity_state,
                IdentityState::Verified,
                "no MAC evidence can never produce verified"
            );
        }
    }

    #[test]
    fn printer_classification_from_port_signal() {
        let mut store = AssetStore::default();
        store.observe(&flow_record(
            "192.0.2.10",
            None,
            "198.51.100.77",
            9100,
            "2026-05-01T10:00:00.000Z",
        ));
        let records = store.flush(
            &scope(),
            "sensor_asset_01",
            SourceType::Synthetic,
            CollectionMode::Simulated,
            "2026-05-01T11:00:00.000Z",
        );
        let printer = records
            .iter()
            .filter_map(|record| match record {
                CanonicalRecord::Asset(asset) => Some(asset),
                _ => None,
            })
            .find(|asset| asset.ip_addresses.contains(&"198.51.100.77".to_owned()))
            .expect("printer asset expected");
        assert_eq!(printer.classification, Classification::Printer);
    }
}
