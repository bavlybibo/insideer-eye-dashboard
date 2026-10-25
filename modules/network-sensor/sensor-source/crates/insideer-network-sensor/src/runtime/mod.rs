pub mod health;
pub mod n1_delivery;
pub mod n1_profile;
pub mod queue;
pub mod supervisor;
pub mod transport;

/// Legacy v1 workers lack persisted generation and durable receipt binding.
/// They are deliberately unregistered; N1Delivery is the isolated foundation.
pub fn legacy_backend_registered() -> bool {
    false
}
