//! PCAP-through-Zeek replay (handoff §15: REQUIRED test adapter).
//!
//! Replay is deterministic by construction: Zeek's per-run random UIDs are
//! replaced with content-derived surrogates (SHA-256 over the record's
//! observable tuple), so two clean replays of the same capture through the
//! same pinned Zeek container produce byte-identical canonical records.
//!
//! The pinned container version is recorded in `packaging/zeek.version.txt`;
//! an unpinned or missing runtime fails closed instead of guessing.

use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::Command;

use super::zeek::{ZeekConnAdapter, ZeekDnsAdapter, ZeekSslAdapter};
use super::{AdapterContext, AdapterError, AdapterErrorCode, SourceAdapter};
use crate::contracts::CanonicalRecord;

/// Pinned Zeek container image. Must match `packaging/zeek.version.txt`.
pub const PINNED_ZEEK_IMAGE: &str = "zeek/zeek:6.0";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReplaySource {
    Conn,
    Dns,
    Ssl,
}

impl ReplaySource {}

/// Compute the deterministic surrogate UID for a replayed record: a stable
/// function of the observable tuple, never of Zeek's random UID.
#[allow(clippy::too_many_arguments)]
pub fn surrogate_uid(
    kind: &str,
    ts: f64,
    proto: &str,
    origin: &str,
    origin_port: u64,
    responder: &str,
    responder_port: u64,
    discriminator: &str,
) -> String {
    let content = format!(
        "{kind}\u{0}{ts:.3}\u{0}{proto}\u{0}{origin}\u{0}{origin_port}\u{0}{responder}\u{0}{responder_port}\u{0}{discriminator}"
    );
    let digest = crate::normalization::identity::sha256_hex(&[&content]);
    format!("R{}", &digest[..24])
}

/// Replace a Zeek log line's random `uid` with the deterministic surrogate and
/// re-emit the line. The record keeps every observed value; only the
/// non-deterministic producer-side identifier is normalized away.
pub fn determinize_uid(
    line: &str,
    kind: &str,
    discriminator: &str,
) -> Result<String, AdapterError> {
    let mut value: serde_json::Value = serde_json::from_str(line).map_err(|error| {
        AdapterError::new(
            AdapterErrorCode::MalformedJson,
            "pcap_replay",
            0,
            error.to_string(),
        )
    })?;
    let object = value.as_object_mut().ok_or_else(|| {
        AdapterError::new(
            AdapterErrorCode::MalformedJson,
            "pcap_replay",
            0,
            "log line is not an object",
        )
    })?;
    let ts = object
        .get("ts")
        .and_then(|field| field.as_f64())
        .unwrap_or(0.0);
    let proto = object
        .get("proto")
        .and_then(|field| field.as_str())
        .unwrap_or("-");
    let origin = object
        .get("id.orig_h")
        .and_then(|field| field.as_str())
        .unwrap_or("-");
    let origin_port = object
        .get("id.orig_p")
        .and_then(|field| field.as_u64())
        .unwrap_or(0);
    let responder = object
        .get("id.resp_h")
        .and_then(|field| field.as_str())
        .unwrap_or("-");
    let responder_port = object
        .get("id.resp_p")
        .and_then(|field| field.as_u64())
        .unwrap_or(0);
    let surrogate = surrogate_uid(
        kind,
        ts,
        proto,
        origin,
        origin_port,
        responder,
        responder_port,
        discriminator,
    );
    object.insert("uid".to_owned(), serde_json::Value::String(surrogate));
    serde_json::to_string(&value).map_err(|error| {
        AdapterError::new(
            AdapterErrorCode::MalformedJson,
            "pcap_replay",
            0,
            error.to_string(),
        )
    })
}

