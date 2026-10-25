//! Ingest transport: sensor -> control plane over TLS with expiring,
//! revocable service-principal credentials.
//!
//! Retry policy: exponential backoff with full jitter for retryable failures
//! (network, 429, 5xx, timeout); permanent failures (auth, scope, malformed)
//! surface immediately as precise error kinds and never retry. The closed
//! error-code set mirrors the proposed API error model 1:1.

use std::io::Read;
use std::time::Duration;

/// Closed producer-API error-code set (handoff §17 / api-reference). The
/// sensor maps every failure onto exactly one of these.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ApiErrorCode {
    Malformed,
    UnsupportedSchema,
    AuthenticationFailed,
    ScopeMismatch,
    PermissionDenied,
    Duplicate,
    RateLimited,
    ProviderUnavailable,
    RetryableStorageFailure,
    PermanentRejection,
}

impl ApiErrorCode {
    pub fn code(&self) -> &'static str {
        match self {
            ApiErrorCode::Malformed => "MALFORMED",
            ApiErrorCode::UnsupportedSchema => "UNSUPPORTED_SCHEMA",
            ApiErrorCode::AuthenticationFailed => "AUTHENTICATION_FAILED",
            ApiErrorCode::ScopeMismatch => "SCOPE_MISMATCH",
            ApiErrorCode::PermissionDenied => "PERMISSION_DENIED",
            ApiErrorCode::Duplicate => "DUPLICATE",
            ApiErrorCode::RateLimited => "RATE_LIMITED",
            ApiErrorCode::ProviderUnavailable => "PROVIDER_UNAVAILABLE",
            ApiErrorCode::RetryableStorageFailure => "RETRYABLE_STORAGE_FAILURE",
            ApiErrorCode::PermanentRejection => "PERMANENT_REJECTION",
        }
    }

    /// Only these retry with backoff; everything else fails immediately and
    /// surfaces in health.
    pub fn is_retryable(&self) -> bool {
        matches!(
            self,
            ApiErrorCode::RateLimited
                | ApiErrorCode::ProviderUnavailable
                | ApiErrorCode::RetryableStorageFailure
        )
    }

    pub fn all() -> [ApiErrorCode; 10] {
        [
            ApiErrorCode::Malformed,
            ApiErrorCode::UnsupportedSchema,
            ApiErrorCode::AuthenticationFailed,
            ApiErrorCode::ScopeMismatch,
            ApiErrorCode::PermissionDenied,
            ApiErrorCode::Duplicate,
            ApiErrorCode::RateLimited,
            ApiErrorCode::ProviderUnavailable,
            ApiErrorCode::RetryableStorageFailure,
            ApiErrorCode::PermanentRejection,
        ]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransportErrorKind {
    Authentication,
    Permission,
    RateLimit,
    Unreachable,
    Server,
}

#[derive(Debug, Clone)]
pub struct TransportError {
    pub code: ApiErrorCode,
    pub kind: TransportErrorKind,
    pub detail: String,
    pub http_status: Option<u16>,
}

impl std::fmt::Display for TransportError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self.http_status {
            Some(status) => write!(f, "{} ({status}): {}", self.code.code(), self.detail),
            None => write!(f, "{}: {}", self.code.code(), self.detail),
        }
    }
}

/// Retry/backoff configuration.
#[derive(Debug, Clone)]
pub struct RetryConfig {
    pub initial_delay_millis: u64,
    pub max_delay_millis: u64,
    pub max_attempts: u32,
}

impl Default for RetryConfig {
    fn default() -> Self {
        Self {
            initial_delay_millis: 500,
            max_delay_millis: 30_000,
            max_attempts: 8,
        }
    }
}

/// Full-jitter exponential backoff delay for attempt `attempt` (0-based),
/// deterministic given `jitter` in [0,1) so tests stay reproducible.
pub fn backoff_delay(config: &RetryConfig, attempt: u32, jitter: f64) -> Duration {
    let exponential = config
        .initial_delay_millis
        .saturating_mul(1u64 << attempt.min(16));
    let capped = exponential.min(config.max_delay_millis);
    let jitter = jitter.clamp(0.0, 1.0);
    let millis = (capped as f64 * jitter).round() as u64;
    Duration::from_millis(millis.max(1))
}

