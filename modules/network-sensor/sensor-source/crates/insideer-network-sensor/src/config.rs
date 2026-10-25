//! Sensor configuration. JSON on disk; unknown config versions fail closed.
//! Credentials come from a protected file or secret injection, never inline.
//! No production addresses/tokens in examples.

use serde::{Deserialize, Serialize};

use crate::contracts::Scope;
use crate::runtime::transport::RetryConfig;

pub const SUPPORTED_CONFIG_VERSION: &str = "1";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SensorConfig {
    pub config_version: String,
    pub sensor_id: String,
    pub scope: Scope,
    pub control_plane_url: String,
    pub source: SourceConfig,
    pub queue: QueueConfigRuntime,
    #[serde(default)]
    pub retry: RetryConfigFile,
    pub health: HealthConfig,
    pub internal_cidrs: Vec<String>,
    /// `simulated` for labs/fixtures; `provider_observed` only for live
    /// capture. The sensor refuses to label simulated data as live.
    #[serde(default = "default_truth_state")]
    pub truth_state: String,
    /// Live-capture settings (`--watch`). Absent in batch configs.
    #[serde(default)]
    pub live: Option<LiveConfig>,
}

/// Live mode tuning (handoff live addendum §config). Defaults match the
/// addendum: 1s/100-record batches, 10s heartbeat and stats, degraded after
/// 60s without a source record, offline after 300s.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LiveConfig {
    #[serde(default = "default_watch_dir")]
    pub watch_dir: String,
    #[serde(default = "default_batch_interval")]
    pub batch_interval_seconds: u64,
    #[serde(default = "default_batch_max")]
    pub batch_max_records: usize,
    #[serde(default = "default_heartbeat")]
    pub health_heartbeat_seconds: u64,
    #[serde(default = "default_stats_interval")]
    pub stats_interval_seconds: u64,
    #[serde(default = "default_warn_after")]
    pub window_warn_after_seconds: i64,
    #[serde(default = "default_offline_after")]
    pub window_offline_after_seconds: i64,
}

fn default_watch_dir() -> String {
    "/var/log/zeek".to_owned()
}
fn default_batch_interval() -> u64 {
    1
}
fn default_batch_max() -> usize {
    100
}
fn default_heartbeat() -> u64 {
    10
}
fn default_stats_interval() -> u64 {
    10
}
fn default_warn_after() -> i64 {
    60
}
fn default_offline_after() -> i64 {
    300
}

impl Default for LiveConfig {
    fn default() -> Self {
        Self {
            watch_dir: default_watch_dir(),
            batch_interval_seconds: default_batch_interval(),
            batch_max_records: default_batch_max(),
            health_heartbeat_seconds: default_heartbeat(),
            stats_interval_seconds: default_stats_interval(),
            window_warn_after_seconds: default_warn_after(),
            window_offline_after_seconds: default_offline_after(),
        }
    }
}

