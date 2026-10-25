export const cleanNetworkManifestSha256 = "baf81ecef2ff446b66682ac1413a1484ba3c6dbf80963df768b590a00ebe053b";
const prefix = "sensor-source/crates/insideer-network-sensor/";
export const addedNetworkSource = ["src/runtime/n1_profile.rs", "src/runtime/n1_delivery.rs", "tests/n1_delivery.rs"].map((file) => prefix + file);
export const changedNetworkSource = ["src/assets.rs", "src/correlation.rs", "src/runtime/mod.rs", "src/runtime/supervisor.rs", "src/runtime/transport.rs", "src/storage/atomic.rs", "src/storage/queue.rs", "src/live/orchestrator.rs", "tests/a2d61_schema.rs", "tests/contract_schemas.rs"].map((file) => prefix + file);
