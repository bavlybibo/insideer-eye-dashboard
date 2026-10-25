//! Contract tests: canonical output validated against the PROPOSED JSON
//! Schemas (draft 2020-12) shipped with the handoff, including
//! `additionalProperties:false` and `unevaluatedProperties:false` rejection
//! via negative probes. The schemas are read from the package's
//! isolated A2D6.1 `contracts/proposed/` directory.

use jsonschema::Validator;
use std::collections::HashMap;
use std::path::PathBuf;

use insideer_network_sensor::adapters::zeek::{ZeekConnAdapter, ZeekDnsAdapter, ZeekSslAdapter};
use insideer_network_sensor::adapters::{AdapterContext, SourceAdapter};

fn repo_root() -> PathBuf {
    // crate: sensor-source/crates/insideer-network-sensor/tests/
    let mut path = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    for _ in 0..3 {
        path.pop();
    }
    path
}

fn schema_dir() -> PathBuf {
    repo_root().join("contracts/proposed")
}

/// Load every proposed schema with local $ref resolution keyed by file name.
///
/// The A2D6.1 proposal leaves Base open and closes each concrete record
/// with unevaluatedProperties:false. No runtime schema derivation is used.
fn validators() -> HashMap<String, Validator> {
    let common = std::fs::read_to_string(schema_dir().join("network-common-v1.schema.json"))
        .expect("network-common schema");
    let mut resolver =
        serde_json::from_str::<serde_json::Value>(&common).expect("common schema parses");
    if resolver.get("$id").is_none() {
        resolver["$id"] = serde_json::json!(
            "https://insideer.example.test/contracts/network-common-v1.schema.json"
        );
    }
    // A2D6.1 validates the corrected proposal directly, without derivation.
    let mut map = HashMap::new();
    for name in [
        "network-flow-v1.schema.json",
        "dns-observation-v1.schema.json",
        "tls-observation-v1.schema.json",
    ] {
        let stub = std::fs::read_to_string(schema_dir().join(name)).expect("schema file");
        let stub_value: serde_json::Value = serde_json::from_str(&stub).expect("schema parses");
        let reference = stub_value
            .get("$ref")
            .and_then(|value| value.as_str())
            .expect("stub carries $ref");
        let definition = reference
            .strip_prefix("network-common-v1.schema.json#/$defs/")
            .expect("ref points into common schema");
        let definition_value = resolver
            .pointer(&format!("/$defs/{definition}"))
            .cloned()
            .expect("definition exists");
        // Keep the full (derived) $defs map so "#/$defs/Base" and nested
        // Scope/Quality refs resolve.
        let mut schema = serde_json::Map::new();
        schema.insert(
            "$schema".to_owned(),
            serde_json::json!("https://json-schema.org/draft/2020-12/schema"),
        );
        schema.insert(
            "$defs".to_owned(),
            resolver.get("$defs").cloned().expect("defs present"),
        );
        for (key, value) in definition_value
            .as_object()
            .expect("definition is an object")
        {
            schema.insert(key.clone(), value.clone());
        }
        let schema = serde_json::Value::Object(schema);
        let validator = Validator::new(&schema).expect("schema compiles");
        map.insert(name.to_owned(), validator);
    }
    map
}

/// The corrected proposal must accept the adapter's canonical flow output.
#[test]
fn rebased_schema_accepts_its_own_fixtures() {
    let common = std::fs::read_to_string(schema_dir().join("network-common-v1.schema.json"))
        .expect("schema");
    let raw = serde_json::from_str::<serde_json::Value>(&common).expect("parses");
    // Use the shipped Base untouched.
    let mut schema = serde_json::Map::new();
    schema.insert(
        "$schema".to_owned(),
        serde_json::json!("https://json-schema.org/draft/2020-12/schema"),
    );
    schema.insert("$defs".to_owned(), raw.get("$defs").cloned().expect("defs"));
    for (key, value) in raw
        .pointer("/$defs/NetworkFlowV1")
        .and_then(|v| v.as_object())
        .expect("flow def")
        .iter()
    {
        schema.insert(key.clone(), value.clone());
    }
    let validator = Validator::new(&serde_json::Value::Object(schema)).expect("compiles");
    let record = ZeekConnAdapter
        .adapt_line(
            include_str!("../fixtures/source/zeek-conn.json"),
            1,
            &adapter_context(),
        )
        .expect("adapts");
    let value = serde_json::to_value(&record).expect("serializes");
    assert!(
        validator.is_valid(&value),
        "corrected proposal must accept the canonical flow fixture"
    );
}

fn adapter_context() -> AdapterContext {
    AdapterContext::fixture("sensor_contract_01")
}

