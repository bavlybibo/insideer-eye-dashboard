import type {
  RemoteSupportAccessLevel,
  RemoteSupportPermissionRequest,
  RemoteSupportSession,
  RemoteSupportSessionState,
} from "@/types/support";

export const remoteSupportContendedStates: readonly RemoteSupportSessionState[] = [
  "requested",
  "waiting_for_consent",
  "active",
  "paused",
] as const;

export const remoteSupportTerminalStates: readonly RemoteSupportSessionState[] = [
  "ended",
  "declined",
  "expired",
  "failed",
] as const;

export type OperatorRemoteTransition = "request_control" | "request_elevation" | "end";
export type EmployeeRemoteTransition =
  | "allow_view"
  | "decline"
  | "allow_control"
  | "allow_elevation"
  | "pause"
  | "resume"
  | "end";

export type RemoteTransitionResult = {
  session: RemoteSupportSession;
  eventType: string;
  summary: string;
  idempotent: boolean;
};

export function isRemoteSupportTerminal(state: RemoteSupportSessionState) {
  return remoteSupportTerminalStates.includes(state);
}

function request(
  kind: RemoteSupportPermissionRequest["kind"],
  requestedLevel: RemoteSupportAccessLevel,
  reason: string,
  now: Date,
): RemoteSupportPermissionRequest {
  return {
    kind,
    requestedLevel,
    requestedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 120_000).toISOString(),
    reason,
    requiresEmployeeConsent: true,
  };
}

function effectiveAccess(session: RemoteSupportSession, nowMs: number) {
  const elevationExpired =
    session.accessLevel === "elevated" &&
    session.elevationExpiresAt !== undefined &&
    Date.parse(session.elevationExpiresAt) <= nowMs;
  if (!elevationExpired) return session;
  return {
    ...session,
    accessLevel: "control" as const,
    elevationExpiresAt: undefined,
    providerState:
      session.providerState === "elevated_active"
        ? "control_authorized_provider_refresh_required"
        : session.providerState,
  };
}

function samePendingKind(
  session: RemoteSupportSession,
  kind: RemoteSupportPermissionRequest["kind"],
  nowMs: number,
) {
  return session.pendingRequest?.kind === kind && Date.parse(session.pendingRequest.expiresAt) > nowMs;
}

export function applyOperatorRemoteTransition(
  raw: RemoteSupportSession,
  action: OperatorRemoteTransition,
  reason: string,
  now: Date,
): RemoteTransitionResult {
  const current = effectiveAccess(raw, now.getTime());

  if (action === "end") {
    if (isRemoteSupportTerminal(current.state)) {
      return {
        session: current,
        eventType: "session_ended_by_technician",
        summary: "Technician end request was already applied.",
        idempotent: true,
      };
    }
    return {
      session: {
        ...current,
        state: "ended",
        endedAt: now.toISOString(),
        pendingRequest: undefined,
        elevationExpiresAt: undefined,
      },
      eventType: "session_ended_by_technician",
      summary: "Technician ended the attended session.",
      idempotent: false,
    };
  }

  if (isRemoteSupportTerminal(current.state)) {
    throw new Error("A terminal remote-support session cannot accept a new authorization request.");
  }
  if (!["active", "paused"].includes(current.state)) {
    throw new Error("Remote-support upgrades require an employee-consented active or paused session.");
  }

  if (action === "request_control") {
    if (samePendingKind(current, "upgrade_control", now.getTime())) {
      return {
        session: current,
        eventType: "control_requested",
        summary: "Control authorization request is already pending employee consent.",
        idempotent: true,
      };
    }
    if (current.pendingRequest) throw new Error("Resolve the existing employee-consent request before requesting another access change.");
    if (current.accessLevel !== "view_only") throw new Error("Control can only be requested from view-only access.");
    if (!current.providerCapabilities?.includes("mouse_keyboard_control")) {
      throw new Error("The active endpoint provider has not reported mouse/keyboard control capability.");
    }
    return {
      session: { ...current, pendingRequest: request("upgrade_control", "control", reason, now) },
      eventType: "control_requested",
      summary: "Technician requested a control upgrade. Separate employee consent is required.",
      idempotent: false,
    };
  }

  if (samePendingKind(current, "elevation", now.getTime())) {
    return {
      session: current,
      eventType: "elevation_requested",
      summary: "JIT elevation authorization request is already pending employee consent.",
      idempotent: true,
    };
  }
  if (current.pendingRequest) throw new Error("Resolve the existing employee-consent request before requesting another access change.");
  if (current.accessLevel !== "control") throw new Error("JIT elevation can only be requested from control access.");
  if (!current.providerCapabilities?.includes("jit_elevation_broker")) {
    throw new Error("The active endpoint provider has not reported JIT elevation capability.");
  }
  return {
    session: { ...current, pendingRequest: request("elevation", "elevated", reason, now) },
    eventType: "elevation_requested",
    summary: "Technician requested bounded JIT elevation. Separate employee consent is required.",
    idempotent: false,
  };
}

