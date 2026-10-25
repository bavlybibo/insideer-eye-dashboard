//! Timestamp normalization. Source timestamps (Zeek epoch seconds) are
//! converted to RFC3339 UTC with millisecond precision; `observedAt` keeps
//! the source event time even when late or skewed, never rewritten.

use chrono::{DateTime, SecondsFormat, Utc};

pub const MAX_FUTURE_SKEW_SECONDS: i64 = 300;

pub fn zeek_timestamp_to_rfc3339(seconds: f64) -> Result<String, String> {
    if !seconds.is_finite() || seconds.is_sign_negative() {
        return Err("Zeek timestamp must be a finite non-negative number".to_owned());
    }
    let millis = (seconds * 1_000.0).round() as i64;
    DateTime::<Utc>::from_timestamp_millis(millis)
        .map(|value| value.to_rfc3339_opts(SecondsFormat::Millis, true))
        .ok_or_else(|| "Zeek timestamp is outside the supported range".to_owned())
}

pub fn epoch_millis_to_rfc3339(millis: i64) -> Result<String, String> {
    DateTime::<Utc>::from_timestamp_millis(millis)
        .map(|value| value.to_rfc3339_opts(SecondsFormat::Millis, true))
        .ok_or_else(|| "timestamp is outside the supported range".to_owned())
}

pub fn rfc3339_to_epoch_millis(value: &str) -> Result<i64, String> {
    DateTime::parse_from_rfc3339(value)
        .map(|parsed| parsed.timestamp_millis())
        .map_err(|_| format!("value {value:?} is not RFC3339"))
}

pub fn now_rfc3339() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// Signed skew in whole seconds between ingest time and source-observed time.
/// Positive values mean the source clock is behind the sensor clock.
pub fn clock_skew_seconds(observed_at: &str, ingested_at: &str) -> Result<i64, String> {
    let observed = rfc3339_to_epoch_millis(observed_at)?;
    let ingested = rfc3339_to_epoch_millis(ingested_at)?;
    Ok((ingested - observed) / 1000)
}

/// A source timestamp is "future-skewed" when it sits further in the future
/// than the tolerated bound; the record keeps its timestamp but is marked.
pub fn is_future_skewed(observed_at: &str, ingested_at: &str) -> Result<bool, String> {
    let skew = clock_skew_seconds(observed_at, ingested_at)?;
    Ok(skew < -MAX_FUTURE_SKEW_SECONDS)
}

/// Deterministic ingest time for replay: keeps `observedAt` and `ingestedAt`
/// distinct while removing wall-clock dependence so two clean replays of the
/// same corpus produce byte-identical canonical records.
pub fn deterministic_ingest_at(observed_at: &str) -> Result<String, String> {
    let millis = rfc3339_to_epoch_millis(observed_at)? + 1_000;
    epoch_millis_to_rfc3339(millis)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_zeek_fixture_timestamp() {
        assert_eq!(
            zeek_timestamp_to_rfc3339(1_768_472_430.125).unwrap(),
            "2026-01-15T10:20:30.125Z"
        );
    }

    #[test]
    fn rejects_negative_and_non_finite() {
        assert!(zeek_timestamp_to_rfc3339(-1.0).is_err());
        assert!(zeek_timestamp_to_rfc3339(f64::NAN).is_err());
        assert!(zeek_timestamp_to_rfc3339(f64::INFINITY).is_err());
    }

    #[test]
    fn deterministic_ingest_lags_observed_by_one_second() {
        let ingest = deterministic_ingest_at("2026-01-15T10:20:30.125Z").unwrap();
        assert_eq!(ingest, "2026-01-15T10:20:31.125Z");
    }

    #[test]
    fn future_skew_detects_clock_drift() {
        assert!(is_future_skewed("2027-01-01T00:00:00.000Z", "2026-01-15T10:20:31.000Z").unwrap());
        assert!(!is_future_skewed("2026-01-15T10:20:29.000Z", "2026-01-15T10:20:31.000Z").unwrap());
    }
}
