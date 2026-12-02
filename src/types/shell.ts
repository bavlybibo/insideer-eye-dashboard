import type { RuntimeModuleHealth } from "@/platform/module-health/types";
import type { ShellProviderMode } from "@/services/provider-mode";
import type { NavigationCountState } from "@/types/navigation";
import type { ControlPlaneServiceSummary } from "@/types/provider";
import type { ControlPlaneContext, Environment } from "@/types/tenancy";

export type OperationalTruthState =
  | "live"
  | "stale"
  | "demo"
  | "unavailable"
  | "not-configured"
  | "error";

export type OperationalMetric<T> = {
  value: T | null;
  state: OperationalTruthState;
  observedAt?: string;
  source?: string;
  reason?: string;
};

export type ShellOperationalContext = {
  providerState: OperationalTruthState;
  providerLabel: string;
  observedAt?: string;
  currentFocus?: OperationalMetric<string>;
  confidence?: OperationalMetric<number>;
  freshness?: OperationalMetric<string>;
  evidenceCount?: OperationalMetric<number>;
};

export type ShellNotification = {
  id?: string;
  href?: string;
  title: string;
  detail: string;
  time: string;
  tone: "success" | "danger";
};

export type ShellProviderState = {
  id: "agent" | "device" | "identity";
  label: string;
  mode: ShellProviderMode;
  state: "demo" | "connected" | "awaiting-service" | "degraded";
  detail: string;
};

export type ShellData = {
  context: ControlPlaneContext;
  environments: Environment[];
  defaultEnvironmentId: string;
  notifications: ShellNotification[];
  attentionCount: number;
  serviceSummary: ControlPlaneServiceSummary;
  providerStates: ShellProviderState[];
  operationalContext: ShellOperationalContext;
  moduleHealth: RuntimeModuleHealth[];
  navigationCounts: Record<string, NavigationCountState>;
};
