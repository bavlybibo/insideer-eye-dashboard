"use client";

import { FileKey2, History, LoaderCircle, Usb } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { EndpointCommandFeedback } from "@/components/operational/endpoint-command-feedback";
import {
  type UsbAction,
  UsbInventorySection,
  type UsbInventoryView,
} from "@/components/operational/endpoint-control-usb-inventory-section";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import type { AgentCommand, AgentCommandTimelineEvent } from "@/types/agent-control-plane";
import type { EndpointActivitySummary } from "@/types/user-management";
import { relativeObserved } from "./endpoint-control-model";
import {
  EndpointObservationCompactPager,
  observationMetadataString,
  useEndpointObservationPage,
} from "./endpoint-control-observation-query";

function short(value?: string) {
  if (!value) return "Unavailable";
  return value.length > 22 ? `${value.slice(0, 12)}…${value.slice(-6)}` : value;
}

function responseImpact(action: UsbAction | null) {
  if (action === "disable_usb_device") return "Disable the selected device instance; physical ports are unaffected.";
  if (action === "enable_usb_device") return "Restore the selected device instance using the Agent rollback record.";
  if (action === "set_removable_read_only") return "Apply endpoint-wide removable-storage write protection.";
  if (action === "restore_removable_write_access") return "Restore the captured removable-write policy.";
  if (action === "restrict_usb_storage")
    return "Restrict endpoint-wide USB storage through the bounded USBSTOR control.";
  if (action === "restore_usb_storage") return "Restore the captured endpoint USB storage policy.";
  return "Choose a typed action. No physical-port control is available.";
}