export function applyEmployeeRemoteTransition(
  raw: RemoteSupportSession,
  action: EmployeeRemoteTransition,
  now: Date,
): RemoteTransitionResult {
  const current = effectiveAccess(raw, now.getTime());
  const observedAt = now.toISOString();

  if (action === "end") {
    if (isRemoteSupportTerminal(current.state)) {
      return { session: current, eventType: "employee_ended", summary: "Employee end request was already applied.", idempotent: true };
    }
    return {
      session: { ...current, state: "ended", endedAt: observedAt, pendingRequest: undefined, elevationExpiresAt: undefined },
      eventType: "employee_ended",
      summary: "Employee ended the attended session.",
      idempotent: false,
    };
  }

  if (action === "pause") {
    if (current.state === "paused") return { session: current, eventType: "employee_paused", summary: "Session is already paused.", idempotent: true };
    if (current.state !== "active") throw new Error("Only an active session can be paused.");
    return { session: { ...current, state: "paused", pausedAt: observedAt }, eventType: "employee_paused", summary: "Employee paused technician access.", idempotent: false };
  }

  if (action === "resume") {
    if (current.state === "active") return { session: current, eventType: "employee_resumed", summary: "Session is already active.", idempotent: true };
    if (current.state !== "paused") throw new Error("Only a paused session can be resumed.");
    return { session: { ...current, state: "active", pausedAt: undefined }, eventType: "employee_resumed", summary: "Employee resumed the attended session.", idempotent: false };
  }

  if (action === "decline") {
    if (!current.pendingRequest) {
      if (current.state === "declined" || current.startedAt) {
        return { session: current, eventType: "employee_declined", summary: "No employee-consent request remains pending.", idempotent: true };
      }
      throw new Error("There is no employee-consent request to decline.");
    }
    const next = current.startedAt
      ? { ...current, pendingRequest: undefined }
      : { ...current, state: "declined" as const, endedAt: observedAt, pendingRequest: undefined };
    return { session: next, eventType: "employee_declined", summary: "Employee declined the pending attended-support request.", idempotent: false };
  }

  if (isRemoteSupportTerminal(current.state)) throw new Error("A terminal remote-support session cannot accept employee consent.");

  if (action === "allow_view") {
    if (current.startedAt && current.accessLevel === "view_only" && !current.pendingRequest) {
      return { session: current, eventType: "employee_consented_view", summary: "View-only consent was already applied.", idempotent: true };
    }
    if (current.pendingRequest?.kind !== "start_view" || Date.parse(current.pendingRequest.expiresAt) <= now.getTime()) {
      throw new Error("View-only consent request is missing or expired.");
    }
    return {
      session: {
        ...current,
        state: "active",
        accessLevel: "view_only",
        consentedAt: observedAt,
        startedAt: current.startedAt ?? observedAt,
        pendingRequest: undefined,
      },
      eventType: "employee_consented_view",
      summary: "Employee explicitly consented to attended view-only access.",
      idempotent: false,
    };
  }

  if (action === "allow_control") {
    if (["control", "elevated"].includes(current.accessLevel) && !current.pendingRequest) {
      return { session: current, eventType: "employee_consented_control", summary: "Control consent was already applied.", idempotent: true };
    }
    if (
      current.accessLevel !== "view_only" ||
      current.pendingRequest?.kind !== "upgrade_control" ||
      Date.parse(current.pendingRequest.expiresAt) <= now.getTime()
    ) throw new Error("Control consent request is invalid or expired.");
    if (!current.providerCapabilities?.includes("mouse_keyboard_control")) {
      throw new Error("The endpoint provider no longer reports mouse/keyboard control capability.");
    }
    return {
      session: { ...current, state: current.state === "paused" ? "paused" : "active", accessLevel: "control", pendingRequest: undefined },
      eventType: "employee_consented_control",
      summary: "Employee explicitly consented to remote control.",
      idempotent: false,
    };
  }

  if (action !== "allow_elevation") throw new Error("Unsupported attended remote-support action.");

  if (current.accessLevel === "elevated" && current.elevationExpiresAt && Date.parse(current.elevationExpiresAt) > now.getTime() && !current.pendingRequest) {
    return { session: current, eventType: "employee_consented_elevation", summary: "JIT elevation consent was already applied.", idempotent: true };
  }
  if (
    current.accessLevel !== "control" ||
    current.pendingRequest?.kind !== "elevation" ||
    Date.parse(current.pendingRequest.expiresAt) <= now.getTime()
  ) throw new Error("Elevation consent request is invalid or expired.");
  if (!current.providerCapabilities?.includes("jit_elevation_broker")) {
    throw new Error("The endpoint provider no longer reports JIT elevation capability.");
  }
  return {
    session: {
      ...current,
      state: current.state === "paused" ? "paused" : "active",
      accessLevel: "elevated",
      elevationExpiresAt: new Date(now.getTime() + 10 * 60_000).toISOString(),
      pendingRequest: undefined,
    },
    eventType: "employee_consented_elevation",
    summary: "Employee explicitly consented to bounded JIT elevation.",
    idempotent: false,
  };
}
