"use client";

import {
  Check,
  CheckCircle2,
  Clipboard,
  Clock3,
  KeyRound,
  LoaderCircle,
  RadioTower,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { TextMetadata, TextSecondary, TextTechnical } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { AgentSectionHeading } from "@/features/agents/components/agent-experience-primitives";
import { createAgentEnrollment, requestAgentEnrollmentAction } from "@/services/agent.client";
import type {
  AgentEnrollmentContract,
  AgentEnrollmentRequest,
  AgentManagementWorkspaceData,
} from "@/types/agent-management";

const enrollmentStages = [
  { id: "scope", label: "Scope" },
  { id: "policy", label: "Policy" },
  { id: "secret", label: "One-time secret" },
  { id: "heartbeat", label: "First heartbeat" },
] as const;

export function AgentEnrollmentDrawer({
  open,
  onOpenChange,
  data,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: AgentManagementWorkspaceData;
}) {
  const router = useRouter();
  const options = data.enrollment;
  const [form, setForm] = useState<AgentEnrollmentRequest>({
    os: options.supportedOs[0] ?? "windows",
    architecture: options.supportedArchitectures[0] ?? "x64",
    channel: options.supportedChannels[0] ?? "stable",
    policyId: options.defaultPolicyId,
    departmentId: options.defaultDepartmentId,
    siteId: options.defaultSiteId,
    environmentId: data.environmentId,
    enrollmentMethod: "manual",
    expiresInMinutes: options.contractExpiryOptions[1] ?? 30,
    reason: "Enroll a managed endpoint into the privacy-first Agent Control Plane.",
    idempotencyKey: crypto.randomUUID(),
  });
  const [contract, setContract] = useState<AgentEnrollmentContract | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!contract) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [contract]);

  const remaining = useMemo(() => contract
    ? Math.max(0, Math.floor((new Date(contract.expiresAt).getTime() - now) / 1000))
    : 0, [contract, now]);

  function close(value: boolean) {
    if (!value) {
      setContract(null);
      setNotice("");
      setError("");
      setForm((current) => ({ ...current, idempotencyKey: crypto.randomUUID() }));
    }
    onOpenChange(value);
  }

  async function create() {
    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await createAgentEnrollment(form);
      setContract(response.resource ?? null);
      setNotice(response.message);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Enrollment contract could not be created.");
    } finally {
      setPending(false);
    }
  }

  async function copy(value: string, label: string) {
    await navigator.clipboard.writeText(value);
    setNotice(`${label} copied. Treat the one-time token as secret material.`);
  }

  async function cancel() {
    if (!contract) return;
    setPending(true);
    setError("");
    try {
      await requestAgentEnrollmentAction({
        action: "cancel",
        enrollmentId: contract.id,
        reason: "Cancel unused Agent enrollment contract.",
        idempotencyKey: crypto.randomUUID(),
      });
      setNotice("Enrollment cancelled. The token can no longer be exchanged.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Enrollment could not be cancelled.");
    } finally {
      setPending(false);
    }
  }

  const footer = (
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" onClick={() => close(false)}>Close</Button>
      {contract ? (
        <Button variant="outline" disabled={pending} onClick={cancel}>Cancel contract</Button>
      ) : (
        <Button disabled={pending || form.reason.trim().length < 10} onClick={create}>
          {pending ? <LoaderCircle className="animate-spin" /> : <RadioTower />}
          Create one-time contract
        </Button>
      )}
    </div>
  );

  return (
    <Drawer
      open={open}
      onOpenChange={close}
      title={contract ? "One-time Agent enrollment" : "Prepare Agent enrollment"}
      description="Create a persisted bootstrap contract for the Native Endpoint Agent. The raw token is returned once only."
      eyebrow="Agent Control Plane"
      level="investigation"
      footer={footer}
    >
      <div className="agent-enrollment-wizard pb-1">
        <div className="agent-enrollment-wizard-track mb-6 grid grid-cols-4" aria-label="Enrollment flow">
          {enrollmentStages.map((stage, index) => {
            const activeIndex = contract ? 2 : 0;
            const mode = index < activeIndex ? "complete" : index === activeIndex ? "current" : "future";
            return <div key={stage.id} data-mode={mode}><span>{mode === "complete" ? <Check /> : index + 1}</span><small>{stage.label}</small></div>;
          })}
        </div>

        {!contract ? (
          <div className="space-y-6">
            <div className="agent-enrollment-boundary flex items-start gap-3 rounded-xl border border-info/25 bg-info/5 p-4">
              <ShieldCheck />
              <div>
                <strong>Backend-mediated enrollment</strong>
                <TextSecondary>The browser creates an enrollment intent through Backend Core. It never communicates directly with the endpoint and never stores Agent credentials.</TextSecondary>
              </div>
            </div>

            <section className="agent-enrollment-form-section ie-divider-top pt-5">
              <AgentSectionHeading eyebrow="1 · Endpoint identity" title="Where will this Agent belong?" description="Define the future endpoint identity and assignment before generating secret material." />
              <div className="agent-enrollment-form-grid mt-4 grid gap-4 sm:grid-cols-2">
                <label>Hostname<Input value={form.hostname ?? ""} onChange={(event) => setForm({ ...form, hostname: event.target.value })} placeholder="LAB-WIN-01" /></label>
                <label>Operating system<Select value={form.os} onChange={(event) => setForm({ ...form, os: event.target.value as AgentEnrollmentRequest["os"] })}>{options.supportedOs.map((item) => <option key={item} value={item}>{item}</option>)}</Select></label>
                <label>Architecture<Select value={form.architecture} onChange={(event) => setForm({ ...form, architecture: event.target.value as AgentEnrollmentRequest["architecture"] })}>{options.supportedArchitectures.map((item) => <option key={item} value={item}>{item}</option>)}</Select></label>
                <label>Release channel<Select value={form.channel} onChange={(event) => setForm({ ...form, channel: event.target.value as AgentEnrollmentRequest["channel"] })}>{options.supportedChannels.map((item) => <option key={item} value={item}>{item}</option>)}</Select></label>
              </div>
            </section>

            <section className="agent-enrollment-form-section ie-divider-top pt-5">
              <AgentSectionHeading eyebrow="2 · Governance" title="Which policy and scope apply?" description="The contract binds the Agent to this tenant, environment, department, site and policy." />
              <div className="agent-enrollment-form-grid mt-4 grid gap-4 sm:grid-cols-2">
                <label>Policy<Select value={form.policyId} onChange={(event) => setForm({ ...form, policyId: event.target.value })}>{options.policies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</Select></label>
                <label>Department<Select value={form.departmentId} onChange={(event) => setForm({ ...form, departmentId: event.target.value })}>{options.departments.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</Select></label>
                <label>Site<Select value={form.siteId} onChange={(event) => setForm({ ...form, siteId: event.target.value })}>{options.sites.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</Select></label>
                <label>Contract expiry<Select value={form.expiresInMinutes} onChange={(event) => setForm({ ...form, expiresInMinutes: Number(event.target.value) })}>{options.contractExpiryOptions.map((item) => <option key={item} value={item}>{item} minutes</option>)}</Select></label>
              </div>
              <label className="mt-4 block">Business reason<Input value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} /></label>
            </section>

            <div className="agent-enrollment-preview flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
              <Sparkles />
              <div>
                <strong>Contract preview</strong>
                <p>{form.hostname || "Unnamed endpoint"} · {form.os} {form.architecture} · {form.channel} · policy {form.policyId}</p>
                <TextMetadata>{options.secureStorageNotice}</TextMetadata>
              </div>
            </div>
          </div>
        ) : (
          <div className="agent-secret-contract grid gap-4">
            <div className="agent-secret-contract-hero flex items-center justify-between gap-4 rounded-2xl bg-muted/40 p-5">
              <div>
                <StatusLabel tone="warning"><Clock3 /> Expires in {Math.floor(remaining / 60)}m {remaining % 60}s</StatusLabel>
                <h2>Capture the one-time secret now.</h2>
                <TextSecondary>After this drawer closes or the page refreshes, Backend Core returns only the prefix, state, expiration and audit reference.</TextSecondary>
              </div>
              <span className="agent-secret-vault grid size-16 shrink-0 place-items-center rounded-full border border-warning/30 bg-warning/10 text-warning [&_svg]:size-6"><KeyRound /></span>
            </div>

            <div className="agent-secret-field rounded-xl ie-outline bg-muted/25 p-4">
              <div><span>Enrollment token</span><StatusLabel tone="danger">Shown once</StatusLabel></div>
              {contract.enrollmentToken ? (
                <div className="agent-secret-input mt-3 flex gap-2"><Input readOnly value={contract.enrollmentToken} className="font-mono" /><Button size="icon" variant="outline" aria-label="Copy enrollment token" onClick={() => copy(contract.enrollmentToken!, "Enrollment token")}><Clipboard /></Button></div>
              ) : <p>Raw token is no longer available.</p>}
            </div>

            <div className="agent-bootstrap-command rounded-xl ie-outline bg-muted/25 p-4">
              <div><span>Agent connection command</span><span className="ie-inline-meta">{options.monitoringOnly ? "Run in the verified Windows pilot folder" : contract.os === "windows" ? "Run from elevated PowerShell after installing the signed Agent MSI" : "Run on the enrolled platform"}</span></div>
              <pre>{contract.command}</pre>
              <Button variant="outline" onClick={() => copy(contract.command, "Bootstrap command")}><Clipboard /> Copy command</Button>
              <TextMetadata>
                {options.monitoringOnly
                  ? "Use the computer name on the approved certificate roster. Enter the one-time token only at the secure prompt."
                  : contract.os === "windows"
                    ? "Use the installed enrollment command above. Legacy connector assets are compatibility-only."
                    : "Use the installed endpoint package that matches the selected platform."}
              </TextMetadata>
            </div>

            <dl className="agent-contract-metadata grid gap-3 sm:grid-cols-2">
              <div><dt>Enrollment ID</dt><dd><TextTechnical>{contract.id}</TextTechnical></dd></div>
              <div><dt>Policy</dt><dd>{contract.policyId}</dd></div>
              <div><dt>Certificate mode</dt><dd>{options.monitoringOnly ? "Device mTLS" : contract.certificateMode}</dd></div>
              <div><dt>Token prefix</dt><dd><TextTechnical>{contract.tokenPrefix}</TextTechnical></dd></div>
              <div><dt>API base</dt><dd>{contract.apiBaseUrl}</dd></div>
              <div><dt>Audit</dt><dd><TextTechnical>{contract.auditReference}</TextTechnical></dd></div>
            </dl>

            <div className="agent-enrollment-assurance flex items-start gap-2 rounded-xl border border-success/25 bg-success/5 p-3 text-sm text-success"><CheckCircle2 /><span>Raw token is not persisted; only a secure hash and non-sensitive display prefix are stored.</span></div>
          </div>
        )}

        {notice ? <div className="agent-operation-notice mt-5 flex items-start gap-2 rounded-xl border border-info/25 bg-info/5 p-3 text-sm"><Check /><span>{notice}</span></div> : null}
        {error ? <div className="agent-operation-error mt-5 rounded-xl border border-danger/25 bg-danger/5 p-3 text-sm text-danger">{error}</div> : null}
      </div>
    </Drawer>
  );
}
