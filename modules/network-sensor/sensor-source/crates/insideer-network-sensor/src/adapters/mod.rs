//! Source adapters (handoff §15). No source parser emits Dashboard view
//! models; every adapter produces canonical records only. Sensor input is
//! untrusted: line size, field presence, and types are bounded and validated
//! before normalization, and unknown source shapes fail closed.

pub mod replay;
pub mod zeek;

use serde::Serialize;

use crate::contracts::{CanonicalRecord, CollectionMode, Scope, SourceType, TruthState};

/// Default untrusted-line bound (handoff §22). Oversized lines are rejected
/// and counted, never truncated into a misleading partial record.
pub const DEFAULT_MAX_LINE_BYTES: usize = 64 * 1024;

/// Closed set of adapter failure codes. Errors quarantine the single source
/// record; the adapter itself stays healthy unless the failure ratio exceeds
/// the runtime's parser-health bound.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AdapterErrorCode {
    MalformedJson,
    MissingRequiredField,
    TypeMismatch,
    OversizedLine,
    InvalidFieldValue,
    TimestampInvalid,
    UnsupportedSourceVersion,
    RuntimeUnavailable,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AdapterError {
    pub code: AdapterErrorCode,
    pub source: &'static str,
    pub line_number: u64,
    pub message: String,
}

impl AdapterError {
    pub fn new(
        code: AdapterErrorCode,
        source: &'static str,
        line_number: u64,
        message: impl Into<String>,
    ) -> Self {
        Self {
            code,
            source,
            line_number,
            message: message.into(),
        }
    }
}

impl std::fmt::Display for AdapterError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "[{}] {} line {}: {}",
            serde_json::to_string(&self.code).unwrap_or_default(),
            self.source,
            self.line_number,
            self.message
        )
    }
}

/// How `ingestedAt` is assigned. `Deterministic` keeps observed/ingested
/// distinct while making replay byte-reproducible (observedAt + 1s).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IngestClock {
    Wall,
    Deterministic,
}

/// Network zoning used only for direction classification. Internal ranges are
/// configuration, never inferred.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ZoningConfig {
    pub internal_cidrs: Vec<Cidr>,
}

impl ZoningConfig {
    pub fn is_internal(&self, ip: &str) -> bool {
        self.internal_cidrs.iter().any(|cidr| cidr.contains_str(ip))
    }
}

/// Minimal CIDR matcher over std IPv4/IPv6 parsing.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cidr {
    pub network: std::net::IpAddr,
    pub prefix_len: u8,
}

impl Cidr {
    pub fn parse(value: &str) -> Result<Self, String> {
        let (address, prefix) = value
            .split_once('/')
            .ok_or_else(|| format!("invalid CIDR {value:?}: missing prefix length"))?;
        let network: std::net::IpAddr = address
            .parse()
            .map_err(|_| format!("invalid CIDR address {address:?}"))?;
        let prefix_len: u8 = prefix
            .parse()
            .map_err(|_| format!("invalid CIDR prefix {prefix:?}"))?;
        let max = match network {
            std::net::IpAddr::V4(_) => 32,
            std::net::IpAddr::V6(_) => 128,
        };
        if prefix_len > max {
            return Err(format!("CIDR prefix {prefix_len} exceeds {max}"));
        }
        Ok(Self {
            network,
            prefix_len,
        })
    }

    pub fn contains_str(&self, address: &str) -> bool {
        match address.parse::<std::net::IpAddr>() {
            Ok(parsed) => self.contains(parsed),
            Err(_) => false,
        }
    }

    pub fn contains(&self, address: std::net::IpAddr) -> bool {
        match (self.network, address) {
            (std::net::IpAddr::V4(network), std::net::IpAddr::V4(ip)) => {
                let bits = u32::from(network) & mask_v4(self.prefix_len);
                (u32::from(ip) & mask_v4(self.prefix_len)) == bits
            }
            (std::net::IpAddr::V6(network), std::net::IpAddr::V6(ip)) => {
                let bits = u128::from(network) & mask_v6(self.prefix_len);
                (u128::from(ip) & mask_v6(self.prefix_len)) == bits
            }
            _ => false,
        }
    }
}

fn mask_v4(prefix_len: u8) -> u32 {
    if prefix_len == 0 {
        0
    } else {
        u32::MAX << (32 - prefix_len)
    }
}