/// Map an HTTP status (or absence of one) onto the closed error-code set.
pub fn classify_http_failure(status: Option<u16>, detail: &str) -> TransportError {
    match status {
        Some(401) | Some(403) if detail.contains("token") || detail.contains("credential") => {
            TransportError {
                code: ApiErrorCode::AuthenticationFailed,
                kind: TransportErrorKind::Authentication,
                detail: detail.to_owned(),
                http_status: status,
            }
        }
        Some(401) => TransportError {
            code: ApiErrorCode::AuthenticationFailed,
            kind: TransportErrorKind::Authentication,
            detail: detail.to_owned(),
            http_status: status,
        },
        Some(403) => TransportError {
            code: ApiErrorCode::PermissionDenied,
            kind: TransportErrorKind::Permission,
            detail: detail.to_owned(),
            http_status: status,
        },
        Some(409) => TransportError {
            code: ApiErrorCode::Duplicate,
            kind: TransportErrorKind::Server,
            detail: detail.to_owned(),
            http_status: status,
        },
        Some(422) | Some(400) => TransportError {
            code: ApiErrorCode::Malformed,
            kind: TransportErrorKind::Server,
            detail: detail.to_owned(),
            http_status: status,
        },
        Some(415) | Some(406) => TransportError {
            code: ApiErrorCode::UnsupportedSchema,
            kind: TransportErrorKind::Server,
            detail: detail.to_owned(),
            http_status: status,
        },
        Some(429) => TransportError {
            code: ApiErrorCode::RateLimited,
            kind: TransportErrorKind::RateLimit,
            detail: detail.to_owned(),
            http_status: status,
        },
        Some(500..=599) => TransportError {
            code: ApiErrorCode::RetryableStorageFailure,
            kind: TransportErrorKind::Server,
            detail: detail.to_owned(),
            http_status: status,
        },
        Some(_) => TransportError {
            code: ApiErrorCode::PermanentRejection,
            kind: TransportErrorKind::Server,
            detail: detail.to_owned(),
            http_status: status,
        },
        None => TransportError {
            code: ApiErrorCode::ProviderUnavailable,
            kind: TransportErrorKind::Unreachable,
            detail: detail.to_owned(),
            http_status: None,
        },
    }
}

/// The HTTP transport over `ureq` with a bearer service-principal token.
pub struct HttpTransport {
    base_url: String,
    bearer_token: String,
    agent: ureq::Agent,
    retry: RetryConfig,
}

impl HttpTransport {
    pub fn new(base_url: &str, bearer_token: &str, retry: RetryConfig) -> Self {
        Self {
            base_url: base_url.trim_end_matches('/').to_owned(),
            bearer_token: bearer_token.to_owned(),
            agent: ureq::AgentBuilder::new()
                .timeout_connect(Duration::from_secs(3))
                .timeout(Duration::from_secs(10))
                .redirects(0)
                .build(),
            retry: RetryConfig {
                initial_delay_millis: retry.initial_delay_millis.clamp(1, 30_000),
                max_delay_millis: retry.max_delay_millis.clamp(1, 30_000),
                max_attempts: retry.max_attempts.clamp(1, 8),
            },
        }
    }

    pub fn retry_config(&self) -> &RetryConfig {
        &self.retry
    }

    /// POST a JSON body; returns the response body on 2xx. Retries only
    /// retryable codes with jittered backoff.
    pub fn post_json(
        &self,
        path: &str,
        body: &serde_json::Value,
    ) -> Result<String, TransportError> {
        let secure = self.base_url.starts_with("https://")
            || self.base_url.starts_with("http://127.0.0.1:")
            || self.base_url.starts_with("http://localhost:")
            || self.base_url.starts_with("http://[::1]:");
        if !secure
            || self.base_url.contains(['@', '?', '#'])
            || !self.bearer_token.starts_with("ie_ns_v1.")
            || self.bearer_token.len() > 2048
            || !matches!(
                path,
                super::n1_profile::OBSERVATIONS_PATH | super::n1_profile::HEARTBEAT_PATH
            )
        {
            return Err(TransportError { code: ApiErrorCode::UnsupportedSchema,kind:TransportErrorKind::Permission,
                detail:"N1 requires explicit independent SERVICE transport profile; legacy routes are disabled".into(),http_status:None });
        }
        let url = format!("{}{}", self.base_url, path);
        let mut attempt = 0u32;
        loop {
            let response = self
                .agent
                .post(&url)
                .set("Authorization", &format!("Bearer {}", self.bearer_token))
                .set("Content-Type", "application/json")
                .send_json(body);
            match response {
                Ok(raw) => {
                    let mut text = String::new();
                    raw.into_reader()
                        .take(262145)
                        .read_to_string(&mut text)
                        .map_err(|error| TransportError {
                            code: ApiErrorCode::ProviderUnavailable,
                            kind: TransportErrorKind::Unreachable,
                            detail: error.to_string(),
                            http_status: None,
                        })?;
                    if text.len() > 262144 {
                        return Err(classify_http_failure(Some(400), "receipt exceeds bound"));
                    }
                    return Ok(text);
                }
                Err(ureq::Error::Status(status, raw)) => {
                    let mut bounded = Vec::new();
                    let _ = raw.into_reader().take(262145).read_to_end(&mut bounded);
                    let error = classify_http_failure(Some(status), "sensor request rejected");
                    if !error.code.is_retryable()
                        || attempt >= self.retry.max_attempts.saturating_sub(1)
                    {
                        return Err(error);
                    }
                    let delay = backoff_delay(&self.retry, attempt, jitter_for_attempt(attempt));
                    std::thread::sleep(delay);
                    attempt += 1;
                }
                Err(ureq::Error::Transport(transport)) => {
                    let error = classify_http_failure(None, &transport.to_string());
                    if attempt >= self.retry.max_attempts.saturating_sub(1) {
                        return Err(error);
                    }
                    let delay = backoff_delay(&self.retry, attempt, jitter_for_attempt(attempt));
                    std::thread::sleep(delay);
                    attempt += 1;
                }
            }
        }
    }
}

