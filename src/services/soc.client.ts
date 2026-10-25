import type { SocEntityCriticality, SocEntityType } from "@/types/soc";

type EntityCriticalityUpdate = {
  entityType: SocEntityType;
  entityId: string;
  displayName?: string;
  criticality: SocEntityCriticality;
  rationale: string;
};

export async function updateEntityCriticality(input: EntityCriticalityUpdate) {
  const response = await fetch("/api/soc/entity-criticality", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message ?? "Criticality update failed.");
  return payload?.data?.resource;
}