export function UsbFilesView({ activity, agentId }: { activity?: EndpointActivitySummary; agentId: string }) {
  const filesObservation = useEndpointObservationPage(agentId, "files");
  const usbObservation = useEndpointObservationPage(agentId, "usb");
  const [inventory, setInventory] = useState<UsbInventoryView>();
  const [inventoryError, setInventoryError] = useState<string>();
  const [loadingInventory, setLoadingInventory] = useState(true);
  const [selectedHash, setSelectedHash] = useState("");
  const [plannedAction, setPlannedAction] = useState<UsbAction | null>(null);
  const [pending, setPending] = useState<UsbAction | null>(null);
  const [command, setCommand] = useState<AgentCommand | null>(null);
  const [timeline, setTimeline] = useState<AgentCommandTimelineEvent[]>([]);
  const [message, setMessage] = useState("No USB response requested in this view.");

  async function loadInventory() {
    setLoadingInventory(true);
    setInventoryError(undefined);
    try {
      const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/usb-inventory`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "Current USB inventory is unavailable.");
      const next = payload.data as UsbInventoryView;
      setInventory(next);
      const connected = next.inventory?.devices.find((device) => device.connected);
      setSelectedHash((current) =>
        next.inventory?.devices.some((device) => device.deviceHash === current)
          ? current
          : (connected?.deviceHash ?? ""),
      );
    } catch (error) {
      setInventoryError(error instanceof Error ? error.message : "Current USB inventory is unavailable.");
      setInventory(undefined);
    } finally {
      setLoadingInventory(false);
    }
  }

  useEffect(() => {
    setCommand(null);
    setTimeline([]);
    setPlannedAction(null);
    void loadInventory();
  }, [agentId]);

  const currentDevices = inventory?.inventory?.devices.filter((device) => device.connected) ?? [];
  const selected = inventory?.inventory?.devices.find((device) => device.deviceHash === selectedHash);
  const fileOperations =
    filesObservation.data?.events.map((event) => ({
      id: event.eventId,
      operation: event.eventType,
      name: event.file?.name,
      extension: event.file?.extension,
      sha256: event.file?.sha256,
      classification: event.file?.classification,
      sizeBytes: event.file?.sizeBytes,
      boundary: observationMetadataString(event, "boundary"),
      transferDirection: observationMetadataString(event, "transferDirection"),
      observedAt: event.occurredAt,
    })) ??
    activity?.fileOperations ??
    [];
  const history =
    usbObservation.data?.events.map((event) => ({
      id: event.usb?.deviceIdHash ?? event.usb?.serialHash ?? event.usb?.mountHash ?? event.correlationId,
      label: [event.usb?.vendor, event.usb?.product].filter(Boolean).join(" ") || "USB device",
      deviceClass: event.usb?.deviceClass,
      approved: event.usb?.approved,
      state: event.eventType.endsWith("connected") ? "connected" : "removed",
      observedAt: event.occurredAt,
    })) ?? [];
  const transfers = fileOperations.filter((item) => item.boundary === "removable" || item.transferDirection);
  const eligibleActions = inventory?.policy?.eligibleActions;
  const targetRequired = plannedAction === "disable_usb_device" || plannedAction === "enable_usb_device";
  const eligible = Boolean(plannedAction && eligibleActions?.[plannedAction] && (!targetRequired || selected));
  const rollbackReady = useMemo(() => {
    if (!eligibleActions || !plannedAction) return false;
    const rollback: Record<UsbAction, UsbAction> = {
      restrict_usb_storage: "restore_usb_storage",
      restore_usb_storage: "restrict_usb_storage",
      set_removable_read_only: "restore_removable_write_access",
      restore_removable_write_access: "set_removable_read_only",
      disable_usb_device: "enable_usb_device",
      enable_usb_device: "disable_usb_device",
    };
    return Boolean(eligibleActions?.[rollback[plannedAction]]);
  }, [eligibleActions, plannedAction]);
  const verified = command?.state === "completed" && Boolean(command.verificationHash);

  async function run(action: UsbAction) {
    setPlannedAction(action);
    if (!inventory?.permission.canCreateCommand || !eligibleActions?.[action]) return;
    if ((action === "disable_usb_device" || action === "enable_usb_device") && !selected) return;
    setPending(action);
    try {
      const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          commandType: action,
          reason: `Endpoint Control: operator requested ${action.replaceAll("_", " ")} after USB readiness review.`,
          idempotencyKey: crypto.randomUUID(),
          expiresInMinutes: 15,
          parameters:
            action === "disable_usb_device" || action === "enable_usb_device"
              ? { deviceHash: selected?.deviceHash.toLowerCase() }
              : {},
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "USB command request failed.");
      setCommand((payload?.data?.resource ?? payload?.data) as AgentCommand);
      setTimeline([]);
      setMessage(payload?.data?.message ?? "Command accepted for governed delivery; execution is not yet verified.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "USB command request failed.");
    } finally {
      setPending(null);
    }
  }

  async function refreshCommand() {
    if (!command) return;
    const response = await fetch(
      `/api/agents/${encodeURIComponent(agentId)}/commands/${encodeURIComponent(command.id)}`,
      { cache: "no-store" },
    );
    const payload = await response.json();
    if (!response.ok) {
      setMessage(payload?.error?.message ?? "Command status unavailable.");
      return;
    }
    const next = payload?.data?.command ?? payload?.data?.resource ?? payload?.data;
    setCommand(next as AgentCommand);
    setTimeline((payload?.data?.timeline ?? []) as AgentCommandTimelineEvent[]);
    setMessage(next.verificationSummary ?? next.failureReason ?? `Command state: ${next.state.replaceAll("_", " ")}.`);
    if (next.state === "completed") await loadInventory();
  }

  async function approveCommand() {
    if (!command) return;
    const response = await fetch(
      `/api/agents/${encodeURIComponent(agentId)}/commands/${encodeURIComponent(command.id)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "approve", reason: "Approved after USB target and readiness review." }),
      },
    );
    const payload = await response.json();
    if (!response.ok) {
      setMessage(payload?.error?.message ?? "Approval failed.");
      return;
    }
    setCommand((payload?.data?.resource ?? payload?.data) as AgentCommand);
    setMessage(payload?.data?.message ?? "Command approved and queued; execution is not yet verified.");
  }

  function actionButton(action: UsbAction, label: string, requiresTarget = false) {
    const ready = Boolean(
      inventory?.permission.canCreateCommand && eligibleActions?.[action] && (!requiresTarget || selected),
    );
    return (
      <Button disabled={!ready || pending !== null} onClick={() => void run(action)} size="sm" variant="outline">
        {pending === action ? <LoaderCircle className="animate-spin" /> : <Usb />}
        {label}
      </Button>
    );
  }

  return (
    <div className="grid gap-3 p-3">
      <UsbInventorySection
        actions={
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {actionButton("disable_usb_device", "Disable device", true)}
            {actionButton("enable_usb_device", "Enable device", true)}
            {actionButton("set_removable_read_only", "Set read-only")}
            {actionButton("restore_removable_write_access", "Restore writes")}
            {actionButton("restrict_usb_storage", "Restrict storage")}
            {actionButton("restore_usb_storage", "Restore storage")}
          </div>
        }
        currentDevices={currentDevices}
        eligible={eligible}
        expectedImpact={responseImpact(plannedAction)}
        feedback={
          <EndpointCommandFeedback
            agentId={agentId}
            command={command}
            timeline={timeline}
            message={message}
            onApprove={approveCommand}
            onRefresh={refreshCommand}
          />
        }
        inventory={inventory}
        inventoryError={inventoryError}
        loading={loadingInventory}
        onRefresh={() => void loadInventory()}
        onSelect={setSelectedHash}
        plannedAction={plannedAction}
        rollbackReady={rollbackReady}
        selected={selected}
        selectedHash={selectedHash}
        targetRequired={targetRequired}
        verified={verified}
      />

      <section className="overflow-hidden rounded-xl border border-border/65 bg-background/25">
        <header className="flex items-center justify-between border-b border-border/55 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Recent device history
            </p>
            <h4 className="mt-1 text-xs font-semibold">Authoritative event history</h4>
          </div>
          <div className="flex items-center gap-2">
            <History className="size-4 text-primary" />
            <EndpointObservationCompactPager observation={usbObservation} />
          </div>
        </header>
        {usbObservation.error ? (
          <DataState compact state="error" title="USB history unavailable" description={usbObservation.error} />
        ) : null}
        {history.length ? (
          <div className="max-h-72 divide-y divide-border/50 overflow-y-auto">
            {history.map((item) => (
              <div
                className="grid gap-2 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_9rem_7rem] sm:items-center"
                key={`${item.id}-${item.observedAt}`}
              >
                <div className="min-w-0">
                  <strong className="block truncate text-xs">{item.label}</strong>
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                    {short(item.id)} · {item.deviceClass ?? "class unavailable"}
                  </p>
                </div>
                <StatusLabel
                  tone={item.state === "connected" ? (item.approved === false ? "warning" : "info") : "neutral"}
                >
                  {item.state}
                </StatusLabel>
                <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                  {relativeObserved(item.observedAt)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <DataState
            compact
            state="observed-zero"
            title="0 USB transitions"
            description="No connect or remove events were reported in this page. This does not alter the current inventory above."
          />
        )}
        <p className="border-t border-border/55 px-4 py-3 text-xs text-muted-foreground">
          {usbObservation.data?.coverage.statement ??
            "Paged USB transition history remains separate from current state."}
        </p>
      </section>

      <section className="overflow-hidden rounded-xl border border-warning/20 bg-warning/[0.02]">
        <header className="flex items-center justify-between border-b border-border/55 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-warning">Correlated</p>
            <h4 className="mt-1 text-xs font-semibold">Removable transfer observations</h4>
          </div>
          <div className="flex items-center gap-2">
            <FileKey2 className="size-4 text-warning" />
            <EndpointObservationCompactPager observation={filesObservation} />
          </div>
        </header>
        {transfers.length ? (
          <div className="max-h-72 divide-y divide-border/50 overflow-y-auto">
            {transfers.map((item) => (
              <div
                className="grid gap-2 px-4 py-3 lg:grid-cols-[minmax(0,1.2fr)_8rem_10rem_7rem] lg:items-center"
                key={item.id}
              >
                <div className="min-w-0">
                  <strong className="block truncate text-xs">{item.name ?? item.extension ?? "File metadata"}</strong>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {item.classification ?? "internal"} ·{" "}
                    {item.sizeBytes ? `${Math.max(1, Math.round(item.sizeBytes / 1024))} KB` : "size n/a"}
                  </p>
                </div>
                <StatusLabel tone="warning">{item.transferDirection ?? "removable"}</StatusLabel>
                <code className="truncate text-xs text-muted-foreground" title={item.sha256}>
                  {short(item.sha256)}
                </code>
                <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                  {relativeObserved(item.observedAt)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <DataState
            compact
            state="no-data-window"
            title="No removable transfers in window"
            description="No removable-boundary file movement was observed. Temporal proximity is not presented as copy causality."
          />
        )}
      </section>
    </div>
  );
}