/// Deterministic per-attempt jitter in [0,1). Production callers may inject
/// randomness; the sensor uses a fixed schedule seed so behavior is
/// reproducible in tests and replay.
fn jitter_for_attempt(attempt: u32) -> f64 {
    // SplitMix64-style sequence, normalized. Deterministic and well spread.
    let mut x =
        0x9E3779B97F4A7C15u64.wrapping_add((attempt as u64).wrapping_mul(0xBF58476D1CE4E5B9));
    x ^= x >> 30;
    x = x.wrapping_mul(0xBF58476D1CE4E5B9);
    x ^= x >> 27;
    x = x.wrapping_mul(0x94D049BB133111EB);
    x ^= x >> 31;
    (x >> 11) as f64 / (1u64 << 53) as f64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_code_set_is_closed_at_ten() {
        assert_eq!(ApiErrorCode::all().len(), 10);
        let retryable: Vec<&str> = ApiErrorCode::all()
            .iter()
            .filter(|code| code.is_retryable())
            .map(|code| code.code())
            .collect();
        assert_eq!(
            retryable,
            vec![
                "RATE_LIMITED",
                "PROVIDER_UNAVAILABLE",
                "RETRYABLE_STORAGE_FAILURE"
            ]
        );
    }

    #[test]
    fn http_status_classification() {
        assert_eq!(
            classify_http_failure(Some(429), "slow down").code,
            ApiErrorCode::RateLimited
        );
        assert_eq!(
            classify_http_failure(Some(401), "bad token").code,
            ApiErrorCode::AuthenticationFailed
        );
        assert_eq!(
            classify_http_failure(Some(403), "no grant").code,
            ApiErrorCode::PermissionDenied
        );
        assert_eq!(
            classify_http_failure(Some(409), "already stored").code,
            ApiErrorCode::Duplicate
        );
        assert_eq!(
            classify_http_failure(Some(500), "db down").code,
            ApiErrorCode::RetryableStorageFailure
        );
        assert_eq!(
            classify_http_failure(Some(418), "teapot").code,
            ApiErrorCode::PermanentRejection
        );
        assert_eq!(
            classify_http_failure(None, "timeout").code,
            ApiErrorCode::ProviderUnavailable
        );
    }

    #[test]
    fn backoff_is_exponential_capped_and_jittered() {
        let config = RetryConfig {
            initial_delay_millis: 1000,
            max_delay_millis: 8000,
            max_attempts: 8,
        };
        let first = backoff_delay(&config, 0, 1.0).as_millis();
        let second = backoff_delay(&config, 1, 1.0).as_millis();
        let third = backoff_delay(&config, 2, 1.0).as_millis();
        assert_eq!((first, second, third), (1000, 2000, 4000));
        let at_cap = backoff_delay(&config, 10, 1.0).as_millis();
        assert_eq!(at_cap, 8000);
        // Zero jitter shortens but never exceeds the cap.
        assert!(backoff_delay(&config, 10, 0.0).as_millis() <= 8000);
        // Default (seeded) jitter stays within the cap.
        assert!(backoff_delay(&config, 5, jitter_for_attempt(5)).as_millis() <= 8000);
    }

    #[test]
    fn unreachable_is_retryable() {
        let error = classify_http_failure(None, "connection refused");
        assert!(error.code.is_retryable());
        assert_eq!(error.kind, TransportErrorKind::Unreachable);
    }
}