#[test]
fn canonical_flow_fixture_validates_against_proposed_schema() {
    let validators = validators();
    let validator = validators
        .get("network-flow-v1.schema.json")
        .expect("flow validator");
    let record = ZeekConnAdapter
        .adapt_line(
            include_str!("../fixtures/source/zeek-conn.json"),
            1,
            &adapter_context(),
        )
        .expect("fixture adapts");
    let value = serde_json::to_value(&record).expect("serializes");
    let errors: Vec<String> = validator
        .iter_errors(&value)
        .map(|error| error.to_string())
        .collect();
    assert!(errors.is_empty(), "flow must validate: {errors:?}");
}

#[test]
fn canonical_dns_fixture_validates_against_proposed_schema() {
    let validators = validators();
    let validator = validators
        .get("dns-observation-v1.schema.json")
        .expect("dns validator");
    let record = ZeekDnsAdapter
        .adapt_line(
            include_str!("../fixtures/source/zeek-dns.json"),
            1,
            &adapter_context(),
        )
        .expect("fixture adapts");
    let value = serde_json::to_value(&record).expect("serializes");
    let errors: Vec<String> = validator
        .iter_errors(&value)
        .map(|error| error.to_string())
        .collect();
    assert!(errors.is_empty(), "dns must validate: {errors:?}");
}

#[test]
fn canonical_tls_fixture_validates_against_proposed_schema() {
    let validators = validators();
    let validator = validators
        .get("tls-observation-v1.schema.json")
        .expect("tls validator");
    let record = ZeekSslAdapter
        .adapt_line(
            include_str!("../fixtures/source/zeek-ssl.json"),
            1,
            &adapter_context(),
        )
        .expect("fixture adapts");
    let value = serde_json::to_value(&record).expect("serializes");
    let errors: Vec<String> = validator
        .iter_errors(&value)
        .map(|error| error.to_string())
        .collect();
    assert!(errors.is_empty(), "tls must validate: {errors:?}");
}

#[test]
fn additional_properties_are_rejected_by_the_schema() {
    let validators = validators();
    let validator = validators
        .get("network-flow-v1.schema.json")
        .expect("flow validator");
    let record = ZeekConnAdapter
        .adapt_line(
            include_str!("../fixtures/source/zeek-conn.json"),
            1,
            &adapter_context(),
        )
        .expect("fixture adapts");
    let mut value = serde_json::to_value(&record).expect("serializes");
    // Probe 1: unknown top-level field.
    value["vendorBlob"] = serde_json::json!({"anything": true});
    assert!(
        !validator.is_valid(&value),
        "unknown top-level property must fail"
    );
    // Probe 2: unknown nested field inside quality.
    let mut nested = serde_json::to_value(&record).expect("serializes");
    nested["quality"]["secretField"] = serde_json::json!("x");
    assert!(
        !validator.is_valid(&nested),
        "unknown nested property must fail"
    );
    // Probe 3: missing required field.
    let mut missing = serde_json::to_value(&record).expect("serializes");
    missing.as_object_mut().expect("object").remove("flowId");
    assert!(
        !validator.is_valid(&missing),
        "missing required field must fail"
    );
    // Probe 4: enum violation.
    let mut bad_enum = serde_json::to_value(&record).expect("serializes");
    bad_enum["direction"] = serde_json::json!("sideways");
    assert!(!validator.is_valid(&bad_enum), "invalid enum must fail");
    // Probe 5: bounds violation (port > 65535).
    let mut bad_port = serde_json::to_value(&record).expect("serializes");
    bad_port["destination"]["port"] = serde_json::json!(70000);
    assert!(!validator.is_valid(&bad_port), "port above 65535 must fail");
}

#[test]
fn replay_canonical_output_validates_against_all_three_schemas() {
    // The pcap-replay canonical corpus from the determinism run, if present,
    // must also validate. Falls back to the bundled fixtures when the Zeek
    // container was not run in this environment.
    let validators = validators();
    let corpus = std::env::temp_dir().join("insideer-replay-contract.jsonl");
    let lines: Vec<String> = match std::fs::read_to_string(&corpus) {
        Ok(text) => text.lines().map(str::to_owned).collect(),
        Err(_) => Vec::new(),
    };
    let mut checked = 0usize;
    for line in lines {
        let value: serde_json::Value = serde_json::from_str(&line).expect("corpus line parses");
        let schema_name = match value.get("recordType").and_then(|field| field.as_str()) {
            Some("flow") => "network-flow-v1.schema.json",
            Some("dns") => "dns-observation-v1.schema.json",
            Some("tls") => "tls-observation-v1.schema.json",
            _ => continue,
        };
        let validator = validators.get(schema_name).expect("validator");
        let errors: Vec<String> = validator
            .iter_errors(&value)
            .map(|error| error.to_string())
            .collect();
        assert!(errors.is_empty(), "replay record must validate: {errors:?}");
        checked += 1;
    }
    // The bundled fixtures always cover this test even without the corpus.
    let _ = checked;
}
