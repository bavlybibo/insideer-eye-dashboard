"use client";

import { Save } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { updateEntityCriticality } from "@/services/soc.client";
import type { SocEntityCriticality, SocEntityGraphNode } from "@/types/soc";

const options: Array<{ value: SocEntityCriticality; label: string; description: string }> = [
  { value: "tier0", label: "Tier 0", description: "Crown-jewel / highest business criticality" },
  { value: "tier1", label: "Tier 1", description: "Mission-critical asset or identity" },
  { value: "tier2", label: "Tier 2", description: "Important production asset" },
  { value: "tier3", label: "Tier 3", description: "Standard business asset" },
  { value: "unclassified", label: "Unclassified", description: "No explicit business criticality assigned" },
];

export function SocEntityCriticalityEditor({ node, canManage }: { node?: SocEntityGraphNode; canManage: boolean }) {
  const router = useRouter();
  const [criticality, setCriticality] = useState<SocEntityCriticality>(node?.criticality ?? "unclassified");
  const [rationale, setRationale] = useState("");
  const [state, setState] = useState("idle");

  useEffect(() => { setCriticality(node?.criticality ?? "unclassified"); setRationale(""); setState("idle"); }, [node?.id, node?.criticality]);
  const selectedNode = node;
  if (!selectedNode) return <div className="entity-graph-empty-panel">Select an entity to inspect business criticality.</div>;

  async function save() {
    if (!canManage) return;
    const currentNode = node;
    if (!currentNode) return;
    setState("saving");
    try {
      await updateEntityCriticality({ entityType: currentNode.entityType, entityId: currentNode.id, displayName: currentNode.label, criticality, rationale });
      setState("saved");
      router.refresh();
    } catch (error) {
      setState(error instanceof Error ? error.message : "Criticality update failed.");
    }
  }

  return (
    <div className="entity-criticality-editor">
      <div><span>Business criticality</span><strong>{selectedNode.label}</strong><small>Risk {selectedNode.riskScore}/100 is independent from this classification.</small></div>
      <label>
        Criticality
        <select disabled={!canManage} value={criticality} onChange={(event) => setCriticality(event.target.value as SocEntityCriticality)}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label} — {option.description}</option>)}
        </select>
      </label>
      <label>
        Rationale
        <textarea disabled={!canManage} maxLength={800} placeholder="Why is this entity business-critical?" value={rationale} onChange={(event) => setRationale(event.target.value)} />
      </label>
      {canManage ? <Button disabled={state === "saving"} onClick={() => void save()} size="sm"><Save /> {state === "saving" ? "Saving…" : "Save criticality"}</Button> : <small>View-only: IT administrators manage criticality.</small>}
      {state !== "idle" && state !== "saving" ? <p aria-live="polite">{state === "saved" ? "Criticality saved." : state}</p> : null}
    </div>
  );
}
