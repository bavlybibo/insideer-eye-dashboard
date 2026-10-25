"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Eye,
  FileKey2,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusLabel } from "@/components/ui/badge";
import { FILE_POLICY_CONDITION_READINESS, readinessForPolicy } from "@/lib/file-policy-evaluator";
import { cn } from "@/lib/utils";
import {
  filePolicyActions,
  filePolicyConditionKinds,
  filePolicyStates,
  type FilePolicy,
  type FilePolicyCondition,
  type FilePolicyWorkspace as Workspace,
  type FilePolicyWriteInput,
} from "@/types/file-policy";

const labels = {
  sha256: "SHA-256",
  file_identity: "File identity",
  path_hash: "Authorized path hash",
  motw_zone: "MOTW ZoneId",
  extension: "Extension",
  removable_destination: "Removable destination",
  usb_device_identity: "USB device identity",
  endpoint: "Endpoint",
  file_open: "File open",
  download_url: "Downloaded from URL",
  exact_copy: "Exact source to destination copy",
  user_file_causality: "User to file causality",
  process_file_causality: "Process to file causality",
} as const;

const actionLabels = {
  audit: "Audit",
  alert: "Alert",
  block_hash: "Block hash",
  quarantine: "Quarantine",
  removable_read_only: "Removable read only",
  deny_removable_storage: "Deny removable storage",
} as const;

function newCondition(index: number): FilePolicyCondition {
  return { id: `condition_${Date.now()}_${index}`, kind: "extension", values: ["pdf"] };
}

function emptyPolicy(): FilePolicy {
  const now = new Date().toISOString();
  return {
    tenantId: "",
    organizationId: "",
    environmentId: "",
    id: "new",
    name: "",
    description: "",
    state: "draft",
    mode: "preview",
    conditions: [newCondition(0)],
    action: "audit",
    priority: 100,
    endpointIds: [],
    reason: "Evaluate bounded file evidence using the current provider truth.",
    createdBy: "",
    updatedBy: "",
    createdAt: now,
    updatedAt: now,
    revision: 1,
  };
}

function tone(state: string) {
  if (["ENFORCEMENT_READY", "completed", "recorded", "enabled"].includes(state)) return "success" as const;
  if (["DEGRADED", "approval_pending", "queued", "draft", "preview"].includes(state)) return "warning" as const;
  if (["UNAVAILABLE", "failed", "invalid"].includes(state)) return "danger" as const;
  return "info" as const;
}

