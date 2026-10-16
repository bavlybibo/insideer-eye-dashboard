"use client";

import { CheckCircle2, CircleUserRound, Clock3, RotateCcw, ShieldX, UserCheck } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import type { RegistrationAccessRequest, RegistrationRequestAction } from "@/types/auth";

function tone(status: RegistrationAccessRequest["status"]) {
  if (status === "fulfilled") return "success" as const;
  if (status === "rejected") return "danger" as const;
  if (status === "reviewed") return "info" as const;
  return "warning" as const;
}

function relative(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

export function AccessRequestQueue({ requests }: { requests: RegistrationAccessRequest[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selectedId, setSelectedId] = useState(requests[0]?.id ?? "");
  const [notes, setNotes] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>();
  const selected = requests.find((request) => request.id === selectedId) ?? requests[0];
  const pendingCount = useMemo(() => requests.filter((request) => request.status === "pending").length, [requests]);

  async function apply(action: RegistrationRequestAction) {
    if (!selected) return;
    setNotice(undefined);
    const response = await fetch(`/api/admin/access-requests/${encodeURIComponent(selected.id)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, notes: notes.trim() }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setNotice({ ok: false, text: body?.error?.message ?? "Access request update failed." });
      return;
    }
    setNotes("");
    setNotice({ ok: true, text: action === "mark_fulfilled" ? "Request marked fulfilled after external provisioning." : "Access request updated." });
    startTransition(() => router.refresh());
  }

  return (
    <section className="mt-4 overflow-hidden rounded-2xl border border-border/70 bg-card/58">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3 sm:px-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Governed onboarding</p>
          <div className="mt-1 flex items-center gap-2"><h2 className="text-sm font-semibold">Access requests</h2><StatusLabel tone={pendingCount ? "warning" : "success"}>{pendingCount} pending</StatusLabel></div>
        </div>
        <p className="max-w-xl text-right text-xs leading-5 text-muted-foreground">Review only. This workflow never creates a password or bypasses the enterprise identity provider.</p>
      </div>

      {!requests.length ? (
        <DataState className="m-4" compact state="observed-zero" title="0 access requests" description="The request source is available and returned zero submitted access requests." />
      ) : (
        <div className="grid lg:grid-cols-[22rem_minmax(0,1fr)]">
          <div className="max-h-80 overflow-y-auto border-b border-border/60 p-2 lg:border-b-0 lg:border-r">
            {requests.map((request) => (
              <button
                className={`mb-1 w-full rounded-xl border p-3 text-left transition ${request.id === selected?.id ? "border-primary/35 bg-primary/[0.07]" : "border-transparent hover:border-border hover:bg-accent/35"}`}
                key={request.id}
                onClick={() => { setSelectedId(request.id); setNotes(request.reviewNotes ?? ""); setNotice(undefined); }}
                type="button"
              >
                <div className="flex items-start gap-2">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/8 text-primary"><CircleUserRound className="size-4" /></span>
                  <span className="min-w-0 flex-1"><strong className="block truncate text-xs">{request.fullName}</strong><small className="block truncate text-xs text-muted-foreground">{request.email}</small></span>
                  <StatusLabel tone={tone(request.status)}>{request.status}</StatusLabel>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground"><span>{request.department || request.organization || "No team supplied"}</span><span>{relative(request.lastRequestedAt)}</span></div>
              </button>
            ))}
          </div>

          {selected ? (
            <div className="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><strong className="text-sm">{selected.fullName}</strong><p className="mt-1 text-xs text-muted-foreground">{selected.email} · submitted {selected.requestCount} time{selected.requestCount === 1 ? "" : "s"}</p></div>
                <StatusLabel tone={tone(selected.status)}>{selected.status}</StatusLabel>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border/60 bg-background/30 p-3"><span className="text-xs uppercase tracking-[.12em] text-muted-foreground">Organization</span><p className="mt-1 text-xs font-medium">{selected.organization || "Not supplied"}</p></div>
                <div className="rounded-xl border border-border/60 bg-background/30 p-3"><span className="text-xs uppercase tracking-[.12em] text-muted-foreground">Department / team</span><p className="mt-1 text-xs font-medium">{selected.department || "Not supplied"}</p></div>
              </div>
              <div className="mt-3 rounded-xl border border-border/60 bg-background/30 p-3"><span className="text-xs uppercase tracking-[.12em] text-muted-foreground">Requested access / business reason</span><p className="mt-1 whitespace-pre-wrap text-xs leading-5">{selected.accessReason}</p></div>
              <label className="mt-3 block text-xs font-medium">Review notes<textarea className="mt-1 min-h-20 w-full resize-y rounded-xl border border-border bg-background/60 px-3 py-2 text-xs outline-none focus:border-primary/45" maxLength={1000} onChange={(event) => setNotes(event.target.value)} placeholder="Optional administrative note. Do not paste credentials or secrets." value={notes} /></label>
              {notice ? <div className={`mt-3 rounded-lg border px-3 py-2 text-xs ${notice.ok ? "border-success/25 bg-success/[0.05]" : "border-danger/25 bg-danger/[0.05]"}`}>{notice.text}</div> : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {selected.status === "pending" ? <Button disabled={pending} onClick={() => apply("mark_reviewed")} size="sm" variant="outline"><UserCheck />Mark reviewed</Button> : null}
                {selected.status !== "fulfilled" ? <Button disabled={pending} onClick={() => apply("mark_fulfilled")} size="sm"><CheckCircle2 />Mark fulfilled</Button> : null}
                {selected.status !== "rejected" && selected.status !== "fulfilled" ? <Button disabled={pending} onClick={() => apply("reject")} size="sm" variant="danger"><ShieldX />Reject</Button> : null}
                {selected.status === "rejected" || selected.status === "fulfilled" ? <Button disabled={pending} onClick={() => apply("reopen")} size="sm" variant="outline"><RotateCcw />Reopen</Button> : null}
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3 className="size-3" />Last requested {new Date(selected.lastRequestedAt).toLocaleString()}. Fulfilled means an administrator confirms provisioning happened outside this public workflow.</p>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
