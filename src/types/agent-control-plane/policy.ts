import type {
  AgentIntegrityState,
  AgentRuntimeTruthState,
} from "@/types/agent-control-plane/common";

export type AgentPrivacyReceipt = {
  collected: string[];
  notCollected: string[];
  collectionReason: string;
  retentionClass: string;
  privacyClassification: "operational" | "sensitive";
  truthState: AgentRuntimeTruthState;
  source: string;
  integrityState: AgentIntegrityState;
  queueIntegrityHash?: string;
  lastIntegrityVerification?: string;
};

export type AgentRuleMode = "disabled" | "audit" | "warn" | "block";

export type PolicyAuthorityReceipt = {
  protocol: "policy-authority-bound-v1";
  receiptId: string;
  authorityVersion: "1.4";
  authorityBundleSha256: string;
  policySha256: string;
  audienceDeviceId: string;
  tenantId: string;
  organizationId: string;
  environmentId: string;
  issuedAt: string;
  expiresAt: string;
};

export type AgentPolicyDocument = {
  schemaVersion: "1.0";
  policyId: string;
  version: string;
  issuedAt: string;
  heartbeatIntervalSeconds: number;
  commandPollIntervalSeconds: number;
  eventBatch: { maximumEvents: number; maximumDelaySeconds: number };
  capabilities: {
    health: boolean;
    processActivity: boolean;
    dataMovement: boolean;
    networkAttribution: boolean;
    registryActivity: boolean;
    usbPortMonitoring: boolean;
    foregroundActivity: boolean;
    clipboardActivity: boolean;
    removableTransferCorrelation: boolean;
    sessionPresence: boolean;
    safeCommands: boolean;
  };
  privacy: {
    collectRawFileContent: false;
    collectScreenContent: false;
    collectKeystrokes: false;
    collectClipboardContent: false;
    collectMessageContent: false;
    hashFilePaths: true;
    hashUsbSerials: true;
    collectClipboardMetadata: boolean;
    collectForegroundApplicationName: boolean;
  };
  performance: {
    normalMode: boolean;
    allowBurstMode: boolean;
    burstModeMaximumSeconds: number;
    adaptiveSensorControl: boolean;
    normalLowPriorityDivisor: number;
    incidentLowPriorityDivisor: number;
    conserveLowPriorityDivisor: number;
    recoveryLowPriorityDivisor: number;
    highPriorityLatencyTargetMs: number;
  };
  risk: {
    ruleProfile: "conservative" | "balanced" | "sensitive";
    minimumAlertScore: number;
    enableExplainability: boolean;
    ruleOverrides: Record<string, boolean>;
    ruleModes: Record<string, AgentRuleMode>;
    allowBlockMode: boolean;
  };
  dashboardControls: {
    allowCollectSnapshot: boolean;
    allowRefreshPolicy: boolean;
    allowFlushEventQueue: boolean;
    allowRestartAgent: boolean;
    allowRunConnectionTest: boolean;
    allowTerminateProcess: boolean;
    allowLockWorkstation: boolean;
    allowRestrictUsbStorage: boolean;
    allowRestoreUsbStorage: boolean;
    allowIsolateNetwork: boolean;
    allowReleaseNetwork: boolean;
    allowTerminateProcessTree: boolean;
    allowQuarantineFile: boolean;
    allowRestoreQuarantinedFile: boolean;
    allowBlockFileHash: boolean;
    allowUnblockFileHash: boolean;
    allowIsolateProgramNetwork: boolean;
    allowReleaseProgramNetwork: boolean;
    allowCollectForensicPackage: boolean;
    allowSetRemovableReadOnly: boolean;
    allowRestoreRemovableWriteAccess: boolean;
    allowDisableUsbDevice: boolean;
    allowEnableUsbDevice: boolean;
    requireReason: boolean;
    maximumCommandTtlSeconds: number;
    humanApprovalRequiredForContainment: boolean;
  };
  deviceControls: {
    approvedUsbDeviceHashes: string[];
    observeUnknownUsbStorage: boolean;
    allowRemovableReadOnly: boolean;
    allowPerDeviceUsbControl: boolean;
    blockUnknownUsbStorage: boolean;
  };
  aiGovernance: {
    enabled: boolean;
    discoveryEnabled: boolean;
    defaultAction: "allow" | "audit" | "warn" | "block";
    appPolicies: Record<string, "allow" | "audit" | "warn" | "block">;
    webBlockProvider: string;
    collectPromptContent: false;
    collectUrlPath: false;
    collectPageContent: false;
    collectBrowserHistory: false;
  };
  sensitiveDataGuard: {
    enabled: boolean;
    defaultAction: "allow" | "audit" | "warn" | "block";
    classificationActions: Record<string, "allow" | "audit" | "warn" | "block">;
    activityActions: Record<string, "allow" | "audit" | "warn" | "block">;
    enforcementProvider: string;
    collectRawContent: false;
    collectClipboardContent: false;
    collectEmailBody: false;
    collectSubjectText: false;
    collectFullUrls: false;
  };
  endpointOperations: {
    enabled: boolean;
    mode: "observe" | "manage";
    patchRing: "observe" | "pilot" | "early" | "broad" | "manual";
    patchProvider: string;
    softwareProvider: string;
    autoInstallSecurityUpdates: boolean;
    autoInstallThirdPartyUpdates: boolean;
    autoReboot: boolean;
    requiredSoftwareIds: string[];
    prohibitedSoftwareIds: string[];
    allowSoftwareInstall: boolean;
    allowSoftwareUpdate: boolean;
    allowSoftwareUninstall: boolean;
    selfHealingAutomaticActions: boolean;
    selfHealingRules: Record<string, boolean>;
  };
  network: { approvedDomains: string[]; collectPacketContent: false };
  dataMovement: {
    extensions: string[];
    monitoredLocations: string[];
    collectFileContent: false;
  };
  authority?: PolicyAuthorityReceipt;
  etag: string;
};
