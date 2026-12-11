"use client";
import Link from "next/link";
import { FileSearch } from "lucide-react";
import { useState } from "react";
import { input, action, Tag } from "./workspace-presentation";
import type { BehaviorWorkspaceView } from "@/types/behavior-intelligence";
import { actorProofKey, canUseActorProof, utcTime } from "./source-readiness";

export function BehaviorObservedActors({
  data,
  canBind,
  busy,
  mutate,
}: {
  data?: BehaviorWorkspaceView;
  canBind: boolean;
  busy: boolean;
  mutate: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [proofKey, setProofKey] = useState("");
  const [directoryUserId, setDirectoryUserId] = useState("");
  const [query, setQuery] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const available = data?.status === "available";
  const actors = available ? (data.actors ?? []) : [];
  const candidate = actors.find((actor) => actorProofKey(actor) === proofKey);
  const matches = actors.filter((actor) =>
    [actor.localActor, actor.deviceId, actor.eventId, actor.provider]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const bindings = candidate
    ? data?.bindings.filter(
        (binding) => binding.device_id === candidate.deviceId && binding.local_actor === candidate.localActor,
      )
    : [];
  const canSubmit = Boolean(
    available && canBind && !busy && candidate && canUseActorProof(candidate) && directoryUserId.trim(),
  );
  return (
    <details className="analyst-disclosure" open>
      <summary>
        <FileSearch className="size-4" />
        Verify observed actor identity
      </summary>
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Select an actual observed event. Device ownership and session presence do not prove an action&apos;s actor.
          Directory identity is entered explicitly; the server validates the active user and scoped proof.
        </p>
        {!canBind ? (
          <p role="status" className="analyst-warning">
            Identity binding requires users.manage permission. Observations are read-only.
          </p>
        ) : null}
        {!available || data.actors === undefined || !actors.length ? (
          <p role="status" className="text-sm text-muted-foreground">
            {!available
              ? "Observed actor evidence is unavailable."
              : data.actors === undefined
                ? "The API has not supplied observed actor candidates."
                : "No observed actor events returned. Inspect a device provider, then refresh evidence."}
          </p>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!canSubmit || !candidate) return;
              void mutate({
                operation: "bind",
                deviceId: candidate.deviceId,
                localActor: candidate.localActor,
                userId: directoryUserId.trim(),
                proofEventId: candidate.eventId,
              });
            }}
          >
            <label className="block text-sm">
              Find observed actor / device / event / source
              <input
                type="search"
                className={input + " mt-1"}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <label className="block text-sm">
              Observed actor proof
              <select
                className={input + " mt-1"}
                value={proofKey}
                required
                onChange={(event) => {
                  setProofKey(event.target.value);
                  setDirectoryUserId("");
                  setCopyStatus("");
                }}
              >
                <option value="">Select an observed event…</option>
                {candidate && !matches.includes(candidate) ? (
                  <option value={actorProofKey(candidate)}>
                    {candidate.localActor} · {candidate.eventId} (selected)
                  </option>
                ) : null}
                {matches.map((actor) => (
                  <option key={actorProofKey(actor)} value={actorProofKey(actor)} disabled={!canUseActorProof(actor)}>
                    {actor.localActor} · {actor.deviceId} · {actor.provider} · {utcTime(actor.occurredAt)} ·{" "}
                    {actor.eventId}
                    {!canUseActorProof(actor) ? " · ineligible actor proof" : ""}
                  </option>
                ))}
              </select>
            </label>
            {!matches.length ? (
              <p role="status" className="text-xs">
                No observations match this search.
              </p>
            ) : null}
            {candidate ? (
              <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
                <p className="break-all">
                  <strong>Observed local actor:</strong> {candidate.localActor}
                </p>
                <p>Actor kind: {candidate.actorKind ?? "Not reported"}</p>
                <p className="break-all">Source: {candidate.provider}</p>
                <p>Observed: {utcTime(candidate.occurredAt)}</p>
                <Link className="block break-all underline" href={"/devices/" + encodeURIComponent(candidate.deviceId)}>
                  Investigate device {candidate.deviceId} →
                </Link>
                <label className="block">
                  Proof event ID (select to copy)
                  <input
                    className={input + " mt-1 font-mono"}
                    value={candidate.eventId}
                    readOnly
                    onFocus={(event) => event.currentTarget.select()}
                  />
                </label>
                <button
                  type="button"
                  className="analyst-secondary-button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(candidate.eventId);
                      setCopyStatus("Proof event ID copied.");
                    } catch (error) {
                      setCopyStatus(
                        error instanceof Error
                          ? error.message
                          : "Copy failed. Select the proof event ID to copy manually.",
                      );
                    }
                  }}
                >
                  Copy proof event ID
                </button>
                {copyStatus ? <p role="status">{copyStatus}</p> : null}
                {bindings?.length ? (
                  bindings.map((binding) => (
                    <p className="break-all" key={binding.user_id}>
                      <Tag value="verified" /> Directory {binding.user_id} · verified by {binding.verified_by}
                    </p>
                  ))
                ) : (
                  <p>No verified binding returned for this actor.</p>
                )}
              </div>
            ) : null}
            <label className="block text-sm">
              Directory user ID to bind
              <input
                className={input + " mt-1"}
                value={directoryUserId}
                required
                maxLength={200}
                disabled={!canBind || busy}
                autoComplete="off"
                placeholder="Enter the verified directory user ID"
                onChange={(event) => setDirectoryUserId(event.target.value)}
              />
            </label>
            <button className={action} disabled={!canSubmit}>
              Retain verified binding
            </button>
            <p className="text-xs text-muted-foreground">
              The selected device, local actor and proof event are submitted together. Rejection reasons appear in the
              workspace.
            </p>
          </form>
        )}
        {available && data.bindings.length ? (
          <details>
            <summary className="cursor-pointer text-sm">Retained verified bindings ({data.bindings.length})</summary>
            <ul className="mt-2 max-h-48 space-y-2 overflow-y-auto text-xs">
              {data.bindings.map((binding) => (
                <li
                  className="break-all"
                  key={JSON.stringify([binding.device_id, binding.local_actor, binding.user_id])}
                >
                  <Link className="underline" href={"/devices/" + encodeURIComponent(binding.device_id)}>
                    {binding.device_id}
                  </Link>
                  {" · "}
                  {binding.local_actor} → {binding.user_id} · verified by {binding.verified_by}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </details>
  );
}
