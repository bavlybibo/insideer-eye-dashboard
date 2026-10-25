use insideer_network_sensor::contracts::{CanonicalRecord, NetworkObservationEnvelopeV1};
use insideer_network_sensor::runtime::n1_delivery::N1Delivery;
use insideer_network_sensor::runtime::n1_profile::{digest, TransportBatch};
use serde_json::{json, Value};
use std::sync::atomic::AtomicBool;

fn batch() -> TransportBatch {
    let record: CanonicalRecord =
        serde_json::from_str(include_str!("../../../../fixtures/network-flow-v1.json")).unwrap();
    let envelope = NetworkObservationEnvelopeV1 {
        schema_version: "1.0".into(),
        batch_id: "fixture_batch_pending".into(),
        sensor_id: record.sensor_id().into(),
        scope: record.scope().clone(),
        generated_at: record.ingested_at().into(),
        observations: vec![record],
    };
    let epoch = format!(
        "replay:{}:zeek-metadata-v1",
        digest(&json!("immutable synthetic Zeek fixture"))
    );
    TransportBatch::prepare(envelope, &epoch, &[0], &[None]).unwrap()
}
fn dir() -> std::path::PathBuf {
    static SEQUENCE: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    std::env::temp_dir().join(format!(
        "insideer-n1-delivery-{}-{}",
        std::process::id(),
        SEQUENCE.fetch_add(1, std::sync::atomic::Ordering::SeqCst)
    ))
}
fn receipt(batch: &TransportBatch) -> String {
    json!({"batchId":batch.envelope.batch_id,"receivedAt":"2026-10-24T12:00:00Z","dispositions":batch.observation_ids().unwrap().iter().map(|id|json!({"observationId":id,"disposition":"accepted"})).collect::<Vec<_>>()}).to_string()
}

