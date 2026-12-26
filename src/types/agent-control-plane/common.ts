export const agentCapabilityIds = [
  "health",
  // Reported Linux provider metadata; acceptance does not establish native availability.
  "linux_persistence_activity_v1",
  "linux_local_rules_v2",
  "linux_sensitive_data_guard_metadata_v1",
  "linux_inotify_file_activity_v1",
  "linux_audit_behavior_v1",
  "linux_gnome_shell_metadata_v1",
  "linux_logind_lock_v1",
  "linux_hash_pidfd_response_v1",
  "linux_pidfd_response_v1",
  "linux_nftables_response_v1",
  "linux_usb_authorization_v1",
  "linux_nft_cgroup_socket_v1",
  "linux_usb_storage_driver_gate_v1",
  "linux_removable_block_policy_v1",
  "process_activity",
  "data_movement",
  "network_attribution",
  "registry_activity",
  "usb_port_monitoring",
  "foreground_activity",
  "clipboard_activity",
  "removable_transfer_correlation",
  "session_presence",
  "typed_containment_commands",
  "response_center",
  "process_tree_response",
  "file_quarantine",
  "hash_indicator_response",
  "selective_program_isolation",
  "forensic_collection",
  "removable_device_control",
  "enterprise_tamper_posture",
  "enterprise_update_rings",
  "enterprise_proxy_private_ca",
  "fleet_health",
  "performance_budgets",
  "adaptive_sensor_control_v1",
  "fleet_performance_reporting_v1",
  "device_health_v1",
  "app_health_resource_v1",
  "endpoint_operations_v1",
  "typed_self_healing_v1",
  "patch_provider_contract_v1",
  "software_provider_contract_v1",
  "signed_release_sbom",
  "software_inventory",
  "provider_cve_exposure",
  "hunting_schema_v1",
  "investigation_timeline",
  "causality_graph",
  "policy_triggered_evidence_snapshots",
  "safe_commands",
  "realtime_event_microbatch_v1",
  "realtime_command_wait_v1",
  "secure_support_channel",
  "attended_remote_view",
  "attended_remote_control",
  "jit_elevation",
] as const;

export type AgentCapabilityId = (typeof agentCapabilityIds)[number];

export const agentSensorStates = ["starting", "active", "degraded", "error", "disabled", "not_supported"] as const;

export type AgentSensorState = (typeof agentSensorStates)[number];

export const agentIntegrityStates = ["verified", "warning", "failed", "unknown"] as const;

export type AgentIntegrityState = (typeof agentIntegrityStates)[number];

export type AgentControlPlaneProviderMode = "api" | "postgres";

export type AgentRuntimeTruthState = "provider_observed" | "simulated" | "delayed" | "partial";

export type AgentSensorSnapshot = {
  id: AgentCapabilityId;
  state: AgentSensorState;
  lastObservedAt?: string;
  lastError?: string;
  fidelity?: "native_live" | "reconciliation" | "unavailable" | "starting" | string;
  quality?: AgentSensorQuality;
  supported: boolean;
};

export type AgentSensorCollectionMode =
  | "starting"
  | "native_event"
  | "native_wake_reconciled"
  | "reconciliation"
  | "filesystem_notify"
  | "session_bridge"
  | "polling_metadata"
  | "internal_runtime"
  | "composite"
  | "simulated"
  | "unavailable";

export type AgentSensorCoverage = "full" | "partial" | "unavailable" | "unknown";
export type AgentSensorLossTelemetry = "available" | "unavailable" | "not_applicable" | "unknown";

export type AgentSensorLoss = {
  edgeChannelDropped: number;
  nativeEventsLost: number;
  nativeRealtimeBuffersLost: number;
  nativeLogBuffersLost: number;
  nativeLossTelemetry: AgentSensorLossTelemetry;
  lastLossAt?: string;
};

export type AgentSensorProviderQuality = {
  providerId: string;
  provider: string;
  required: boolean;
  state: AgentSensorState;
  collectionMode: AgentSensorCollectionMode;
  coverage: AgentSensorCoverage;
  coverageScopeId: string;
  lastProviderAt?: string;
  lastEventAt?: string;
  lastStateTransitionAt?: string;
  providerGeneration: number;
  loss: AgentSensorLoss;
  droppedEvents: number;
  restartCount: number;
  detail?: string;
};

export type AgentSensorQuality = {
  schemaVersion: "1.0" | "1.1" | "1.2" | "1.3";
  provider: string;
  collectionMode: AgentSensorCollectionMode;
  coverage: AgentSensorCoverage;
  coverageScopeId: string;
  providers: AgentSensorProviderQuality[];
  lastProviderAt?: string;
  lastEventAt?: string;
  lastStateTransitionAt?: string;
  providerGeneration: number;
  loss: AgentSensorLoss;
  droppedEvents: number;
  restartCount: number;
  detail?: string;
};
