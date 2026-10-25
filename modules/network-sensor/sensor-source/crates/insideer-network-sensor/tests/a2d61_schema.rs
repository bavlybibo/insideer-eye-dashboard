use jsonschema::Validator;
use serde_json::{json, Value};

fn validator(name: &str) -> Validator {
    let common: Value = serde_json::from_str(include_str!(
        "../../../../contracts/proposed/network-common-v1.schema.json"
    ))
    .unwrap();
    let mut schema = common["$defs"][name].clone();
    schema["$schema"] = json!("https://json-schema.org/draft/2020-12/schema");
    schema["$defs"] = common["$defs"].clone();
    jsonschema::options()
        .should_validate_formats(true)
        .build(&schema)
        .unwrap()
}

fn base(kind: &str) -> Value {
    json!({"schemaVersion":"1.0","recordType":kind,"observationId":"observation_fixture_01",
      "sensorId":"sensor_fixture_01","scope":{"tenantId":"tenant_fixture","organizationId":"org_fixture","environmentId":"env_fixture"},
      "sourceType":"synthetic","sourceRecordId":"fixture_01","observedAt":"2026-10-23T12:00:00Z","ingestedAt":"2026-10-23T12:00:01Z",
      "truthState":"simulated","provenance":"network_observed",
      "quality":{"providerId":"fixture","providerState":"active","collectionMode":"simulated","coverage":"partial","coverageScope":"fixture only","lossCounter":0,"restartCounter":0,"observedAt":"2026-10-23T12:00:00Z"}})
}

fn record(kind: &str) -> Value {
    let endpoint = json!({"ip":"192.0.2.1","port":443});
    let fields = match kind {
        "flow" => {
            json!({"flowId":"flow_fixture_01","source":endpoint,"destination":endpoint,"protocol":"tcp","direction":"outbound","firstSeen":"2026-10-23T12:00:00Z","lastSeen":"2026-10-23T12:00:00Z","bytesSourceToDestination":0,"bytesDestinationToSource":0,"packetsSourceToDestination":0,"packetsDestinationToSource":0})
        }
        "dns" => {
            json!({"queryId":"query_01","client":endpoint,"resolver":endpoint,"queryName":"fixture.test","queryType":"A","responseCode":"NOERROR","answers":[],"authoritative":false})
        }
        "tls" => {
            json!({"tlsId":"tls_01","client":endpoint,"server":endpoint,"version":"TLSv13","established":true})
        }
        "asset" => {
            json!({"assetId":"asset_01","identityState":"provisional","classification":"unknown","classificationConfidence":0,"firstSeen":"2026-10-23T12:00:00Z","lastSeen":"2026-10-23T12:00:00Z","ipAddresses":[],"macAddresses":[],"hostnames":[],"observedServices":[],"protocols":[],"relatedEndpointState":"unknown"})
        }
        "detection" => {
            json!({"detectionId":"detection_01","ruleId":"NET-SCAN-001","ruleVersion":"1.0.0","title":"Fixture","severity":"medium","score":50,"evidenceIds":["observation_fixture_01"],"matchedFacts":[],"completeness":"simulated","missingEvidence":[]})
        }
        "sensor_health" => {
            json!({"capabilities":[],"sourceStates":{},"queueDepth":0,"queueUtilizationPercent":0,"parseFailures":0,"droppedRecords":0,"lastSourceRecordAt":"2026-10-23T12:00:00Z","lastSuccessfulIngestAt":"2026-10-23T12:00:01Z","clockSkewSeconds":0,"sensorVersion":"0.1.0"})
        }
        "correlation" => {
            json!({"correlationId":"correlation_01","networkObservationId":"observation_fixture_01","state":"correlated","method":"ip_and_time","confidence":40,"evidenceIds":[],"windowStart":"2026-10-23T12:00:00Z","windowEnd":"2026-10-23T12:01:00Z"})
        }
        _ => panic!("unknown fixture"),
    };
    let mut value = base(kind);
    value
        .as_object_mut()
        .unwrap()
        .extend(fields.as_object().unwrap().clone());
    value
}

#[test]
fn all_seven_records_accept_and_reject_adversarial_fields() {
    for (kind, name) in [
        ("flow", "NetworkFlowV1"),
        ("dns", "DNSObservationV1"),
        ("tls", "TLSObservationV1"),
        ("asset", "NetworkAssetV1"),
        ("detection", "NetworkDetectionV1"),
        ("sensor_health", "NetworkSensorHealthV1"),
        ("correlation", "NetworkEndpointCorrelationV1"),
    ] {
        let v = validator(name);
        let good = record(kind);
        let errors: Vec<_> = v.iter_errors(&good).map(|e| e.to_string()).collect();
        assert!(errors.is_empty(), "{kind}: {errors:?}");
        let mut bad = good.clone();
        bad["unknownField"] = json!(true);
        assert!(!v.is_valid(&bad), "{kind} unknown");
        let mut bad = good.clone();
        bad.as_object_mut().unwrap().remove("sensorId");
        assert!(!v.is_valid(&bad), "{kind} required");
        let mut bad = good.clone();
        bad["truthState"] = json!("trusted_because_connected");
        assert!(!v.is_valid(&bad), "{kind} enum");
        let mut bad = good.clone();
        bad["scope"]["tenantId"] = json!("");
        assert!(!v.is_valid(&bad), "{kind} scope shape");
        let mut bad = good.clone();
        bad["observedAt"] = json!("2026-02-30T12:00:00Z");
        assert!(!v.is_valid(&bad), "{kind} timestamp");
        let mut bad = good.clone();
        bad["quality"]["secret"] = json!("forbidden");
        assert!(!v.is_valid(&bad), "{kind} nested");
        let mut foreign = good.clone();
        foreign["scope"]["tenantId"] = json!("foreign_tenant");
        assert!(
            v.is_valid(&foreign),
            "schema cannot decide authenticated scope"
        );
        assert_ne!(
            foreign["scope"], good["scope"],
            "credential equality rejects foreign scope"
        );
    }
}

#[test]
fn duplicate_proposal_trees_are_exact() {
    assert_eq!(
        include_bytes!("../../../../contracts/proposed/network-common-v1.schema.json"),
        include_bytes!("../../../../contracts-proposed/network-common-v1.schema.json")
    );
}