/// Replay one Zeek JSON log file produced by the pinned container, rewriting
/// UIDs deterministically, and adapt each line to a canonical record.
pub fn replay_zeek_log(
    log_path: &Path,
    source: ReplaySource,
    context: &AdapterContext,
) -> Result<Vec<Result<CanonicalRecord, AdapterError>>, AdapterError> {
    let file = std::fs::File::open(log_path).map_err(|error| {
        AdapterError::new(
            AdapterErrorCode::RuntimeUnavailable,
            "pcap_replay",
            0,
            format!("cannot open {}: {error}", log_path.display()),
        )
    })?;
    let reader = BufReader::new(file);
    let mut records = Vec::new();
    for (index, line) in reader.lines().enumerate() {
        let line_number = (index + 1) as u64;
        let line = line.map_err(|error| {
            AdapterError::new(
                AdapterErrorCode::MalformedJson,
                "pcap_replay",
                line_number,
                error.to_string(),
            )
        })?;
        if line.trim().is_empty() {
            continue;
        }
        if line.len() > context.max_line_bytes {
            records.push(Err(AdapterError::new(
                AdapterErrorCode::OversizedLine,
                "pcap_replay",
                line_number,
                format!("line exceeds {} bytes", context.max_line_bytes),
            )));
            continue;
        }
        let discriminator: String = match source {
            ReplaySource::Conn => "conn".to_owned(),
            ReplaySource::Dns => {
                // DNS carries many queries per connection; the transaction id
                // and query name separate them.
                let value: serde_json::Value = match serde_json::from_str(&line) {
                    Ok(value) => value,
                    Err(error) => {
                        records.push(Err(AdapterError::new(
                            AdapterErrorCode::MalformedJson,
                            "pcap_replay",
                            line_number,
                            error.to_string(),
                        )));
                        continue;
                    }
                };
                let trans = value
                    .get("trans_id")
                    .and_then(|field| field.as_i64())
                    .unwrap_or(0);
                let query = value
                    .get("query")
                    .and_then(|field| field.as_str())
                    .unwrap_or("-");
                format!("dns:{trans}:{query}")
            }
            ReplaySource::Ssl => "ssl".to_owned(),
        };
        let determinized = match determinize_uid(&line, "pcap-replay", &discriminator) {
            Ok(value) => value,
            Err(error) => {
                records.push(Err(error));
                continue;
            }
        };
        let result = match source {
            ReplaySource::Conn => ZeekConnAdapter.adapt_line(&determinized, line_number, context),
            ReplaySource::Dns => ZeekDnsAdapter.adapt_line(&determinized, line_number, context),
            ReplaySource::Ssl => ZeekSslAdapter.adapt_line(&determinized, line_number, context),
        };
        records.push(result);
    }
    Ok(records)
}

/// Run the pinned Zeek container over a PCAP and return the directory holding
/// the emitted JSON logs. `workdir` must already contain `capture.pcap`.
pub fn run_zeek_container(pcap_dir: &Path, image: &str) -> Result<PathBuf, AdapterError> {
    let pcap_path = pcap_dir.join("capture.pcap");
    if !pcap_path.exists() {
        return Err(AdapterError::new(
            AdapterErrorCode::RuntimeUnavailable,
            "pcap_replay",
            0,
            format!("capture not found: {}", pcap_path.display()),
        ));
    }
    if image != PINNED_ZEEK_IMAGE {
        return Err(AdapterError::new(
            AdapterErrorCode::UnsupportedSourceVersion,
            "pcap_replay",
            0,
            format!("Zeek image {image:?} is not the pinned {PINNED_ZEEK_IMAGE:?}"),
        ));
    }
    let status = Command::new("docker")
        .args([
            "run",
            "--rm",
            "-v",
            &format!(
                "{}:/data",
                pcap_dir
                    .canonicalize()
                    .map_err(|error| AdapterError::new(
                        AdapterErrorCode::RuntimeUnavailable,
                        "pcap_replay",
                        0,
                        error.to_string()
                    ))?
                    .display()
            ),
            "-w",
            "/data",
            image,
            "zeek",
            "-C",
            "-r",
            "/data/capture.pcap",
            "-e",
            "redef LogAscii::use_json=T;",
        ])
        .status()
        .map_err(|error| {
            AdapterError::new(
                AdapterErrorCode::RuntimeUnavailable,
                "pcap_replay",
                0,
                format!("docker unavailable: {error}"),
            )
        })?;
    if !status.success() {
        return Err(AdapterError::new(
            AdapterErrorCode::RuntimeUnavailable,
            "pcap_replay",
            0,
            format!("Zeek container exited with {status}"),
        ));
    }
    Ok(pcap_dir.to_path_buf())
}

/// Full replay: PCAP -> pinned Zeek container -> deterministic canonical
/// records from conn/dns/ssl logs.
pub fn replay_pcap(
    pcap_dir: &Path,
    image: &str,
    context: &AdapterContext,
) -> Result<Vec<Result<CanonicalRecord, AdapterError>>, AdapterError> {
    let log_dir = run_zeek_container(pcap_dir, image)?;
    let mut context = context.clone();
    context.source_type = crate::contracts::SourceType::PcapReplay;
    context.collection_mode = crate::contracts::CollectionMode::Replay;
    let mut all = Vec::new();
    for (log_name, source) in [
        ("conn.log", ReplaySource::Conn),
        ("dns.log", ReplaySource::Dns),
        ("ssl.log", ReplaySource::Ssl),
    ] {
        let path = log_dir.join(log_name);
        if !path.exists() {
            continue;
        }
        all.extend(replay_zeek_log(&path, source, &context)?);
    }
    Ok(all)
}

