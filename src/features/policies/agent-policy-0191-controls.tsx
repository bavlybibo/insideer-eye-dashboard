"use client";

import { Gauge, ShieldAlert, Wrench } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PolicyToggleRow } from "@/features/policies/policy-toggle-row";
import type { AgentPolicyDocument } from "@/types/agent-control-plane";

type Controls = Pick<AgentPolicyDocument, "performance" | "aiGovernance" | "sensitiveDataGuard" | "endpointOperations">;

export function AgentPolicy0191Controls({
  value,
  canManage,
  onChange,
}: {
  value: Controls;
  canManage: boolean;
  onChange: (next: Controls) => void;
}) {
  const patch = <K extends keyof Controls>(key: K, child: Partial<Controls[K]>) =>
    onChange({ ...value, [key]: { ...value[key], ...child } });
  return (
    <div className="grid gap-px border-t border-border/60 bg-border/45 xl:grid-cols-3">
      <section className="bg-card/90 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Gauge className="size-4 text-primary" />
              <h4 className="text-sm font-semibold">Adaptive performance</h4>
            </div>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Critical and high-priority work remains protected while lower-priority sensor work adapts to resource and
              queue pressure.
            </p>
          </div>
          <StatusLabel tone={value.performance.adaptiveSensorControl ? "success" : "neutral"}>v1</StatusLabel>
        </div>
        <div className="mt-4">
          <PolicyToggleRow
            disabled={!canManage}
            enabled={value.performance.adaptiveSensorControl}
            label="Adaptive sensor control"
            detail="Normal → incident → conserve → recovery without arbitrary sensor disablement"
            onClick={() => patch("performance", { adaptiveSensorControl: !value.performance.adaptiveSensorControl })}
          />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(
            [
              "normalLowPriorityDivisor",
              "incidentLowPriorityDivisor",
              "conserveLowPriorityDivisor",
              "recoveryLowPriorityDivisor",
            ] as const
          ).map((key) => (
            <label className="text-xs text-muted-foreground" key={key}>
              {key.replace("LowPriorityDivisor", "")}
              <Input
                disabled={!canManage}
                min={1}
                max={32}
                type="number"
                value={value.performance[key]}
                onChange={(event) =>
                  patch("performance", { [key]: Number(event.target.value) } as Partial<
                    AgentPolicyDocument["performance"]
                  >)
                }
              />
            </label>
          ))}
        </div>
      </section>

      <section className="bg-card/90 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Wrench className="size-4 text-primary" />
              <h4 className="text-sm font-semibold">Endpoint Operations</h4>
            </div>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Central policy is authoritative for patch/software intent. Provider receipts remain separate from
              verification truth.
            </p>
          </div>
          <StatusLabel tone={value.endpointOperations.enabled ? "success" : "neutral"}>
            endpoint-operations-v1
          </StatusLabel>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-muted-foreground">
            Mode
            <Select
              disabled={!canManage}
              value={value.endpointOperations.mode}
              onChange={(event) => {
                const mode = event.target.value;
                if (mode === "observe" || mode === "manage") patch("endpointOperations", { mode });
              }}
            >
              <option value="observe">Observe</option>
              <option value="manage">Manage</option>
            </Select>
          </label>
          <label className="text-xs text-muted-foreground">
            Patch ring
            <Select
              disabled={!canManage}
              value={value.endpointOperations.patchRing}
              onChange={(event) => {
                const patchRing = event.target.value;
                if (
                  patchRing === "manual" ||
                  patchRing === "observe" ||
                  patchRing === "pilot" ||
                  patchRing === "early" ||
                  patchRing === "broad"
                )
                  patch("endpointOperations", { patchRing });
              }}
            >
              <option value="observe">Observe</option>
              <option value="pilot">Pilot</option>
              <option value="early">Early</option>
              <option value="broad">Broad</option>
              <option value="manual">Manual</option>
            </Select>
          </label>
        </div>
        <div className="mt-3 grid gap-2">
          <PolicyToggleRow
            disabled={!canManage}
            enabled={value.endpointOperations.autoInstallSecurityUpdates}
            label="Auto-install security updates"
            detail="Requires provider-backed managed execution; never generic shell."
            onClick={() =>
              patch("endpointOperations", {
                autoInstallSecurityUpdates: !value.endpointOperations.autoInstallSecurityUpdates,
              })
            }
          />
          <PolicyToggleRow
            disabled={!canManage}
            enabled={value.endpointOperations.selfHealingAutomaticActions}
            label="Typed self-healing"
            detail="Only maintained self-healing rules; automatic mode requires Manage policy."
            onClick={() =>
              patch("endpointOperations", {
                selfHealingAutomaticActions: !value.endpointOperations.selfHealingAutomaticActions,
              })
            }
          />
        </div>
      </section>

      <section className="bg-card/90 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="size-4 text-primary" />
              <h4 className="text-sm font-semibold">Endpoint data governance</h4>
            </div>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Govern application use and sensitive-data movement without collecting prompt, clipboard, email-body, page
              or full-URL content.
            </p>
          </div>
          <StatusLabel tone="success">Content off</StatusLabel>
        </div>
        <div className="mt-4 grid gap-2">
          <PolicyToggleRow
            disabled={!canManage}
            enabled={value.aiGovernance.enabled}
            label="AI application governance"
            detail="Endpoint policy only; this does not re-enable a generic AI runtime in the Dashboard."
            onClick={() =>
              patch("aiGovernance", {
                enabled: !value.aiGovernance.enabled,
                discoveryEnabled: !value.aiGovernance.enabled,
              })
            }
          />
          <PolicyToggleRow
            disabled={!canManage}
            enabled={value.sensitiveDataGuard.enabled}
            label="Sensitive Data Guard"
            detail="Classification/action metadata only. Raw content collection remains hard-disabled."
            onClick={() => patch("sensitiveDataGuard", { enabled: !value.sensitiveDataGuard.enabled })}
          />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="text-xs text-muted-foreground">
            AI default
            <Select
              disabled={!canManage}
              value={value.aiGovernance.defaultAction}
              onChange={(event) =>
                patch("aiGovernance", {
                  defaultAction: event.target.value as AgentPolicyDocument["aiGovernance"]["defaultAction"],
                })
              }
            >
              <option value="allow">Allow</option>
              <option value="audit">Audit</option>
              <option value="warn">Warn</option>
              <option value="block">Block</option>
            </Select>
          </label>
          <label className="text-xs text-muted-foreground">
            Data guard default
            <Select
              disabled={!canManage}
              value={value.sensitiveDataGuard.defaultAction}
              onChange={(event) =>
                patch("sensitiveDataGuard", {
                  defaultAction: event.target.value as AgentPolicyDocument["sensitiveDataGuard"]["defaultAction"],
                })
              }
            >
              <option value="allow">Allow</option>
              <option value="audit">Audit</option>
              <option value="warn">Warn</option>
              <option value="block">Block</option>
            </Select>
          </label>
        </div>
      </section>
    </div>
  );
}