fn default_truth_state() -> String {
    "simulated".to_owned()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SourceConfig {
    /// `zeek_files` | `pcap_replay` | `synthetic`
    pub kind: String,
    #[serde(default)]
    pub paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct QueueConfigRuntime {
    pub max_items: usize,
    pub batch_size: usize,
    pub flush_interval_millis: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RetryConfigFile {
    pub initial_delay_millis: u64,
    pub max_delay_millis: u64,
    pub max_attempts: u32,
}

impl Default for RetryConfigFile {
    fn default() -> Self {
        Self {
            initial_delay_millis: 500,
            max_delay_millis: 30_000,
            max_attempts: 8,
        }
    }
}

impl From<RetryConfigFile> for RetryConfig {
    fn from(value: RetryConfigFile) -> Self {
        RetryConfig {
            initial_delay_millis: value.initial_delay_millis,
            max_delay_millis: value.max_delay_millis,
            max_attempts: value.max_attempts,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct HealthConfig {
    pub freshness_window_seconds: i64,
    pub parse_failure_threshold: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ConfigError {
    UnsupportedVersion(String),
    Missing(String),
    Invalid(String),
}

impl std::fmt::Display for ConfigError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ConfigError::UnsupportedVersion(version) => {
                write!(
                    f,
                    "unsupported config version {version:?}; supported: {SUPPORTED_CONFIG_VERSION}"
                )
            }
            ConfigError::Missing(field) => write!(f, "missing required config field {field:?}"),
            ConfigError::Invalid(message) => write!(f, "invalid config: {message}"),
        }
    }
}

impl SensorConfig {
    pub fn parse(json: &str) -> Result<Self, ConfigError> {
        let config: SensorConfig =
            serde_json::from_str(json).map_err(|error| ConfigError::Invalid(error.to_string()))?;
        config.validate()?;
        Ok(config)
    }

    pub fn load(path: &std::path::Path) -> Result<Self, ConfigError> {
        let text = std::fs::read_to_string(path)
            .map_err(|_| ConfigError::Missing(path.display().to_string()))?;
        Self::parse(&text)
    }

    /// Fail closed on unknown versions and impossible bounds.
    pub fn validate(&self) -> Result<(), ConfigError> {
        if self.config_version != SUPPORTED_CONFIG_VERSION {
            return Err(ConfigError::UnsupportedVersion(self.config_version.clone()));
        }
        if self.sensor_id.len() < 8 {
            return Err(ConfigError::Invalid(
                "sensorId must be at least 8 characters".to_owned(),
            ));
        }
        self.scope
            .validate()
            .map_err(|violation| ConfigError::Invalid(violation.to_string()))?;
        if self.control_plane_url.is_empty() {
            return Err(ConfigError::Invalid(
                "controlPlaneUrl must not be empty".to_owned(),
            ));
        }
        if !matches!(
            self.source.kind.as_str(),
            "zeek_files" | "pcap_replay" | "synthetic"
        ) {
            return Err(ConfigError::Invalid(format!(
                "unsupported source kind {:?}",
                self.source.kind
            )));
        }
        if self.queue.max_items == 0 || self.queue.batch_size == 0 {
            return Err(ConfigError::Invalid(
                "queue bounds must be positive".to_owned(),
            ));
        }
        if self.truth_state != "simulated" && self.truth_state != "provider_observed" {
            return Err(ConfigError::Invalid(format!(
                "truthState {:?} must be simulated or provider_observed",
                self.truth_state
            )));
        }
        for cidr in &self.internal_cidrs {
            crate::adapters::Cidr::parse(cidr)
                .map_err(|error| ConfigError::Invalid(format!("internalCidrs: {error}")))?;
        }
        if let Some(live) = &self.live {
            if live.batch_max_records == 0 || live.batch_interval_seconds == 0 {
                return Err(ConfigError::Invalid(
                    "live batch bounds must be positive".to_owned(),
                ));
            }
            if live.window_offline_after_seconds <= live.window_warn_after_seconds {
                return Err(ConfigError::Invalid(
                    "live windowOfflineAfterSeconds must exceed windowWarnAfterSeconds".to_owned(),
                ));
            }
            if live.stats_interval_seconds == 0 || live.health_heartbeat_seconds == 0 {
                return Err(ConfigError::Invalid(
                    "live intervals must be positive".to_owned(),
                ));
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const VALID: &str = r#"{
        "configVersion": "1",
        "sensorId": "sensor_config_01",
        "scope": {
            "tenantId": "tenant_lab",
            "organizationId": "org_lab",
            "environmentId": "env_lab"
        },
        "controlPlaneUrl": "https://127.0.0.1:8443",
        "source": { "kind": "zeek_files", "paths": ["/var/log/zeek"] },
        "queue": { "maxItems": 1000, "batchSize": 50, "flushIntervalMillis": 100 },
        "health": { "freshnessWindowSeconds": 120, "parseFailureThreshold": 100 },
        "internalCidrs": ["192.0.2.0/24", "2001:db8::/32"],
        "truthState": "simulated"
    }"#;

    #[test]
    fn valid_config_parses() {
        let config = SensorConfig::parse(VALID).unwrap();
        assert_eq!(config.sensor_id, "sensor_config_01");
        assert_eq!(config.queue.batch_size, 50);
    }

    #[test]
    fn unknown_version_fails_closed() {
        let bad = VALID.replace("\"configVersion\": \"1\"", "\"configVersion\": \"9\"");
        let error = SensorConfig::parse(&bad).unwrap_err();
        assert!(matches!(error, ConfigError::UnsupportedVersion(_)));
    }

    #[test]
    fn unknown_fields_rejected() {
        let bad = VALID.replace(
            "\"truthState\": \"simulated\"",
            "\"truthState\": \"simulated\", \"sneakyExtra\": true",
        );
        assert!(SensorConfig::parse(&bad).is_err());
    }

    #[test]
    fn invalid_cidr_rejected() {
        let bad = VALID.replace("192.0.2.0/24", "192.0.2.0/99");
        let error = SensorConfig::parse(&bad).unwrap_err();
        assert!(matches!(error, ConfigError::Invalid(_)));
    }

    #[test]
    fn live_block_parses_with_defaults() {
        let with_live = VALID.replace(
            "\"truthState\": \"simulated\"",
            "\"truthState\": \"simulated\", \"live\": { \"watchDir\": \"/tmp/zeek\" }",
        );
        let config = SensorConfig::parse(&with_live).unwrap();
        let live = config.live.expect("live present");
        assert_eq!(live.watch_dir, "/tmp/zeek");
        assert_eq!(live.batch_interval_seconds, 1);
        assert_eq!(live.batch_max_records, 100);
        assert_eq!(live.window_warn_after_seconds, 60);
        assert_eq!(live.window_offline_after_seconds, 300);
    }

    #[test]
    fn live_unknown_fields_rejected_and_bad_bounds_fail_closed() {
        let bad_field = VALID.replace(
            "\"truthState\": \"simulated\"",
            "\"truthState\": \"simulated\", \"live\": { \"sneaky\": true }",
        );
        assert!(SensorConfig::parse(&bad_field).is_err());
        let bad_bounds = VALID.replace(
            "\"truthState\": \"simulated\"",
            "\"truthState\": \"simulated\", \"live\": { \"windowWarnAfterSeconds\": 300, \"windowOfflineAfterSeconds\": 60 }",
        );
        assert!(SensorConfig::parse(&bad_bounds).is_err());
    }

    #[test]
    fn invalid_truth_state_rejected() {
        let bad = VALID.replace("\"truthState\": \"simulated\"", "\"truthState\": \"live\"");
        assert!(SensorConfig::parse(&bad).is_err());
    }
}
