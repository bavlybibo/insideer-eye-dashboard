//! N1 static integration bridge. No watcher/capture/backend starts here.
//! Durable immutable batches, bounded replay and exact receipt acknowledgement.
use super::n1_profile::{TransportBatch, MAX_BODY_BYTES};
use crate::storage::queue::{DurableQueue, EnqueueError, OverflowPolicy, QueueConfig};
use serde::Deserialize;
use serde_json::Value;
use std::io;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Receipt {
    batch_id: String,
    received_at: String,
    dispositions: Vec<Disposition>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Disposition {
    observation_id: String,
    disposition: String,
}

pub struct N1Delivery {
    queue: DurableQueue,
    pub accepted_batches: u64,
    pub failed_attempts: u64,
}
impl N1Delivery {
    pub fn open(path: &Path, maximum_batches: usize, maximum_bytes: u64) -> io::Result<Self> {
        Ok(Self {
            queue: DurableQueue::open(
                path,
                QueueConfig {
                    max_items: maximum_batches,
                    max_bytes: maximum_bytes,
                    policy: OverflowPolicy::Backpressure,
                },
            )?,
            accepted_batches: 0,
            failed_attempts: 0,
        })
    }
    pub fn enqueue(&mut self, batch: &TransportBatch) -> Result<(), String> {
        batch.validate()?;
        batch.route()?;
        let bytes = serde_json::to_string(batch).map_err(|_| "batch serialization failed")?;
        if bytes.len() > MAX_BODY_BYTES {
            return Err("transport body exceeds bound".into());
        }
        self.queue.enqueue(&bytes).map_err(|e| match e {
            EnqueueError::Full => "durable queue full; retain upstream source".into(),
            EnqueueError::Io(_) => "durable spool unavailable; no enqueue success".into(),
        })
    }
    pub fn depth(&self) -> usize {
        self.queue.stats().depth
    }
    pub fn send_http(
        &mut self,
        stop: &AtomicBool,
        transport: &super::transport::HttpTransport,
    ) -> Result<bool, String> {
        self.send_next(stop, |path, body| {
            transport
                .post_json(path, body)
                .map_err(|_| "bounded SERVICE transport rejected delivery".into())
        })
    }
    pub fn send_next(
        &mut self,
        stop: &AtomicBool,
        mut send: impl FnMut(&str, &Value) -> Result<String, String>,
    ) -> Result<bool, String> {
        if stop.load(Ordering::SeqCst) {
            return Ok(false);
        }
        let lines = self
            .queue
            .drain(1)
            .map_err(|_| "spool is unavailable; no acknowledgement")?;
        let Some(line) = lines.first() else {
            return Ok(false);
        };
        let value: Value =
            serde_json::from_str(line).map_err(|_| "corrupt retained transport body")?;
        let batch: TransportBatch = serde_json::from_value(value.clone())
            .map_err(|_| "unknown retained transport profile")?;
        batch.validate()?;
        if serde_json::to_value(&batch).ok() != Some(value.clone()) {
            return Err("retained unknown fields cannot be discarded".into());
        }
        let route = batch.route()?;
        let response = match send(route, &value) {
            Ok(value) => value,
            Err(_) => {
                self.failed_attempts = self.failed_attempts.saturating_add(1);
                return Err("delivery failed; immutable batch remains retained".into());
            }
        };
        if response.len() > 262144 {
            return Err("receipt exceeds bound; retained".into());
        }
        let receipt: Receipt =
            serde_json::from_str(&response).map_err(|_| "invalid receipt; retained")?;
        let expected = batch.observation_ids()?;
        if receipt.batch_id != batch.envelope.batch_id
            || receipt.dispositions.len() != expected.len()
            || crate::normalization::time::rfc3339_to_epoch_millis(&receipt.received_at).is_err()
            || receipt
                .dispositions
                .iter()
                .zip(expected)
                .any(|(got, want)| {
                    got.observation_id != want
                        || !matches!(got.disposition.as_str(), "accepted" | "duplicate")
                })
        {
            self.failed_attempts = self.failed_attempts.saturating_add(1);
            return Err("receipt does not prove each persistence disposition; retained".into());
        }
        self.queue.acknowledge(1).map_err(|_| {
            "receipt valid but durable acknowledgement failed; retry original batch"
        })?;
        self.accepted_batches = self.accepted_batches.saturating_add(1);
        Ok(true)
    }
    /// Bounded drain: callers provide a transport with a bounded request timeout.
    /// No background retry or zero-delay loop exists in this bridge.
    pub fn drain_for_shutdown(
        &mut self,
        maximum_batches: usize,
        mut send: impl FnMut(&str, &Value) -> Result<String, String>,
    ) -> Result<usize, String> {
        if maximum_batches > 1000 {
            return Err("shutdown batch bound exceeded".into());
        }
        let mut completed = 0;
        let stop = AtomicBool::new(false);
        for _ in 0..maximum_batches {
            if !self.send_next(&stop, &mut send)? {
                break;
            }
            completed += 1;
        }
        Ok(completed)
    }
}
