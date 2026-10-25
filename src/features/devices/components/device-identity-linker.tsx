"use client";

import { Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { createExplicitIdentityLink } from "@/services/identity-link.client";

type Candidate = { id: string; name: string; email: string };

export function DeviceIdentityLinker({
  deviceId,
  endpointUserKeys,
  candidates,
  currentUserId,
}: {
  deviceId: string;
  endpointUserKeys: string[];
  candidates: Candidate[];
  currentUserId?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [endpointUserKey, setEndpointUserKey] = useState(endpointUserKeys[0] ?? "");
  const [iamUserId, setIamUserId] = useState(currentUserId && candidates.some((item) => item.id === currentUserId) ? currentUserId : candidates[0]?.id ?? "");
  const [message, setMessage] = useState("");
  const target = useMemo(() => candidates.find((item) => item.id === iamUserId), [candidates, iamUserId]);
  if (!endpointUserKeys.length || !candidates.length) return null;

  async function linkIdentity() {
    setMessage("");
    try {
      await createExplicitIdentityLink({ endpointUserKey, deviceId, iamUserId });
      setMessage(`Linked to ${target?.name ?? iamUserId}.`);
      startTransition(() => router.refresh());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Identity link failed.");
    }
  }

  return (
    <div className="mt-3 border-t border-border/55 pt-3">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground"><Link2 className="size-3" />Explicit identity link</div>
      <p className="mt-1 text-xs leading-4 text-muted-foreground">Use only when the observed Windows identity and the IAM person are known to be the same. This audited link overrides automatic matching.</p>
      {endpointUserKeys.length > 1 ? <select className="mt-2 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs" onChange={(event) => setEndpointUserKey(event.target.value)} value={endpointUserKey}>{endpointUserKeys.map((key) => <option key={key} value={key}>{key}</option>)}</select> : <p className="mt-2 break-all rounded-lg bg-background/45 px-2 py-1.5 font-mono text-xs">{endpointUserKey}</p>}
      <select className="mt-2 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs" onChange={(event) => setIamUserId(event.target.value)} value={iamUserId}>{candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name} · {candidate.email}</option>)}</select>
      <Button className="mt-2 w-full" disabled={pending || !endpointUserKey || !iamUserId} onClick={linkIdentity} size="sm" variant="outline"><Link2 />{pending ? "Linking…" : "Link identity"}</Button>
      {message ? <p className="mt-2 text-xs text-muted-foreground" role="status">{message}</p> : null}
    </div>
  );
}
