import { z } from "zod";
import { getAgentControlPlaneConfig } from "@/lib/agents/config";
import { agentProviderIdentity } from "@/lib/agents/provider-profile";
import { sessionPresenceView } from "@/lib/agents/session-presence-view";

import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { agentApiError } from "@/lib/agents/http";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { agentRouteParamsSchema } from "@/schemas/agent-control-plane.schema";

const observationKinds = [
  "process_current",
  "process_history",
  "files",
  "network",
  "usb",
  "foreground",
  "clipboard",
  "registry",
  "session",
] as const;

const querySchema = z
  .object({
    kind: z.enum(observationKinds),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(10).max(100).default(50),
  })
  .strict();

const eventTypes: Record<Exclude<(typeof observationKinds)[number], "process_current">, string[]> = {
  process_history: ["process_start", "process_stop"],
  files: ["file_created", "file_modified", "file_copied", "file_moved", "file_deleted", "bulk_directory_copy"],
  network: ["network_connection", "network_listener"],
  usb: ["usb_connected", "usb_removed", "removable_storage_connected", "removable_storage_removed"],
  foreground: ["foreground_application_changed"],
  clipboard: ["clipboard_activity"],
  registry: ["registry_persistence_change"],
  session: [
    "session_logon",
    "session_logoff",
    "session_lock",
    "session_unlock",
    "session_console_connect",
    "session_console_disconnect",
    "session_remote_connect",
    "session_remote_disconnect",
    "session_created",
    "session_terminated",
    "session_state_changed",
  ],
};

const coverage = {
  process_current: {
    mode: "bounded_reconciliation",
    statement:
      "Current state is reconstructed from the latest observed event for each exact process entity, with PID fallback only when no entity ID was reported. It is not complete historical coverage.",
  },
  process_history: {
    mode: "event_history",
    statement:
      "Paged observed process lifecycle events. Gaps may exist when the native provider or reconciliation window was unavailable.",
  },
  files: {
    mode: "observed_events",
    statement:
      "Paged filesystem and removable-boundary history with explicit operation and truth classes. Foreground process is context only; FILE_OPEN and source-to-destination copy causality remain unavailable unless a provider proves them.",
  },
  network: {
    mode: "bounded_reconciliation",
    statement:
      "Paged process-attributed connection and listener metadata. This is not packet inspection or complete connection history.",
  },
  usb: {
    mode: "composite_provider",
    statement: "Paged physical-device and removable-storage observations. Device identifiers remain hashed.",
  },
  foreground: {
    mode: "session_provider",
    statement:
      "Process identity and focus timing only. Window titles, document names, URLs, screen content and keystrokes are not collected.",
  },
  clipboard: {
    mode: "metadata_only",
    statement:
      "Clipboard change, format and source-process metadata where available. Clipboard content is not collected.",
  },
  registry: {
    mode: "native_event",
    statement:
      "Persistence-sensitive registry mutation metadata from the manifested provider. Raw paths are hashed and arbitrary values are not collected.",
  },
  session: {
    mode: "native_event_reconciled",
    statement:
      "SCM session-change transitions reconciled against local WTS session state. Agent heartbeat status, process ownership and foreground samples are not used as presence evidence.",
  },
} as const;

export async function GET(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const auth = await authorizeApi("agents.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) {
    return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", {
      correlationId,
    });
  }

  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok) {
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  }

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    kind: url.searchParams.get("kind") ?? undefined,
    page: url.searchParams.get("page") ?? undefined,
    pageSize: url.searchParams.get("pageSize") ?? undefined,
  });
  if (!parsed.success) {
    return apiError("Observation query validation failed.", 422, parsed.error.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId,
    });
  }

  try {
    const controlPlaneRepository = getAgentControlPlaneRepository();
    const agent = await controlPlaneRepository.getAgent(auth.scope, route.data.agentId);
    if (!agent) {
      return apiError("Agent not found.", 404, undefined, "AGENT_NOT_FOUND", { scope: auth.scope, correlationId });
    }
    if (agent.os === "linux" && ["usb", "foreground", "clipboard", "registry"].includes(parsed.data.kind)) {
      return apiOk({ kind: parsed.data.kind, deviceId: agent.deviceId, providerIdentity: "LINUX_AGENT",
        availability: "NOT_SUPPORTED_BY_PROVIDER", coverage: { mode: "not_supported_by_provider", statement: "NOT_SUPPORTED_BY_PROVIDER: this Windows observation provider is unavailable for read-only Linux." },
        observationTruth: { temporalClass: "HISTORY", truthClass: "UNAVAILABLE", provider: "LINUX_AGENT" },
        events: [], total: 0, page: parsed.data.page, pageSize: parsed.data.pageSize,
      }, { scope: auth.scope, correlationId, source: "backend-core" });
    }
    const repository = getInsiderRiskRepository();
    const sessionHeartbeat =
      parsed.data.kind === "session"
        ? (await controlPlaneRepository.listHeartbeats(auth.scope, agent.id, 1))[0]
        : undefined;
    const sessionView = parsed.data.kind === "session"
      ? sessionPresenceView(agent, sessionHeartbeat, Date.now(), getAgentControlPlaneConfig().heartbeatHealthySeconds) : undefined;
    const currentSessions = sessionView?.sessions;
    const page =
      parsed.data.kind === "process_current"
        ? await repository.listCurrentProcessesForDevice(auth.scope, agent.deviceId, { ...parsed.data, platform: agent.os === "linux" ? "linux" : "windows" })
        : await repository.listTelemetryEventsForDevice(auth.scope, agent.deviceId, {
            ...parsed.data,
            eventTypes: eventTypes[parsed.data.kind],
          });
    return apiOk(
      {
        kind: parsed.data.kind,
        deviceId: agent.deviceId,
        providerIdentity: agentProviderIdentity(agent.os),
        coverage: agent.os === "linux" ? {
          mode: "bounded_provider_observation",
          statement: parsed.data.kind === "session" ? "Bounded linux_logind observed sessions. Partial, unavailable and stale provider truth do not prove that no session exists."
            : parsed.data.kind === "network" ? "AGENT_DERIVED local procfs socket history. Process links may be unavailable; not a network-wide sensor, packet capture or DPI."
            : parsed.data.kind === "process_current" ? "Bounded Linux current observations keyed by boot UUID, PID and decimal start ticks. No PID-only fallback."
            : "Bounded Linux provider observations; no lossless history or exact copy causality is claimed.",
        } : coverage[parsed.data.kind],
        observationTruth:
          parsed.data.kind === "process_current"
            ? {
                temporalClass: "CURRENT",
                truthClass: "INFERRED",
                provider: "latest_exact_process_event_reconciliation",
              }
            : { temporalClass: "HISTORY", truthClass: "OBSERVED", provider: "retained_normalized_telemetry" },
        ...(currentSessions
          ? {
              currentSnapshotTruth: {
                temporalClass: "CURRENT",
                truthClass: sessionView?.state === "OBSERVED" || sessionView?.state === "VALID_EMPTY"
                  ? agent.os === "linux" ? "OBSERVED" : "AUTHORITATIVE_CURRENT" : "UNAVAILABLE",
                provider: "heartbeat.sessionPresence",
                availability: sessionView?.state,
                label: sessionView?.label,
                providerState: sessionView?.providerState,
                coverage: sessionView?.coverage,
              },
            }
          : {}),
        ...(currentSessions ? { currentSessions } : {}),
        ...page,
      },
      { scope: auth.scope, correlationId, source: "backend-core" },
    );
  } catch (cause) {
    return agentApiError(cause, { scope: auth.scope, correlationId });
  }
}
