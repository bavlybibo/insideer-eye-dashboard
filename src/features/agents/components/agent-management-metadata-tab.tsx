"use client";

import { Save, Tags } from "lucide-react";
import { useEffect, useState } from "react";

import { PageSurface, Section } from "@/components/experience/surfaces";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { AgentSectionHeading } from "@/features/agents/components/agent-experience-primitives";
import {
  getAgentManagementMetadata,
  updateAgentManagementMetadata,
} from "@/services/agent.client";
import type {
  AgentManagementMetadata,
  AgentManagementMetadataUpdate,
} from "@/types/agent-management-metadata";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";

type MetadataForm = {
  displayName: string;
  alias: string;
  assetLabel: string;
  tags: string;
  notes: string;
  businessOwner: string;
  team: string;
  siteOverride: string;
  businessCriticality: AgentManagementMetadata["businessCriticality"];
  updateReason: string;
};

const emptyMetadata: MetadataForm = {
  displayName: "", alias: "", assetLabel: "", tags: "", notes: "", businessOwner: "",
  team: "", siteOverride: "", businessCriticality: "standard" as const, updateReason: "",
};

export function AgentManagementMetadataTab({ agent, canManage }: {
  agent: ManagedAgentRecord;
  canManage: boolean;
}) {
  const [metadata, setMetadata] = useState<AgentManagementMetadata | null>();
  const [form, setForm] = useState<MetadataForm>(emptyMetadata);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    getAgentManagementMetadata(agent.id)
      .then((value) => {
        setMetadata(value);
        setForm({
          displayName: value?.displayName ?? "", alias: value?.alias ?? "",
          assetLabel: value?.assetLabel ?? "", tags: value?.tags.join(", ") ?? "",
          notes: value?.notes ?? "", businessOwner: value?.businessOwner ?? "",
          team: value?.team ?? "", siteOverride: value?.siteOverride ?? "",
          businessCriticality: value?.businessCriticality ?? "standard", updateReason: "",
        });
      })
      .catch((cause) => setMessage(cause instanceof Error ? cause.message : "Metadata query failed."));
  }, [agent.id]);

  async function save() {
    setPending(true);
    setMessage(undefined);
    try {
      const input: AgentManagementMetadataUpdate = {
        ...form,
        tags: form.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
        expectedVersion: metadata?.version ?? 0,
      };
      setMetadata(await updateAgentManagementMetadata(agent.id, input));
      setForm((current) => ({ ...current, updateReason: "" }));
      setMessage("Management metadata saved with a retained audit record.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Metadata update failed.");
    } finally {
      setPending(false);
    }
  }

  const field = (key: keyof typeof form, label: string, placeholder: string) => (
    <label className="grid gap-1.5 text-xs font-medium">
      {label}
      <Input disabled={!canManage} value={form[key]} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} placeholder={placeholder} />
    </label>
  );

  return (
    <PageSurface>
      <Section className="px-5 sm:px-6">
        <AgentSectionHeading
          eyebrow="Server-owned metadata"
          title="Endpoint business context"
          description="These labels never rename or overwrite Agent ID, device identity, credential identity, enrollment identity, hostname, or Agent-reported facts."
        />
        {metadata === undefined && !message ? <DataState compact state="loading" title="Loading management metadata" description="Reading the current optimistic-concurrency version." /> : null}
        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {field("displayName", "Display name", agent.hostname)}
          {field("alias", "Alias", "SOC workstation")}
          {field("assetLabel", "Asset label", "ASSET-1042")}
          {field("businessOwner", "Business owner", "Owner or service")}
          {field("team", "Team", "Endpoint Engineering")}
          {field("siteOverride", "Site override", agent.siteName)}
          <label className="grid gap-1.5 text-xs font-medium">
            Business criticality
            <Select disabled={!canManage} value={form.businessCriticality} onChange={(event) => setForm((current) => ({ ...current, businessCriticality: event.target.value as typeof current.businessCriticality }))}>
              <option value="low">Low</option><option value="standard">Standard</option>
              <option value="high">High</option><option value="critical">Critical</option>
            </Select>
          </label>
          <label className="grid gap-1.5 text-xs font-medium sm:col-span-2">
            <span className="flex items-center gap-1"><Tags className="size-3.5" /> Tags</span>
            <Input disabled={!canManage} value={form.tags} onChange={(event) => setForm((current) => ({ ...current, tags: event.target.value }))} placeholder="finance, executive, tier-0" />
          </label>
          <label className="grid gap-1.5 text-xs font-medium sm:col-span-2 xl:col-span-3">
            Notes
            <textarea className="min-h-24 rounded-lg border border-border bg-input p-3 text-sm" disabled={!canManage} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} />
          </label>
          <label className="grid gap-1.5 text-xs font-medium sm:col-span-2 xl:col-span-3">
            Change reason
            <Input disabled={!canManage} value={form.updateReason} onChange={(event) => setForm((current) => ({ ...current, updateReason: event.target.value }))} placeholder="Explain the operational reason for this metadata change" />
          </label>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">Version {metadata?.version ?? 0} · last updated {metadata?.updatedAt ?? "never"}</p>
          <Button disabled={!canManage || pending || form.updateReason.trim().length < 10} onClick={save}>
            <Save /> {pending ? "Saving…" : "Save metadata"}
          </Button>
        </div>
        {message ? <p className="mt-3 text-xs text-muted-foreground">{message}</p> : null}
      </Section>
    </PageSurface>
  );
}
