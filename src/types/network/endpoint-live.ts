import type { EntityScope } from "@/types/tenancy";

export type LiveNetworkPath = {
  sourceClass: "AGENT_DERIVED";
  providerId: string;
  sourceAgentId?: string;
  scope: EntityScope;
  receivedAt: string;
  truthState: string;
  id: string;
  destination: string;
  processName: string;
  pid?: number;
  userId?: string;
  deviceId?: string;
  hostname?: string;
  category?: string;
  approved?: boolean;
  localIp?: string;
  localPort?: number;
  remotePort?: number;
  port?: number;
  protocol?: string;
  direction?: string;
  addressScope?: string;
  state: "connection" | "listener";
  severity: string;
  observedAt: string;
};
