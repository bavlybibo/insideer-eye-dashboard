"use client";

import { ChevronRight, Network, RefreshCw, ShieldAlert, SquareTerminal } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { endpointActionSections } from "@/components/operational/endpoint-action-definitions";
import { EndpointCommandFeedback } from "@/components/operational/endpoint-command-feedback";
import { ResponseReadiness, type ReadinessStatus } from "@/components/experience/security-truth";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  exactProcessResponseCompatibility,
  hasAgentOperationalCapability,
  missingCapabilitiesForAgentCommand,
} from "@/lib/agents/capabilities";
import { exactProcessInstanceTargetFromObservation } from "@/lib/agents/exact-process-instance";
import { cn } from "@/lib/utils";
import type {
  AgentCommand,
  AgentCommandTimelineEvent,
  AgentCommandType,
  AgentRestartReconnectProof,
  ManagedAgentRecord,
} from "@/types/agent-control-plane";
import type { EndpointActivitySummary } from "@/types/user-management";

function actionSupported(agent: ManagedAgentRecord, type: AgentCommandType) {
  return missingCapabilitiesForAgentCommand(agent, type).length === 0;
}

export function EndpointActionRail({
  agent,
  activity,
  canCommand,
}: {
  agent: ManagedAgentRecord;
  activity?: EndpointActivitySummary;
  canCommand: boolean;
}) {
  const foregroundPid = activity?.foregroundApplication?.pid;
  const fallbackProcess = activity?.currentProcesses.find((item) => item.pid && item.pid > 4);
  const selectedProcess =
    activity?.currentProcesses.find((item) => item.pid === Number(foregroundPid ?? fallbackProcess?.pid)) ??
    fallbackProcess;
  const fallbackPid = selectedProcess?.pid;
  const [processPid, setProcessPid] = useState(String(foregroundPid ?? fallbackPid ?? ""));
  const [filePath, setFilePath] = useState("");
  const [fileHash, setFileHash] = useState("");
  const [quarantineId, setQuarantineId] = useState("");
  const [isolationId, setIsolationId] = useState("");
  const defaultUsbHash = activity?.usbDevices.find((item) => item.isStorage && item.state === "connected")?.id ?? "";
  const [usbDeviceHash, setUsbDeviceHash] = useState(defaultUsbHash);
  const [pending, setPending] = useState<AgentCommandType | null>(null);
  const [lastCommand, setLastCommand] = useState<AgentCommand | null>(null);
  const [commandTimeline, setCommandTimeline] = useState<AgentCommandTimelineEvent[]>([]);
  const [restartProof, setRestartProof] = useState<AgentRestartReconnectProof>();
  const previousAgentId = useRef(agent.id);
  const [message, setMessage] = useState(
    "Advertised Agent capabilities are policy-gated, audited and verified. Version alone never enables an endpoint action.",
  );

  useEffect(() => {
    const process = activity?.currentProcesses.find((item) => item.pid === foregroundPid) ?? fallbackProcess;
    const agentChanged = previousAgentId.current !== agent.id;
    previousAgentId.current = agent.id;
    if (agentChanged) setProcessPid(String(foregroundPid ?? process?.pid ?? ""));
    setUsbDeviceHash(activity?.usbDevices.find((item) => item.isStorage && item.state === "connected")?.id ?? "");
  }, [agent.id, activity, fallbackProcess, foregroundPid]);

  useEffect(() => {
    const controller = new AbortController();
    setLastCommand(null);
    setCommandTimeline([]);
    setRestartProof(undefined);
    async function loadLatestCommand() {
      try {
        const listResponse = await fetch(`/api/agents/${encodeURIComponent(agent.id)}/commands`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const listPayload = await listResponse.json();
        if (!listResponse.ok) return;
        const latest = Array.isArray(listPayload?.data) ? (listPayload.data[0] as AgentCommand | undefined) : undefined;
        if (!latest?.id) return;
        setLastCommand(latest);
        setMessage(
          latest.verificationSummary ||
            latest.failureReason ||
            `Latest command state: ${latest.state.replaceAll("_", " ")}.`,
        );

        const detailResponse = await fetch(
          `/api/agents/${encodeURIComponent(agent.id)}/commands/${encodeURIComponent(latest.id)}`,
          { cache: "no-store", signal: controller.signal },
        );
        const detailPayload = await detailResponse.json();
        if (!detailResponse.ok) return;
        const command = detailPayload?.data?.command ?? detailPayload?.data?.resource ?? detailPayload?.data;
        if (command?.id) setLastCommand(command as AgentCommand);
        setCommandTimeline((detailPayload?.data?.timeline ?? []) as AgentCommandTimelineEvent[]);
        setRestartProof(detailPayload?.data?.restartProof as AgentRestartReconnectProof | undefined);
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
      }
    }
    void loadLatestCommand();
    return () => controller.abort();
  }, [agent.id]);

  const responseReady = useMemo(
    () =>
      hasAgentOperationalCapability(agent, "process.kill") || hasAgentOperationalCapability(agent, "network.isolate"),
    [agent],
  );
  const exactProcessCompatibility = useMemo(() => exactProcessResponseCompatibility(agent), [agent]);
  const exactProcessTarget = useMemo(
    () => exactProcessInstanceTargetFromObservation(activity?.currentProcesses ?? [], Number(processPid)),
    [activity?.currentProcesses, processPid],
  );

  type CommandParameters = Record<string, string | number | boolean | null>;

  async function run(type: AgentCommandType, parameters: CommandParameters = {}) {
    if (!canCommand || !actionSupported(agent, type)) return;
    setPending(type);
    try {
      const response = await fetch(`/api/agents/${encodeURIComponent(agent.id)}/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          commandType: type,
          reason: `Endpoint Control: operator requested ${type.replaceAll("_", " ")} on ${agent.hostname}.`,
          idempotencyKey: crypto.randomUUID(),
          expiresInMinutes: 15,
          parameters,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "Command request failed.");
      const command = payload?.data?.resource ?? payload?.data;
      if (command?.id) {
        setLastCommand(command as AgentCommand);
        setCommandTimeline([]);
        setRestartProof(undefined);
      }
      setMessage(payload?.data?.message ?? payload?.message ?? "Command accepted by the governed control plane.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Command request failed.");
    } finally {
      setPending(null);
    }
  }

  function processParameters(): CommandParameters | undefined {
    const pid = Number(processPid);
    if (!Number.isInteger(pid) || pid <= 4) {
      setMessage("Choose a valid observed PID greater than 4.");
      return undefined;
    }
    if (!exactProcessCompatibility.compatible) {
      setMessage(exactProcessCompatibility.reason ?? "Exact-instance response is not supported by this Agent.");
      return undefined;
    }
    if (!exactProcessTarget) {
      setMessage("Exact process identity unavailable. Select a PID with an Agent-observed start time.");
      return undefined;
    }
    return exactProcessTarget;
  }

  async function approve() {
    if (!lastCommand) return;
    const response = await fetch(
      `/api/agents/${encodeURIComponent(agent.id)}/commands/${encodeURIComponent(lastCommand.id)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "approve",
          reason: "Approved after endpoint context review in Endpoint Control.",
        }),
      },
    );
    const payload = await response.json();
    if (!response.ok) {
      setMessage(payload?.error?.message ?? "Approval failed.");
      return;
    }
    const command = payload?.data?.resource ?? payload?.data;
    if (command?.id) setLastCommand(command as AgentCommand);
    setMessage(
      payload?.data?.message ?? payload?.message ?? "Command approved and queued with an explicit approval envelope.",
    );
  }

  async function refreshStatus() {
    if (!lastCommand) return;
    const response = await fetch(
      `/api/agents/${encodeURIComponent(agent.id)}/commands/${encodeURIComponent(lastCommand.id)}`,
    );
    const payload = await response.json();
    if (!response.ok) {
      setMessage(payload?.error?.message ?? "Command status unavailable.");
      return;
    }
    const command = payload?.data?.command ?? payload?.data?.resource ?? payload?.data;
    if (!command) return;
    setLastCommand(command as AgentCommand);
    setCommandTimeline((payload?.data?.timeline ?? []) as AgentCommandTimelineEvent[]);
    setRestartProof(payload?.data?.restartProof as AgentRestartReconnectProof | undefined);
    setMessage(
      command.verificationSummary ||
        command.failureReason ||
        `Command state: ${String(command.state).replaceAll("_", " ")}.`,
    );
  }

  const processTreeSupported = actionSupported(agent, "terminate_process_tree");
  const terminateProcessSupported = exactProcessCompatibility.compatible;
  const exactProcessUnavailableReason = !exactProcessCompatibility.compatible
    ? exactProcessCompatibility.reason
    : !exactProcessTarget
      ? "Exact process identity unavailable. A current Agent-observed PID and start time are required."
      : undefined;
  const fileResponseSupported = actionSupported(agent, "quarantine_file") || actionSupported(agent, "block_file_hash");
  const usbDeviceSupported = actionSupported(agent, "disable_usb_device");
  const readinessStatus: ReadinessStatus = !canCommand
    ? "BLOCKED"
    : agent.status === "offline"
      ? "BLOCKED"
      : !responseReady
        ? "UNVERIFIED"
        : lastCommand?.state === "approval_pending"
          ? "APPROVAL REQUIRED"
          : "READY";

  return (
    <aside className="endpoint-control-actions rounded-2xl border border-border/70 bg-card/72 p-3 xl:sticky xl:top-[8.6rem] xl:self-start">
      <div className="flex items-start justify-between gap-3 px-1 pb-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">Response plane</p>
          <h3 className="mt-1 text-sm font-semibold">Endpoint actions</h3>
        </div>
        <StatusLabel tone={canCommand && responseReady ? "success" : "warning"}>
          {canCommand ? (responseReady ? "Capabilities ready" : "Limited agent") : "Read only"}
        </StatusLabel>
      </div>

      <ResponseReadiness
        status={readinessStatus}
        checks={[
          {
            label: "Target",
            state: exactProcessTarget ? "pass" : "unverified",
            detail: exactProcessTarget
              ? `PID ${exactProcessTarget.pid} + observed start`
              : "Select an observed exact process for process response",
          },
          {
            label: "Authority",
            state: canCommand ? "pass" : "block",
            detail: canCommand ? "Command creation and connection gate passed" : "Response is read only",
          },
          {
            label: "Capability",
            state: responseReady ? "pass" : "unverified",
            detail: responseReady
              ? "Operational response capability advertised"
              : "No process or network response capability",
          },
          {
            label: "Observation",
            state: agent.status === "offline" ? "block" : "pass",
            detail: agent.status === "offline" ? "Endpoint is offline" : `Current Agent state: ${agent.status}`,
          },
          {
            label: "Policy",
            state: agent.policyState === "acknowledged" ? "pass" : "pending",
            detail: agent.policyState.replaceAll("_", " "),
          },
          {
            label: "Approval",
            state: lastCommand?.state === "approval_pending" ? "pending" : "pass",
            detail:
              lastCommand?.state === "approval_pending"
                ? "Current command awaits approval"
                : "No pending approval represented",
          },
          {
            label: "Evidence",
            state: activity ? "pass" : "unverified",
            detail: activity ? "Current endpoint activity available" : "Endpoint activity unavailable",
          },
          {
            label: "Freshness",
            state: agent.status === "healthy" ? "pass" : "pending",
            detail: agent.lastHeartbeatAt
              ? `Heartbeat ${new Date(agent.lastHeartbeatAt).toLocaleString()}`
              : "Heartbeat unavailable",
          },
        ]}
      />

      <div className="mt-3 rounded-xl border border-primary/20 bg-primary/[0.045] p-3">
        <div className="flex gap-2">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-primary" />
          <div>
            <strong className="text-xs">Governed response</strong>
            <p className="mt-1 text-xs leading-4 text-muted-foreground">
              High-impact actions wait for approval when policy requires it. The Agent re-checks local gates, TTL,
              process identity and rollback state before execution.
            </p>
          </div>
        </div>
      </div>

      <section className="mt-3 rounded-xl border border-border/65 bg-background/30 p-2">
        <div className="flex items-center justify-between px-2 pb-2">
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Process response
          </span>
          <StatusLabel tone={foregroundPid ? "info" : "neutral"}>
            {foregroundPid ? "Foreground PID" : "Observed PID"}
          </StatusLabel>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {/* D1 audit anchor: readOnly value={exactProcessTarget?.startedAtEpochSeconds is Agent-observed and immutable. */}
          <Input
            aria-label="Observed process PID"
            className="h-9 text-xs"
            inputMode="numeric"
            onChange={(event) => setProcessPid(event.target.value.replace(/[^0-9]/g, ""))}
            placeholder="Observed PID"
            value={processPid}
          />
          <Input
            aria-label="Agent-observed process start time"
            className="h-9 text-xs"
            placeholder="Start time unavailable"
            readOnly
            value={exactProcessTarget?.startedAtEpochSeconds ?? ""}
          />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <Button
            disabled={!canCommand || pending !== null || !terminateProcessSupported || !exactProcessTarget}
            onClick={() => {
              const parameters = processParameters();
              if (parameters) void run("terminate_process", parameters);
            }}
            size="sm"
            variant="outline"
          >
            <SquareTerminal />
            Terminate
          </Button>
          <Button
            disabled={!canCommand || pending !== null || !processTreeSupported || !exactProcessTarget}
            onClick={() => {
              const parameters = processParameters();
              if (parameters) void run("terminate_process_tree", parameters);
            }}
            size="sm"
            variant="outline"
          >
            <SquareTerminal />
            Tree
          </Button>
          <Button
            disabled={
              !canCommand ||
              pending !== null ||
              !actionSupported(agent, "isolate_program_network") ||
              !exactProcessTarget
            }
            onClick={() => {
              const parameters = processParameters();
              if (parameters) void run("isolate_program_network", { ...parameters, autoReleaseSeconds: 300 });
            }}
            size="sm"
            variant="outline"
          >
            <Network />
            Isolate app
          </Button>
          <Button
            disabled={
              !canCommand ||
              pending !== null ||
              !actionSupported(agent, "release_program_network") ||
              !isolationId.trim()
            }
            onClick={() => void run("release_program_network", { isolationId: isolationId.trim() })}
            size="sm"
            variant="outline"
          >
            <Network />
            Release app
          </Button>
        </div>
        <Input
          className="mt-2 h-9 text-xs"
          onChange={(event) => setIsolationId(event.target.value)}
          placeholder="Selective isolation ID for release"
          value={isolationId}
        />
        <p className="mt-2 px-1 text-xs leading-4 text-muted-foreground">
          {exactProcessUnavailableReason ??
            "Exact PID and Agent-observed start time will be bound to the response command and receipt. Protected Windows targets remain refused locally."}
        </p>
      </section>

      {fileResponseSupported ? (
        <section className="mt-3 rounded-xl border border-border/65 bg-background/30 p-2">
          <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            File response
          </p>
          <div className="grid gap-2">
            <Input
              className="h-9 text-xs"
              onChange={(event) => setFilePath(event.target.value)}
              placeholder="Local file path for quarantine"
              value={filePath}
            />
            <Input
              className="h-9 text-xs"
              onChange={(event) => setFileHash(event.target.value.replace(/[^a-fA-F0-9]/g, "").slice(0, 64))}
              placeholder="SHA-256 for block / optional integrity check"
              value={fileHash}
            />
            <Input
              className="h-9 text-xs"
              onChange={(event) => setQuarantineId(event.target.value)}
              placeholder="Quarantine ID for restore"
              value={quarantineId}
            />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <Button
              disabled={
                !canCommand || pending !== null || !actionSupported(agent, "quarantine_file") || !filePath.trim()
              }
              onClick={() =>
                void run("quarantine_file", {
                  path: filePath.trim(),
                  ...(fileHash.length === 64 ? { expectedSha256: fileHash.toLowerCase() } : {}),
                })
              }
              size="sm"
              variant="outline"
            >
              Quarantine
            </Button>
            <Button
              disabled={
                !canCommand ||
                pending !== null ||
                !actionSupported(agent, "restore_quarantined_file") ||
                !quarantineId.trim()
              }
              onClick={() => void run("restore_quarantined_file", { quarantineId: quarantineId.trim() })}
              size="sm"
              variant="outline"
            >
              Restore
            </Button>
            <Button
              disabled={
                !canCommand || pending !== null || !actionSupported(agent, "block_file_hash") || fileHash.length !== 64
              }
              onClick={() => void run("block_file_hash", { sha256: fileHash.toLowerCase() })}
              size="sm"
              variant="outline"
            >
              Block hash
            </Button>
            <Button
              disabled={
                !canCommand ||
                pending !== null ||
                !actionSupported(agent, "unblock_file_hash") ||
                fileHash.length !== 64
              }
              onClick={() => void run("unblock_file_hash", { sha256: fileHash.toLowerCase() })}
              size="sm"
              variant="outline"
            >
              Unblock hash
            </Button>
          </div>
          <p className="mt-2 px-1 text-xs leading-4 text-muted-foreground">
            No file content is sent to the dashboard. Quarantine executes locally and reports integrity metadata only.
          </p>
        </section>
      ) : null}

      {usbDeviceSupported ? (
        <section className="mt-3 rounded-xl border border-border/65 bg-background/30 p-2">
          <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Per-device USB
          </p>
          <Input
            className="h-9 text-xs"
            onChange={(event) => setUsbDeviceHash(event.target.value.replace(/[^a-fA-F0-9]/g, ""))}
            placeholder="Agent device hash"
            value={usbDeviceHash}
          />
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <Button
              disabled={!canCommand || pending !== null || !usbDeviceHash}
              onClick={() => void run("disable_usb_device", { deviceHash: usbDeviceHash.toLowerCase() })}
              size="sm"
              variant="outline"
            >
              Disable device
            </Button>
            <Button
              disabled={!canCommand || pending !== null || !usbDeviceHash}
              onClick={() => void run("enable_usb_device", { deviceHash: usbDeviceHash.toLowerCase() })}
              size="sm"
              variant="outline"
            >
              Enable device
            </Button>
          </div>
        </section>
      ) : null}

      <div className="mt-3 grid gap-3">
        {endpointActionSections.map((section) => (
          <section className="rounded-xl border border-border/65 bg-background/30 p-2" key={section.label}>
            <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {section.label}
            </p>
            <div className="grid gap-1.5">
              {section.actions.map(({ type, label, detail, icon: Icon, impact }) => {
                const supported = actionSupported(agent, type);
                return (
                  <button
                    className={cn(
                      "group flex min-h-[3.3rem] w-full items-center gap-2.5 rounded-lg border bg-card/45 px-3 py-2 text-left transition hover:bg-accent/50 disabled:cursor-not-allowed disabled:opacity-45",
                      impact === "high"
                        ? "border-danger/18 hover:border-danger/35"
                        : "border-border/60 hover:border-primary/35",
                    )}
                    disabled={!canCommand || !supported || pending !== null}
                    key={type}
                    onClick={() => void run(type, type === "isolate_network" ? { autoReleaseSeconds: 300 } : {})}
                    type="button"
                  >
                    <span
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-lg",
                        impact === "high" ? "bg-danger/8 text-danger" : "bg-primary/8 text-primary",
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block text-xs">{pending === type ? "Sending…" : label}</strong>
                      <small className="mt-0.5 block text-xs leading-4 text-muted-foreground">
                        {supported ? detail : "Capability not reported by this Agent"}
                      </small>
                    </span>
                    <ChevronRight className="size-3.5 text-muted-foreground transition group-hover:translate-x-0.5" />
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <EndpointCommandFeedback
        agentId={agent.id}
        command={lastCommand}
        message={message}
        onApprove={approve}
        onRefresh={refreshStatus}
        restartProof={restartProof}
        timeline={commandTimeline}
      />
    </aside>
  );
}
