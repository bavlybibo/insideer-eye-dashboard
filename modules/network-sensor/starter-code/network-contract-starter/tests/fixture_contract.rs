use insideer_eye_network_contract_starter::{
    adapt_zeek_conn, AdapterContext, NetworkFlowV1, Scope, ZeekConnRecord,
};

#[test]
fn maps_zeek_conn_fixture_to_canonical_flow() {
    let source: ZeekConnRecord =
        serde_json::from_str(include_str!("../fixtures/zeek-conn.json")).unwrap();
    let expected: NetworkFlowV1 =
        serde_json::from_str(include_str!("../fixtures/network-flow-v1.json")).unwrap();
    let actual = adapt_zeek_conn(
        source,
        AdapterContext {
            scope: Scope {
                tenant_id: "tenant_fixture".to_owned(),
                organization_id: "organization_fixture".to_owned(),
                environment_id: "environment_fixture".to_owned(),
                site_id: Some("site_fixture".to_owned()),
                workspace_id: None,
            },
            sensor_id: "sensor_fixture_01".to_owned(),
            ingested_at: "2026-01-15T10:20:31.000Z".to_owned(),
            truth_state: "simulated".to_owned(),
        },
    )
    .unwrap();

    assert_eq!(actual, expected);
    assert_eq!(actual.direction, "unknown");
    assert_eq!(actual.provenance, "network_observed");
}

#[test]
fn rejects_invalid_zeek_timestamp() {
    let mut source: ZeekConnRecord =
        serde_json::from_str(include_str!("../fixtures/zeek-conn.json")).unwrap();
    source.ts = -1.0;
    let result = adapt_zeek_conn(
        source,
        AdapterContext {
            scope: Scope {
                tenant_id: "tenant_fixture".to_owned(),
                organization_id: "organization_fixture".to_owned(),
                environment_id: "environment_fixture".to_owned(),
                site_id: None,
                workspace_id: None,
            },
            sensor_id: "sensor_fixture_01".to_owned(),
            ingested_at: "2026-01-15T10:20:31.000Z".to_owned(),
            truth_state: "simulated".to_owned(),
        },
    );
    assert!(result.is_err());
}
