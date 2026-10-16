import { LoaderCircle, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import type { AgentCommandType, UsbDeviceInventoryItemV1, UsbDeviceInventoryV1 } from "@/types/agent-control-plane";
import { relativeObserved } from "./endpoint-control-model";

export type UsbAction = Extract<
  AgentCommandType,
  | "restrict_usb_storage"
  | "restore_usb_storage"
  | "set_removable_read_only"
  | "restore_removable_write_access"
  | "disable_usb_device"
  | "enable_usb_device"
>;

export type UsbInventoryView = {
  truthClass: "AUTHORITATIVE_CURRENT_STATE";
  availability: "available" | "unavailable";
  statement: string;
  inventory?: UsbDeviceInventoryV1;
  endpoint: { agentId: string; hostname: string; status: string; policyState: string };
  permission: { canCreateCommand: boolean };
  provider: { inventoryReady: boolean; responseReady: boolean };
  policy?: {
    configured: boolean;
    approvedDeviceHashes: string[];
    observeUnknownStorage: boolean;
    blockUnknownStorage: boolean;
    removableReadOnlyEligible: boolean;
    perDeviceControlEligible: boolean;
    capabilityActions: Record<UsbAction, boolean>;
    policyActions: Record<UsbAction, boolean>;
    eligibleActions: Record<UsbAction, boolean>;
    denyList: "unavailable";
    classRules: "storage_only";
    scope: "endpoint";
  };
};

type Props = {
  inventory?: UsbInventoryView;
  inventoryError?: string;
  loading: boolean;
  currentDevices: UsbDeviceInventoryItemV1[];
  selected?: UsbDeviceInventoryItemV1;
  selectedHash: string;
  plannedAction: UsbAction | null;
  targetRequired: boolean;
  eligible: boolean;
  verified: boolean;
  rollbackReady: boolean;
  expectedImpact: string;
  actions: ReactNode;
  feedback: ReactNode;
  onRefresh: () => void;
  onSelect: (deviceHash: string) => void;
};

function short(value?: string) {
  if (!value) return "Unavailable";
  return value.length > 22 ? `${value.slice(0, 12)}…${value.slice(-6)}` : value;
}

export function UsbInventorySection(props: Props) {
  const { inventory, selected, plannedAction } = props;
  const policyActionEnabled = plannedAction ? props.inventory?.policy?.policyActions[plannedAction] : undefined;

  return (
    <section className="overflow-hidden rounded-xl border border-border/65 bg-background/25">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/55 px-4 py-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Connected now</p>
            <StatusLabel tone={inventory?.availability === "available" ? "success" : "warning"}>
              {inventory?.truthClass ?? "AUTHORITATIVE_CURRENT_STATE"}
            </StatusLabel>
          </div>
          <h4 className="mt-1 text-sm font-semibold">Authoritative USB inventory</h4>
          <p className="mt-1 text-xs text-muted-foreground">{inventory?.statement ?? "Loading current Agent state."}</p>
        </div>
        <Button disabled={props.loading} onClick={props.onRefresh} size="sm" variant="outline">
          <RefreshCw className={props.loading ? "animate-spin" : undefined} /> Refresh
        </Button>
      </header>
      {props.inventoryError ? (
        <DataState compact state="error" title="USB inventory unavailable" description={props.inventoryError} />
      ) : null}
      {props.loading && !inventory ? (
        <div className="grid min-h-32 place-items-center">
          <LoaderCircle className="size-4 animate-spin" />
        </div>
      ) : inventory?.availability === "unavailable" ? (
        <DataState
          compact
          state="provider-unavailable"
          title="Current inventory not reported"
          description={inventory.statement}
        />
      ) : (
        <div className="grid min-w-0 xl:grid-cols-[minmax(17rem,.75fr)_minmax(0,1.25fr)]">
          <div className="max-h-[32rem] overflow-y-auto border-b border-border/55 p-3 xl:border-b-0 xl:border-r">
            {props.currentDevices.length ? (
              <div className="grid gap-1.5">
                {props.currentDevices.map((device) => (
                  <button
                    aria-pressed={props.selectedHash === device.deviceHash}
                    className={`grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-lg border px-3 py-2.5 text-left ${props.selectedHash === device.deviceHash ? "border-primary/40 bg-primary/[0.07]" : "border-border/55 bg-card/35 hover:bg-accent/35"}`}
                    key={device.deviceHash}
                    onClick={() => props.onSelect(device.deviceHash)}
                    type="button"
                  >
                    <span className="min-w-0">
                      <strong className="block truncate text-xs">{device.label}</strong>
                      <small className="mt-1 block truncate text-xs text-muted-foreground">
                        {device.deviceClass} · {device.isStorage ? "storage" : "non-storage"} · VID{" "}
                        {device.vendorId ?? "n/a"} / PID {device.productId ?? "n/a"}
                      </small>
                    </span>
                    <StatusLabel tone={device.approved ? "success" : device.isStorage ? "warning" : "info"}>
                      {device.effectiveAccess.replaceAll("_", " ")}
                    </StatusLabel>
                  </button>
                ))}
              </div>
            ) : (
              <DataState
                compact
                state="observed-zero"
                title="0 devices connected"
                description="The current Agent reconciliation completed and reported no connected USB devices."
              />
            )}
          </div>
          <div className="min-w-0 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Selected device
                </p>
                <h4 className="mt-1 text-sm font-semibold">{selected?.label ?? "No current device selected"}</h4>
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{short(selected?.deviceHash)}</p>
              </div>
              {selected ? (
                <StatusLabel tone={selected.connected ? "success" : "neutral"}>
                  {selected.connected ? "connected" : "not connected"}
                </StatusLabel>
              ) : null}
            </div>
            <dl className="mt-4 grid gap-x-4 gap-y-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-muted-foreground">Class</dt>
                <dd className="mt-1 font-medium">{selected?.deviceClass ?? "Unavailable"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Storage</dt>
                <dd className="mt-1 font-medium">{selected ? (selected.isStorage ? "Yes" : "No") : "Unavailable"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Approved</dt>
                <dd className="mt-1 font-medium">{selected ? (selected.approved ? "Yes" : "No") : "Unavailable"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Effective access</dt>
                <dd className="mt-1 font-medium">{selected?.effectiveAccess.replaceAll("_", " ") ?? "Unavailable"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Last seen</dt>
                <dd className="mt-1 font-medium" suppressHydrationWarning>
                  {selected ? relativeObserved(selected.lastSeenAt) : "Unavailable"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Provider</dt>
                <dd className="mt-1 font-medium">{inventory?.inventory?.provider ?? "Unavailable"}</dd>
              </div>
            </dl>
            <div className="mt-4 border-t border-border/55 pt-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Control readiness
              </p>
              <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                {[
                  [
                    "Target",
                    props.targetRequired ? (selected?.label ?? "Select a device") : inventory?.endpoint.hostname,
                    !props.targetRequired || Boolean(selected),
                  ],
                  [
                    "Current state",
                    selected?.effectiveAccess.replaceAll("_", " ") ?? "Endpoint policy",
                    Boolean(inventory?.inventory),
                  ],
                  [
                    "Policy",
                    plannedAction
                      ? policyActionEnabled
                        ? "Action enabled"
                        : "Action disabled"
                      : inventory?.policy?.configured
                        ? "Configured"
                        : "Not configured",
                    Boolean(plannedAction ? policyActionEnabled : inventory?.policy?.configured),
                  ],
                  [
                    "Provider ready",
                    inventory?.provider.responseReady ? "Ready" : "Unavailable",
                    Boolean(inventory?.provider.responseReady),
                  ],
                  [
                    "Permission",
                    inventory?.permission.canCreateCommand ? "Allowed" : "Read only",
                    Boolean(inventory?.permission.canCreateCommand),
                  ],
                  ["Eligible", props.eligible ? "Eligible" : "Not eligible", props.eligible],
                  [
                    "Enforced",
                    selected && !["observed", "monitored", "approved"].includes(selected.effectiveAccess)
                      ? selected.effectiveAccess.replaceAll("_", " ")
                      : "Not asserted",
                    Boolean(selected && !["observed", "monitored", "approved"].includes(selected.effectiveAccess)),
                  ],
                  ["Verified", props.verified ? "Terminal result verified" : "No verified result", props.verified],
                  ["Rollback", props.rollbackReady ? "Typed rollback ready" : "Not established", props.rollbackReady],
                ].map(([label, value, pass]) => (
                  <div className="rounded-lg border border-border/55 bg-card/35 p-2" key={String(label)}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className={`mt-1 font-medium ${pass ? "text-foreground" : "text-warning"}`}>{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 rounded-lg border border-border/55 bg-background/35 px-3 py-2 text-xs text-muted-foreground">
                Expected impact: {props.expectedImpact}
              </p>
              {props.actions}
            </div>
            {props.feedback}
          </div>
        </div>
      )}
    </section>
  );
}
