//! Provider quality construction. Quality is truthful: loss/restart counters
//! come from the runtime, coverage reflects the configured capture segments.

use crate::contracts::{CollectionMode, Coverage, ProviderState, Quality};

pub fn zeek_quality(
    provider: &str,
    provider_state: ProviderState,
    collection_mode: CollectionMode,
    loss_counter: u64,
    restart_counter: u64,
    observed_at: &str,
) -> Quality {
    Quality {
        provider_id: provider.to_owned(),
        provider_state,
        collection_mode,
        coverage: Coverage::Partial,
        coverage_scope: "configured_capture_interfaces".to_owned(),
        loss_counter,
        restart_counter,
        observed_at: observed_at.to_owned(),
    }
}
