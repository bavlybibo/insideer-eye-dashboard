//! INSIDEER EYE independent network sensor v0.1.
//!
//! PROPOSED domain implementation: Zeek conn/dns/ssl + PCAP-through-Zeek
//! replay adapters, canonical PROPOSED contracts v1, deterministic identity
//! and dedupe, passive asset discovery, a bounded four-rule detection pack,
//! durable bounded queue with retry, truthful health, and optional endpoint
//! correlation. This crate is not production authority and does not depend on
//! any endpoint Agent.

pub mod adapters;
pub mod assets;
pub mod config;
pub mod contracts;
pub mod correlation;
pub mod detection;
pub mod fixturegen;
pub mod live;
pub mod normalization;
pub mod pcap;
pub mod perf;
pub mod runtime;
pub mod selftest;
pub mod storage;

pub const SENSOR_VERSION: &str = env!("CARGO_PKG_VERSION");