/// Ingest a directory of Zeek JSON logs (`conn.log`, `dns.log`, `ssl.log`,
/// or `*.conn.jsonl` style files) without a container. Used by `--ingest`.
pub fn ingest_zeek_dir(
    dir: &Path,
    context: &AdapterContext,
) -> Result<Vec<Result<CanonicalRecord, AdapterError>>, AdapterError> {
    let mut all = Vec::new();
    let mut entries: Vec<PathBuf> = std::fs::read_dir(dir)
        .map_err(|error| {
            AdapterError::new(
                AdapterErrorCode::RuntimeUnavailable,
                "zeek.ingest",
                0,
                format!("cannot read {}: {error}", dir.display()),
            )
        })?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| path.is_file())
        .collect();
    entries.sort();
    for path in entries {
        let file_name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default()
            .to_owned();
        let source = if file_name == "conn.log" || file_name.contains("conn") {
            ReplaySource::Conn
        } else if file_name == "dns.log" || file_name.contains("dns") {
            ReplaySource::Dns
        } else if file_name == "ssl.log" || file_name.contains("ssl") || file_name.contains("tls") {
            ReplaySource::Ssl
        } else {
            continue;
        };
        let file = std::fs::File::open(&path).map_err(|error| {
            AdapterError::new(
                AdapterErrorCode::RuntimeUnavailable,
                "zeek.ingest",
                0,
                format!("cannot open {}: {error}", path.display()),
            )
        })?;
        for (index, line) in BufReader::new(file).lines().enumerate() {
            let line_number = (index + 1) as u64;
            let line = match line {
                Ok(line) => line,
                Err(error) => {
                    all.push(Err(AdapterError::new(
                        AdapterErrorCode::MalformedJson,
                        "zeek.ingest",
                        line_number,
                        error.to_string(),
                    )));
                    continue;
                }
            };
            if line.trim().is_empty() {
                continue;
            }
            let result = match source {
                ReplaySource::Conn => ZeekConnAdapter.adapt_line(&line, line_number, context),
                ReplaySource::Dns => ZeekDnsAdapter.adapt_line(&line, line_number, context),
                ReplaySource::Ssl => ZeekSslAdapter.adapt_line(&line, line_number, context),
            };
            all.push(result);
        }
    }
    Ok(all)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn surrogate_uid_is_deterministic_and_content_bound() {
        let a = surrogate_uid(
            "pcap-replay",
            1_768_472_430.125,
            "tcp",
            "192.0.2.10",
            52144,
            "198.51.100.20",
            443,
            "conn",
        );
        let b = surrogate_uid(
            "pcap-replay",
            1_768_472_430.125,
            "tcp",
            "192.0.2.10",
            52144,
            "198.51.100.20",
            443,
            "conn",
        );
        assert_eq!(a, b);
        assert_eq!(a.len(), 25);
        assert!(a.starts_with('R'));
        let c = surrogate_uid(
            "pcap-replay",
            1_768_472_430.125,
            "tcp",
            "192.0.2.10",
            52145,
            "198.51.100.20",
            443,
            "conn",
        );
        assert_ne!(a, c);
    }

    #[test]
    fn determinize_uid_replaces_random_uid_only() {
        let line = r#"{"ts":1768472430.125,"uid":"CaU7xx2GAFJzfbEFBc","id.orig_h":"192.0.2.10","id.orig_p":52144,"id.resp_h":"198.51.100.20","id.resp_p":443,"proto":"tcp"}"#;
        let determinized = determinize_uid(line, "pcap-replay", "conn").unwrap();
        let value: serde_json::Value = serde_json::from_str(&determinized).unwrap();
        assert_eq!(value["id.orig_h"], "192.0.2.10");
        assert_ne!(value["uid"].as_str().unwrap(), "CaU7xx2GAFJzfbEFBc");
        assert!(value["uid"].as_str().unwrap().starts_with('R'));
        // Same tuple with a different random uid determinizes to the same value.
        let other = line.replace("CaU7xx2GAFJzfbEFBc", "ZzOtherRandomUid01");
        assert_eq!(
            determinize_uid(&other, "pcap-replay", "conn").unwrap(),
            determinized
        );
    }
}