export function FilePolicyWorkspace({ workspace, canManage }: { workspace: Workspace; canManage: boolean }) {
  const [selectedId, setSelectedId] = useState(workspace.policies[0]?.id ?? "new");
  const selected = workspace.policies.find((policy) => policy.id === selectedId);
  const [draft, setDraft] = useState<FilePolicy>(selected ?? emptyPolicy());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("Select a policy or create a bounded draft.");
  const [preview, setPreview] = useState<{ evaluatedEvents: number; matchedEvents: number; statement: string } | null>(null);
  const readiness = useMemo(() => readinessForPolicy(draft), [draft]);
  const savedReadiness = selectedId === "new" ? undefined : selected?.readiness;
  const matches = workspace.matches.filter((match) => match.policyId === selectedId).slice(0, 12);

  function selectPolicy(id: string) {
    const policy = workspace.policies.find((candidate) => candidate.id === id);
    if (!policy) return;
    setSelectedId(id);
    setDraft(policy);
    setPreview(null);
    setMessage("Policy revision loaded from the scoped control plane.");
  }

  function startNew() {
    setSelectedId("new");
    setDraft(emptyPolicy());
    setPreview(null);
    setMessage("Draft locally first. Saving does not enable enforcement unless you choose Enabled + Enforce.");
  }

  function updateCondition(index: number, patch: Partial<FilePolicyCondition>) {
    setDraft((current) => ({
      ...current,
      conditions: current.conditions.map((condition, itemIndex) => itemIndex === index ? { ...condition, ...patch } : condition),
    }));
  }

  async function save() {
    if (!canManage || saving) return;
    setSaving(true);
    setMessage("Validating provider truth and policy revision...");
    const body: FilePolicyWriteInput = {
      name: draft.name,
      description: draft.description,
      state: draft.state,
      mode: draft.mode,
      conditions: draft.conditions,
      action: draft.action,
      priority: draft.priority,
      endpointIds: draft.endpointIds,
      reason: draft.reason,
      expectedRevision: selectedId === "new" ? undefined : draft.revision,
    };
    try {
      const response = await fetch(selectedId === "new" ? "/api/file-policies" : `/api/file-policies/${encodeURIComponent(selectedId)}`, {
        method: selectedId === "new" ? "POST" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "File policy save failed.");
      setMessage("Policy saved with a new immutable revision. Refreshing workspace...");
      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "File policy save failed.");
    } finally {
      setSaving(false);
    }
  }

  async function runPreview() {
    if (selectedId === "new") {
      setMessage("Save this draft before running a historical preview.");
      return;
    }
    setMessage("Evaluating recent scoped evidence without requesting endpoint action...");
    try {
      const response = await fetch(`/api/file-policies/${encodeURIComponent(selectedId)}/preview`, { method: "POST" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "Preview failed.");
      setPreview(payload.data);
      setMessage("Preview complete. Historical matches do not claim a block would definitely have occurred.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Preview failed.");
    }
  }

  return (
    <section className="mt-6 overflow-hidden rounded-2xl border border-border/70 bg-card/55">
      <header className="flex flex-col gap-4 border-b border-border/65 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2"><FileKey2 className="size-4 text-primary" /><h2 className="text-base font-semibold">File Policy V1</h2></div>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">Evidence-classified matching, governed action, terminal verification and explicit rollback.</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusLabel tone="info">{workspace.policies.length} policies</StatusLabel>
          <StatusLabel tone={workspace.matches.some((match) => match.actionState === "failed" || match.actionState === "unavailable") ? "danger" : "success"}>
            {workspace.matches.filter((match) => match.actionState === "failed" || match.actionState === "unavailable").length} need attention
          </StatusLabel>
          {canManage ? <Button onClick={startNew} size="sm"><Plus />New policy</Button> : null}
        </div>
      </header>

      <div className="grid min-h-[42rem] xl:grid-cols-[18rem_minmax(32rem,1fr)_21rem]">
        <aside className="border-b border-border/65 bg-background/20 p-3 xl:border-b-0 xl:border-r">
          <p className="px-2 pb-2 text-xs font-semibold uppercase text-muted-foreground">Policy queue</p>
          <div className="space-y-1">
            {workspace.policies.map((policy) => (
              <button
                className={cn("w-full border-l-2 px-3 py-3 text-left transition", selectedId === policy.id ? "border-primary bg-primary/[0.06]" : "border-transparent hover:bg-accent/55")}
                key={policy.id}
                onClick={() => selectPolicy(policy.id)}
                type="button"
              >
                <div className="flex items-start justify-between gap-2"><strong className="text-xs leading-5">{policy.name}</strong><ChevronRight className="mt-0.5 size-3.5 text-muted-foreground" /></div>
                <div className="mt-2 flex flex-wrap gap-2"><StatusLabel tone={tone(policy.state)}>{policy.state}</StatusLabel><StatusLabel tone={tone(policy.readiness.state)}>{policy.readiness.state}</StatusLabel></div>
                <p className="mt-2 text-xs text-muted-foreground">{actionLabels[policy.action]} · {policy.matchCount} matches</p>
              </button>
            ))}
            {!workspace.policies.length ? <p className="px-3 py-8 text-center text-xs text-muted-foreground">No file policies configured.</p> : null}
          </div>
        </aside>

        <div className="min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase text-primary">{selectedId === "new" ? "New draft" : `Revision ${draft.revision}`}</p>
              <h3 className="mt-1 text-xl font-semibold">{draft.name || "Untitled file policy"}</h3>
            </div>
            <div className="flex items-center gap-2"><StatusLabel tone={tone(draft.state)}>{draft.state}</StatusLabel><StatusLabel tone={tone(readiness.state)}>{readiness.state}</StatusLabel></div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-xs font-medium">Name<Input disabled={!canManage} onChange={(event) => setDraft({ ...draft, name: event.target.value })} value={draft.name} /></label>
            <label className="grid gap-1.5 text-xs font-medium">Priority<Input disabled={!canManage} min={1} max={1000} type="number" onChange={(event) => setDraft({ ...draft, priority: Number(event.target.value) })} value={draft.priority} /></label>
            <label className="grid gap-1.5 text-xs font-medium sm:col-span-2">Description<textarea className="min-h-20 rounded-xl border border-border bg-input/95 p-3 text-sm outline-none focus:border-primary" disabled={!canManage} onChange={(event) => setDraft({ ...draft, description: event.target.value })} value={draft.description} /></label>
            <label className="grid gap-1.5 text-xs font-medium">State<Select disabled={!canManage} onChange={(event) => setDraft({ ...draft, state: event.target.value as FilePolicy["state"] })} value={draft.state}>{filePolicyStates.map((state) => <option key={state} value={state}>{state.toUpperCase()}</option>)}</Select></label>
            <label className="grid gap-1.5 text-xs font-medium">Mode<Select disabled={!canManage} onChange={(event) => setDraft({ ...draft, mode: event.target.value as FilePolicy["mode"] })} value={draft.mode}><option value="preview">PREVIEW</option><option value="enforce">ENFORCE</option></Select></label>
            <label className="grid gap-1.5 text-xs font-medium">Action<Select disabled={!canManage} onChange={(event) => setDraft({ ...draft, action: event.target.value as FilePolicy["action"] })} value={draft.action}>{filePolicyActions.map((action) => <option key={action} value={action}>{actionLabels[action]}</option>)}</Select></label>
            <label className="grid gap-1.5 text-xs font-medium">Endpoint scope<Input disabled={!canManage} onChange={(event) => setDraft({ ...draft, endpointIds: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} placeholder="All endpoints, or comma-separated Agent IDs" value={draft.endpointIds.join(", ")} /></label>
          </div>

          <div className="mt-6 border-t border-border/65 pt-5">
            <div className="flex items-center justify-between"><div><h4 className="text-sm font-semibold">Match conditions</h4><p className="mt-1 text-xs text-muted-foreground">All conditions must match. Unsupported evidence can remain in a draft but cannot be enabled.</p></div>{canManage ? <Button onClick={() => setDraft({ ...draft, conditions: [...draft.conditions, newCondition(draft.conditions.length)] })} size="icon-sm" title="Add condition" variant="outline"><Plus /></Button> : null}</div>
            <div className="mt-3 space-y-2">
              {draft.conditions.map((condition, index) => {
                const support = FILE_POLICY_CONDITION_READINESS[condition.kind];
                return <div className="grid gap-2 border-l-2 border-border bg-background/20 p-3 md:grid-cols-[13rem_minmax(0,1fr)_auto]" key={condition.id}>
                  <Select disabled={!canManage} onChange={(event) => updateCondition(index, { kind: event.target.value as FilePolicyCondition["kind"] })} value={condition.kind}>{filePolicyConditionKinds.map((kind) => <option key={kind} value={kind}>{labels[kind]}</option>)}</Select>
                  <div><Input disabled={!canManage || condition.kind === "removable_destination"} onChange={(event) => updateCondition(index, { values: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} placeholder={condition.kind === "removable_destination" ? "Current removable destination" : "Comma-separated exact values"} value={condition.kind === "removable_destination" ? "true" : condition.values.join(", ")} /><p className="mt-1 text-xs text-muted-foreground">{support.support} · {support.matchingPrecision}</p></div>
                  {canManage && draft.conditions.length > 1 ? <Button onClick={() => setDraft({ ...draft, conditions: draft.conditions.filter((_, itemIndex) => itemIndex !== index) })} size="icon-sm" title="Remove condition" variant="ghost"><Trash2 /></Button> : null}
                </div>;
              })}
            </div>
          </div>

          <label className="mt-5 grid gap-1.5 text-xs font-medium">Operational reason<textarea className="min-h-20 rounded-xl border border-border bg-input/95 p-3 text-sm outline-none focus:border-primary" disabled={!canManage} onChange={(event) => setDraft({ ...draft, reason: event.target.value })} value={draft.reason} /></label>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border/65 pt-4">
            {canManage ? <Button disabled={saving} onClick={save}><Save />{saving ? "Saving" : selectedId === "new" ? "Create draft" : "Save revision"}</Button> : null}
            <Button disabled={selectedId === "new"} onClick={runPreview} variant="outline"><Eye />Preview</Button>
            <Button onClick={() => window.location.reload()} size="icon" title="Refresh policy state" variant="ghost"><RotateCcw /></Button>
            <p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground" role="status">{message}</p>
          </div>

          {preview ? <div className="mt-4 border-l-2 border-info bg-info/[0.05] p-4"><div className="flex items-center gap-2"><Eye className="size-4 text-info" /><strong className="text-sm">{preview.matchedEvents} of {preview.evaluatedEvents} events matched</strong></div><p className="mt-1 text-xs text-muted-foreground">{preview.statement}</p></div> : null}

          <div className="mt-6 border-t border-border/65 pt-5">
            <h4 className="text-sm font-semibold">Recent policy activity</h4>
            <div className="mt-3 divide-y divide-border/60 border-y border-border/60">
              {matches.map((match) => <div className="grid gap-2 py-3 text-xs md:grid-cols-[9rem_minmax(0,1fr)_auto]" key={match.id}><div><StatusLabel tone={tone(match.actionState)}>{match.actionState}</StatusLabel><p className="mt-1 text-muted-foreground">{new Date(match.matchedAt).toLocaleString()}</p></div><div><strong>{match.event.eventType}</strong><p className="mt-1 leading-5 text-muted-foreground">{match.summary}</p><p className="mt-1 text-muted-foreground">Verification: {match.verification}</p></div><Button asChild size="sm" variant="ghost"><Link href={`/endpoint-control?agent=${encodeURIComponent(match.agentId)}&tab=usb-files`}>Endpoint<ChevronRight /></Link></Button></div>)}
              {!matches.length ? <p className="py-8 text-center text-xs text-muted-foreground">No matches recorded for this policy revision.</p> : null}
            </div>
          </div>
        </div>

        <aside className="border-t border-border/65 bg-background/20 p-4 xl:border-l xl:border-t-0">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Readiness & impact</p>
          <div className="mt-3 flex items-center gap-2">{readiness.enforcementReady ? <CheckCircle2 className="size-4 text-success" /> : <AlertTriangle className="size-4 text-warning" />}<StatusLabel tone={tone(readiness.state)}>{readiness.state}</StatusLabel></div>
          <dl className="mt-4 space-y-3 text-xs">
            <div><dt className="text-muted-foreground">Scope</dt><dd className="mt-1 font-medium">{draft.endpointIds.length ? `${draft.endpointIds.length} endpoint(s)` : "Current organization/environment"}</dd></div>
            <div><dt className="text-muted-foreground">Saved revision provider</dt><dd className="mt-1 flex items-center gap-2 font-medium"><StatusLabel tone={savedReadiness?.providerReady ? "success" : "warning"}>{savedReadiness ? savedReadiness.state : "SAVE TO VERIFY"}</StatusLabel></dd></div>
            <div><dt className="text-muted-foreground">Impact</dt><dd className="mt-1 font-medium">{draft.mode === "preview" ? "No endpoint mutation" : actionLabels[draft.action]}</dd></div>
            <div><dt className="text-muted-foreground">Verification</dt><dd className="mt-1 leading-5">{readiness.verification}</dd></div>
            <div><dt className="text-muted-foreground">Rollback</dt><dd className="mt-1 leading-5">{readiness.rollback}</dd></div>
          </dl>
          <div className="mt-5 space-y-3">
            {readiness.conditions.map((condition, index) => <div className="border-l-2 border-border pl-3" key={`${condition.kind}-${index}`}><div className="flex items-center justify-between gap-2"><strong className="text-xs">{labels[condition.kind]}</strong><StatusLabel tone={condition.support === "UNSUPPORTED" ? "danger" : condition.support === "SUPPORTED_CORRELATED" ? "warning" : "success"}>{condition.support.replace("SUPPORTED_", "")}</StatusLabel></div><p className="mt-1 text-xs leading-5 text-muted-foreground">{condition.provider} · {condition.truthClass}</p></div>)}
          </div>
          {readiness.limitations.length ? <div className="mt-5 border-l-2 border-warning bg-warning/[0.04] p-3"><div className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-warning" /><div><strong className="text-xs">Known limitations</strong>{readiness.limitations.map((limitation) => <p className="mt-1 text-xs leading-5 text-muted-foreground" key={limitation}>{limitation}</p>)}</div></div></div> : null}
        </aside>
      </div>
    </section>
  );
}
