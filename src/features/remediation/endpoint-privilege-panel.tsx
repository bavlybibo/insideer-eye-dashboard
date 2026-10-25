"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock3, KeyRound, ShieldCheck } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { DataState } from "@/components/ui/data-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { EndpointPrivilegeWorkspace, PrivilegeApprovalMode, PrivilegeTargetKind } from "@/types/remediation";

export function EndpointPrivilegePanel({
  data,
  canManage,
  canApprove,
}: {
  data: EndpointPrivilegeWorkspace;
  canManage: boolean;
  canApprove: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<string>();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [approvalMode, setApprovalMode] = useState<PrivilegeApprovalMode>("support_approved");
  const [targetKind, setTargetKind] = useState<PrivilegeTargetKind>("publisher");
  const [targetValue, setTargetValue] = useState("");
  const [maximumDurationMinutes, setMaximumDurationMinutes] = useState(15);
  const [agentId, setAgentId] = useState("");
  const [policyId, setPolicyId] = useState(data.policies.find((policy) => policy.state === "enabled")?.id ?? "");
  const [requestReason, setRequestReason] = useState("");
  const [requestDuration, setRequestDuration] = useState(15);

  async function post(url: string, payload: unknown) {
    setNotice(undefined);
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result?.error?.message ?? "Endpoint privilege action failed.");
    startTransition(() => router.refresh());
    return result;
  }

  async function createPolicy() {
    try {
      await post("/api/privilege/policies", {
        name,
        description,
        approvalMode,
        targetKind,
        targetValue,
        maximumDurationMinutes,
        requireReason: true,
        allowChildProcessInheritance: false,
      });
      setName(""); setDescription(""); setTargetValue("");
      setNotice("Bounded elevation policy created. No permanent local administrator membership was granted.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Policy creation failed."); }
  }

  async function createRequest() {
    try {
      await post("/api/privilege/requests", {
        policyId,
        agentId,
        reason: requestReason,
        requestedDurationMinutes: requestDuration,
      });
      setAgentId(""); setRequestReason("");
      setNotice("JIT request recorded. Policy approval and provider enforcement remain separate states.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "JIT request failed."); }
  }

  async function act(requestId: string, action: "approve" | "deny") {
    try {
      await post(`/api/privilege/requests/${encodeURIComponent(requestId)}/actions`, {
        action,
        reason: action === "approve" ? "Approved as a bounded JIT privilege request under the selected policy." : "Denied after operator review.",
      });
      setNotice(`JIT request ${action} action recorded.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "JIT request action failed."); }
  }

  return (
    <section className="endpoint-privilege-workspace mt-5 overflow-hidden rounded-2xl border border-border/70 bg-card/55">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 p-4 sm:p-5">
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2"><KeyRound className="size-4 text-primary" /><h2 className="text-sm font-semibold">Endpoint Privilege Management</h2><StatusLabel tone={data.enforcementCapability.available ? "success" : "warning"}>{data.enforcementCapability.available ? "Provider ready" : "Policy only"}</StatusLabel></div>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">Application-scoped, time-bounded elevation. Exact hash, publisher or package policies replace standing local-admin access; approvals never imply endpoint enforcement until a trusted provider receipt proves it.</p>
        </div>
        <div className="grid grid-cols-4 gap-3 text-center text-xs text-muted-foreground">
          <span><b className="block text-sm text-foreground">{data.summary.enabledPolicies}</b>enabled</span>
          <span><b className="block text-sm text-warning">{data.summary.pendingRequests}</b>pending</span>
          <span><b className="block text-sm text-primary">{data.summary.activeElevations}</b>active</span>
          <span><b className="block text-sm text-danger">{data.summary.failedRequests}</b>failed</span>
        </div>
      </div>

      <div className="endpoint-privilege-layout grid gap-0 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="endpoint-privilege-primary min-w-0 p-4 sm:p-5">
          <section className="endpoint-privilege-region min-w-0">
            <h3 className="text-xs font-semibold">Bounded elevation policies</h3>
            <div className="mt-3">
            <DataTable<(typeof data.policies)[number]>
              ariaLabel="Bounded elevation policies"
              columns={[
                { key: "policy", header: "Policy", cell: (policy) => <><strong>{policy.name}</strong><span className="soc-table-muted block">v{policy.version} · {policy.description || "No description"}</span></> },
                { key: "target", header: "Target", cell: (policy) => <><span className="capitalize">{policy.targetKind.replaceAll("_", " ")}</span><span className="soc-table-muted block max-w-[280px] truncate" title={policy.targetValue}>{policy.targetValue}</span></> },
                { key: "approval", header: "Approval", cell: (policy) => policy.approvalMode === "policy_approved" ? "Policy pre-approved" : "Explicit approval" },
                { key: "maxTime", header: "Max time", cell: (policy) => `${policy.maximumDurationMinutes} min` },
                { key: "children", header: "Children", cell: (policy) => policy.allowChildProcessInheritance ? "Allowed" : "Blocked" },
                { key: "state", header: "State", cell: (policy) => <StatusLabel tone={policy.state === "enabled" ? "success" : "neutral"}>{policy.state}</StatusLabel> },
              ]}
              density="compact"
              emptyState={<DataState compact state="observed-zero" title="0 elevation policies" description="The policy source is available and returned zero endpoint elevation policies." />}
              getRowKey={(policy) => policy.id}
              rows={data.policies}
              showFieldbar={false}
            />
            </div>
          </section>

          <section className="endpoint-privilege-region min-w-0">
            <h3 className="text-xs font-semibold">Recent JIT requests</h3>
            <div className="mt-3">
            <DataTable<(typeof data.requests)[number]>
              ariaLabel="Recent JIT requests"
              columns={[
                { key: "requested", header: "Requested", cell: (request) => new Date(request.requestedAt).toLocaleString() },
                { key: "endpoint", header: "Endpoint", cell: (request) => <>{request.deviceId}<span className="soc-table-muted block">{request.agentId}</span></> },
                { key: "policy", header: "Policy", cell: (request) => data.policies.find((policy) => policy.id === request.policyId)?.name ?? request.policyId },
                { key: "reason", header: "Reason", cell: (request) => <span className="block max-w-[260px] truncate" title={request.reason}>{request.reason}</span> },
                { key: "expires", header: "Expires", cell: (request) => new Date(request.expiresAt).toLocaleString() },
                { key: "state", header: "State", cell: (request) => <StatusLabel tone={request.state === "active" || request.state === "completed" ? "success" : request.state === "failed" || request.state === "denied" ? "danger" : "warning"}>{request.state}</StatusLabel> },
                { key: "provider", header: "Provider", cell: (request) => request.providerState.replaceAll("_", " ") },
                { key: "decision", header: "Decision", cell: (request) => request.state === "requested" && canApprove ? <div className="flex gap-1"><Button disabled={pending} onClick={(event) => { event.stopPropagation(); void act(request.id, "approve"); }} size="sm">Approve</Button><Button disabled={pending} onClick={(event) => { event.stopPropagation(); void act(request.id, "deny"); }} size="sm" variant="danger">Deny</Button></div> : "—" },
              ]}
              density="compact"
              emptyState={<DataState compact state="no-data-window" title="No elevation requests retained" description="No JIT elevation request evidence exists in the retained window." />}
              getRowKey={(request) => request.id}
              rows={data.requests}
              showFieldbar={false}
            />
            </div>
          </section>
        </div>

        <aside className="endpoint-privilege-rail space-y-4 border-t border-border/70 p-4 sm:p-5 xl:border-l xl:border-t-0">
          <div className="rounded-xl border border-border/60 bg-background/25 p-3">
            <div className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 text-primary" /><div><strong className="text-xs">Least privilege boundary</strong><p className="mt-1 text-xs leading-5 text-muted-foreground">No wildcard target, maximum 60 minutes, no permanent Administrators-group membership, no arbitrary shell and no implicit child-process inheritance.</p></div></div>
          </div>

          {canManage ? (
            <div className="rounded-xl border border-border/60 bg-background/25 p-3">
              <h3 className="text-xs font-semibold">Create elevation policy</h3>
              <div className="mt-3 space-y-2">
                <Input aria-label="Policy name" onChange={(event) => setName(event.target.value)} placeholder="Policy name" value={name} />
                <Input aria-label="Policy description" onChange={(event) => setDescription(event.target.value)} placeholder="Purpose / business context" value={description} />
                <Select aria-label="Approval mode" onChange={(event) => setApprovalMode(event.target.value as PrivilegeApprovalMode)} value={approvalMode}><option value="support_approved">Explicit approval</option><option disabled={!canApprove} value="policy_approved">Policy pre-approved</option></Select>
                <Select aria-label="Target kind" onChange={(event) => setTargetKind(event.target.value as PrivilegeTargetKind)} value={targetKind}><option value="publisher">Publisher</option><option value="package">Package</option><option value="file_hash">Exact SHA-256</option></Select>
                <Input aria-label="Target value" onChange={(event) => setTargetValue(event.target.value)} placeholder={targetKind === "file_hash" ? "64-character SHA-256" : "Exact trusted target"} value={targetValue} />
                <div className="flex items-center gap-2"><Clock3 className="size-4 text-muted-foreground" /><Input aria-label="Maximum duration minutes" max={60} min={1} onChange={(event) => setMaximumDurationMinutes(Number(event.target.value))} type="number" value={maximumDurationMinutes} /></div>
                <Button className="w-full" disabled={pending || name.trim().length < 3 || targetValue.trim().length < 3} onClick={() => void createPolicy()} size="sm">Create bounded policy</Button>
              </div>
            </div>
          ) : null}

          {canManage && data.policies.some((policy) => policy.state === "enabled") ? (
            <div className="rounded-xl border border-border/60 bg-background/25 p-3">
              <h3 className="text-xs font-semibold">Request JIT elevation</h3>
              <div className="mt-3 space-y-2">
                <Select aria-label="Elevation policy" onChange={(event) => setPolicyId(event.target.value)} value={policyId}>{data.policies.filter((policy) => policy.state === "enabled").map((policy) => <option key={policy.id} value={policy.id}>{policy.name}</option>)}</Select>
                <Input aria-label="Agent ID" onChange={(event) => setAgentId(event.target.value)} placeholder="Managed Agent ID" value={agentId} />
                <Input aria-label="Request reason" onChange={(event) => setRequestReason(event.target.value)} placeholder="Why elevation is needed" value={requestReason} />
                <Input aria-label="Requested duration minutes" max={60} min={1} onChange={(event) => setRequestDuration(Number(event.target.value))} type="number" value={requestDuration} />
                <Button className="w-full" disabled={pending || !policyId || !agentId || requestReason.trim().length < 8} onClick={() => void createRequest()} size="sm" variant="outline">Request bounded elevation</Button>
              </div>
            </div>
          ) : null}

          <p className="rounded-xl border border-border/60 bg-background/25 p-3 text-xs leading-5 text-muted-foreground">{data.enforcementCapability.detail}</p>
          {notice ? <p className="rounded-xl border border-border/60 bg-background/35 p-3 text-xs leading-5 text-muted-foreground" role="status">{notice}</p> : null}
        </aside>
      </div>
    </section>
  );
}