#[test]
fn profile_identity_and_generated_fixture_are_deterministic() {
    let batch = batch();
    batch.validate().unwrap();
    assert_eq!(
        batch.observation_ids().unwrap(),
        self::batch().observation_ids().unwrap()
    );
    let value = serde_json::to_value(&batch).unwrap();
    if let Some(path) = std::env::var_os("N1_PROFILE_FIXTURE_OUTPUT") {
        std::fs::write(&path, serde_json::to_vec_pretty(&value).unwrap()).unwrap();
        std::fs::write(
            std::path::Path::new(&path).with_extension("identities.json"),
            serde_json::to_vec_pretty(&batch.observation_ids().unwrap()).unwrap(),
        )
        .unwrap();
    }
    assert_eq!(value["identityVersion"], "network-observation-v2");
    assert_eq!(
        value["envelope"]["observations"][0]["truthState"],
        "simulated"
    );
}
#[test]
fn durable_retry_and_restart_preserve_exact_body_before_acknowledgement() {
    let directory = dir();
    let batch = batch();
    let mut delivery = N1Delivery::open(&directory, 10, 1024 * 1024).unwrap();
    delivery.enqueue(&batch).unwrap();
    let stop = AtomicBool::new(false);
    let mut first: Option<Value> = None;
    assert!(delivery
        .send_next(&stop, |_, body| {
            first = Some(body.clone());
            Err("synthetic offline".into())
        })
        .is_err());
    assert_eq!(delivery.depth(), 1);
    drop(delivery);
    let mut delivery = N1Delivery::open(&directory, 10, 1024 * 1024).unwrap();
    assert!(delivery
        .send_next(&stop, |path, body| {
            assert_eq!(path, "/api/network-sensor/v1/observations/batches");
            assert_eq!(Some(body), first.as_ref());
            Ok(receipt(&batch))
        })
        .unwrap());
    assert_eq!(delivery.depth(), 0);
    assert_eq!(delivery.accepted_batches, 1);
    drop(delivery);
    std::fs::remove_dir_all(directory).unwrap();
}
#[test]
fn http_success_without_matching_per_item_receipts_cannot_acknowledge() {
    let directory = dir();
    let batch = batch();
    let mut delivery = N1Delivery::open(&directory, 10, 1024 * 1024).unwrap();
    delivery.enqueue(&batch).unwrap();
    for response in ["{}".to_owned(),json!({"batchId":batch.envelope.batch_id,"receivedAt":"2026-10-24T12:00:00Z","dispositions":[]}).to_string(),receipt(&batch).replace("accepted","permanent_rejection"),receipt(&batch).replace("network-observation-v2_","wrong_identity_")]{
        assert!(delivery.send_next(&AtomicBool::new(false),|_,_|Ok(response.clone())).is_err());assert_eq!(delivery.depth(),1);
    }
    drop(delivery);
    std::fs::remove_dir_all(directory).unwrap();
}
#[test]
fn bounded_backpressure_stop_and_shutdown_never_drop_retained_records() {
    let directory = dir();
    let batch = batch();
    let mut delivery = N1Delivery::open(&directory, 1, 1024 * 1024).unwrap();
    delivery.enqueue(&batch).unwrap();
    assert!(delivery.enqueue(&batch).is_err());
    assert!(!delivery
        .send_next(&AtomicBool::new(true), |_, _| panic!(
            "stop must prevent transport"
        ))
        .unwrap());
    assert_eq!(delivery.depth(), 1);
    assert_eq!(
        delivery
            .drain_for_shutdown(0, |_, _| panic!("zero drain budget must not send"))
            .unwrap(),
        0
    );
    assert_eq!(
        delivery
            .drain_for_shutdown(1, |_, _| Ok(receipt(&batch)))
            .unwrap(),
        1
    );
    assert_eq!(delivery.depth(), 0);
    drop(delivery);
    std::fs::remove_dir_all(directory).unwrap();
}
#[test]
fn source_epoch_and_ordinal_are_required_not_runtime_instance_guesses() {
    let valid = batch();
    assert!(
        TransportBatch::prepare(valid.envelope.clone(), "runtime-guess", &[0], &[None]).is_err()
    );
    assert!(TransportBatch::prepare(
        valid.envelope.clone(),
        &valid.source_epoch_id,
        &[u64::MAX],
        &[None]
    )
    .is_err());
    let changed = TransportBatch::prepare(
        valid.envelope.clone(),
        &valid.source_epoch_id,
        &[1],
        &[None],
    )
    .unwrap();
    assert_ne!(
        valid.observation_ids().unwrap(),
        changed.observation_ids().unwrap()
    );
}

#[test]
fn actual_dashboard_fixture_receipt_is_consumed_only_after_exact_identity_validation() {
    let batch = batch();
    if let Some(path) = std::env::var_os("N1_DASHBOARD_RECEIPT_INPUT") {
        let response = std::fs::read_to_string(path).unwrap();
        let directory = dir();
        let mut delivery = N1Delivery::open(&directory, 2, 1024 * 1024).unwrap();
        delivery.enqueue(&batch).unwrap();
        assert!(delivery
            .send_next(&AtomicBool::new(false), |_, _| Ok(response.clone()))
            .unwrap());
        assert_eq!(delivery.depth(), 0);
        drop(delivery);
        std::fs::remove_dir_all(directory).unwrap();
    } else {
        assert_eq!(batch.observation_ids().unwrap().len(), 1);
    }
}

#[test]
fn legacy_worker_is_unregistered_and_legacy_http_namespace_is_rejected_before_traffic() {
    use insideer_network_sensor::runtime::transport::{ApiErrorCode, HttpTransport, RetryConfig};
    assert!(!insideer_network_sensor::runtime::legacy_backend_registered());
    let transport = HttpTransport::new(
        "http://127.0.0.1:9",
        "synthetic_invalid_credential",
        RetryConfig {
            initial_delay_millis: 0,
            max_delay_millis: 0,
            max_attempts: 0,
        },
    );
    assert_eq!(
        transport
            .post_json("/api/network/v1/observations/batch", &json!({}))
            .unwrap_err()
            .code,
        ApiErrorCode::UnsupportedSchema
    );
}