fn mask_v6(prefix_len: u8) -> u128 {
    if prefix_len == 0 {
        0
    } else {
        u128::MAX << (128 - prefix_len)
    }
}

/// Shared adapter context: everything the source record cannot be trusted to
/// provide (scope, sensor identity, truth state, counters, ingest clock).
#[derive(Debug, Clone)]
pub struct AdapterContext {
    pub scope: Scope,
    pub sensor_id: String,
    pub source_type: SourceType,
    pub truth_state: TruthState,
    pub collection_mode: CollectionMode,
    pub ingest_clock: IngestClock,
    pub zoning: ZoningConfig,
    pub loss_counter: u64,
    pub restart_counter: u64,
    pub max_line_bytes: usize,
}

impl AdapterContext {
    pub fn fixture(sensor_id: &str) -> Self {
        Self {
            scope: Scope {
                tenant_id: "tenant_fixture".to_owned(),
                organization_id: "organization_fixture".to_owned(),
                environment_id: "environment_fixture".to_owned(),
                site_id: Some("site_fixture".to_owned()),
                workspace_id: None,
            },
            sensor_id: sensor_id.to_owned(),
            source_type: SourceType::Zeek,
            truth_state: TruthState::Simulated,
            collection_mode: CollectionMode::NativeEvent,
            ingest_clock: IngestClock::Deterministic,
            zoning: ZoningConfig {
                internal_cidrs: vec![Cidr::parse("192.0.2.0/24").unwrap()],
            },
            loss_counter: 0,
            restart_counter: 0,
            max_line_bytes: DEFAULT_MAX_LINE_BYTES,
        }
    }

    pub fn ingest_at(&self, observed_at: &str) -> Result<String, AdapterError> {
        match self.ingest_clock {
            IngestClock::Wall => Ok(crate::normalization::time::now_rfc3339()),
            IngestClock::Deterministic => crate::normalization::time::deterministic_ingest_at(
                observed_at,
            )
            .map_err(|message| {
                AdapterError::new(
                    AdapterErrorCode::TimestampInvalid,
                    "ingest-clock",
                    0,
                    message,
                )
            }),
        }
    }
}

/// Direction classification from configured zoning; never guessed.
pub fn classify_direction(
    zoning: &ZoningConfig,
    source_ip: &str,
    destination_ip: &str,
) -> crate::contracts::Direction {
    use crate::contracts::Direction;
    let source_internal = zoning.is_internal(source_ip);
    let destination_internal = zoning.is_internal(destination_ip);
    match (source_internal, destination_internal) {
        (true, true) => Direction::Lateral,
        (true, false) => Direction::Outbound,
        (false, true) => Direction::Inbound,
        (false, false) => Direction::Unknown,
    }
}

/// A source adapter turns one bounded input line into one canonical record.
pub trait SourceAdapter {
    fn name(&self) -> &'static str;
    fn adapt_line(
        &self,
        line: &str,
        line_number: u64,
        context: &AdapterContext,
    ) -> Result<CanonicalRecord, AdapterError>;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cidr_matches_v4_and_rejects_garbage() {
        let cidr = Cidr::parse("192.0.2.0/24").unwrap();
        assert!(cidr.contains_str("192.0.2.10"));
        assert!(cidr.contains_str("192.0.2.255"));
        assert!(!cidr.contains_str("198.51.100.20"));
        assert!(!cidr.contains_str("not-an-ip"));
        assert!(Cidr::parse("2001:db8::/32")
            .unwrap()
            .contains_str("2001:db8::1"));
        assert!(Cidr::parse("0.0.0.0/0").is_ok());
        assert!(Cidr::parse("192.0.2.1/33").is_err());
    }

    #[test]
    fn direction_requires_zoning() {
        let zoning = ZoningConfig {
            internal_cidrs: vec![Cidr::parse("192.0.2.0/24").unwrap()],
        };
        assert_eq!(
            classify_direction(&zoning, "192.0.2.10", "198.51.100.20"),
            crate::contracts::Direction::Outbound
        );
        assert_eq!(
            classify_direction(&zoning, "198.51.100.20", "192.0.2.10"),
            crate::contracts::Direction::Inbound
        );
        assert_eq!(
            classify_direction(&zoning, "192.0.2.10", "192.0.2.53"),
            crate::contracts::Direction::Lateral
        );
        assert_eq!(
            classify_direction(&zoning, "198.51.100.1", "198.51.100.2"),
            crate::contracts::Direction::Unknown
        );
    }
}
