import type { BehaviorWorkspaceView } from "@/types/behavior-intelligence";
import { panel, input, label, Tag } from "./workspace-presentation";

export type ObservedBehaviorActor = NonNullable<BehaviorWorkspaceView["actors"]>[number];
export const behaviorCategories = ["logon_events", "file_events", "device_events"] as const;
export function utcTime(value?: string) {
  const instant = value ? Date.parse(value) : NaN;
  return Number.isFinite(instant)
    ? new Date(instant).toISOString().replace("T", " ").replace("Z", " UTC")
    : "Not reported";
}
export function actorProofKey(actor: ObservedBehaviorActor) {
  return JSON.stringify([actor.deviceId, actor.localActor, actor.eventId]);
}
export function canUseActorProof(actor: ObservedBehaviorActor) {
  return Boolean(
    actor.deviceId.trim() &&
      actor.localActor.trim() &&
      actor.eventId.trim() &&
      actor.provider.trim() &&
      Number.isFinite(Date.parse(actor.occurredAt)) &&
      !["system", "service"].includes(actor.actorKind?.toLowerCase() ?? ""),
  );
}
export function BehaviorSourceReadiness({
  data,
  readError,
  userId,
  date,
  setUserId,
  setDate,
}: {
  data?: BehaviorWorkspaceView;
  readError?: string;
  userId: string;
  date: string;
  setUserId: (value: string) => void;
  setDate: (value: string) => void;
}) {
  const start = Date.parse(date + "T00:00:00Z");
  const end = start + 86400000;
  const rows =
    data?.status === "available"
      ? data.coverage?.filter(
          (row) =>
            (!userId.trim() || row.userId === userId.trim()) &&
            Date.parse(row.startUtc) < end &&
            Date.parse(row.endUtc) > start,
        )
      : undefined;
  const available = data?.status === "available";
  return (
    <section className={panel + " space-y-4"} aria-labelledby="behavior-source-title">
      <div>
        <h2 id="behavior-source-title" className="font-semibold">
          Source readiness
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Inspect observed identities and source intervals before preparing a closed UTC day. Delivery and heartbeat
          status do not establish complete coverage.
        </p>
      </div>
      {!available ? (
        <p role="status" className="analyst-warning">
          {data || readError
            ? "Source readiness is unavailable. Restore the evidence read and refresh."
            : "Loading source evidence…"}
        </p>
      ) : (
        <ul className="space-y-2 text-sm text-muted-foreground">
          <li>
            {data.actors === undefined
              ? "Observed actors were not provided by the API. Refresh after observed-event discovery is available."
              : !data.actors.length
                ? "No observed actor events returned. Inspect a device and collect an attributable action before binding."
                : data.actors.length + " observed actor event(s) returned. Select an event below to inspect its proof."}
          </li>
          <li>
            {data.bindings.length
              ? data.bindings.length +
                " verified actor binding(s) retained. Check the device and directory identity below."
              : "No verified actor bindings retained. An authorized identity manager must verify an observed actor below."}
          </li>
          <li>
            Native event loss: unknown in this view. Inspect device provider loss and continuity; an omitted loss
            counter is not zero.
          </li>
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Directory user ID for readiness / preparation
          <input
            className={input + " mt-1"}
            value={userId}
            maxLength={200}
            onChange={(event) => setUserId(event.target.value)}
            autoComplete="off"
            placeholder="Enter an explicit directory identity"
          />
        </label>
        <label className="block text-sm">
          Closed UTC date
          <input
            type="date"
            className={input + " mt-1"}
            value={date}
            max={new Date(Date.now() - 86400000).toISOString().slice(0, 10)}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        {userId.trim()
          ? "Directory identity: " + userId.trim() + "."
          : "All returned directory identities; enter a user ID to inspect that subject and prepare."}{" "}
        UTC window: {utcTime(Number.isFinite(start) ? new Date(start).toISOString() : undefined)} →{" "}
        {utcTime(Number.isFinite(end) ? new Date(end).toISOString() : undefined)} (end exclusive).
      </p>
      {available && userId.trim() && !data.bindings.some((binding) => binding.user_id === userId.trim()) ? (
        <p className="analyst-warning">
          No verified binding returned for this directory ID. Verify the actor mapping before preparation.
        </p>
      ) : null}
      <div className="space-y-3" aria-label="Returned daily coverage evidence">
        <h3 className="text-sm font-semibold">Provider coverage for this UTC day</h3>
        {!available ? null : data.coverage === undefined ? (
          <p role="status" className="analyst-warning">
            Coverage evidence was not provided by the API. Readiness cannot be established; inspect the source receipts.
          </p>
        ) : !rows?.length ? (
          <p role="status" className="analyst-warning">
            No coverage intervals returned for this identity / UTC day. Retain provider coverage receipts before
            preparation.
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              Returned intervals only. A reported complete interval does not prove a complete user-day across all bound
              devices. The server checks continuity, attribution and loss.
            </p>
            {behaviorCategories
              .filter((category) => !rows.some((row) => row.category === category))
              .map((category) => (
                <p key={category} className="analyst-warning text-sm">
                  {label(category)}: no coverage interval returned for this selection. Inspect the provider.
                </p>
              ))}
            <ul className="max-h-96 space-y-3 overflow-y-auto">
              {rows.map((row, index) => (
                <li
                  key={JSON.stringify([
                    row.deviceId,
                    row.userId,
                    row.category,
                    row.startUtc,
                    row.provider,
                    row.scopeHash,
                    index,
                  ])}
                  className="rounded-lg border border-border p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>{label(row.category)}</strong>
                    <Tag value={row.state} />
                  </div>
                  <p className="mt-2 break-all">
                    Device {row.deviceId} · Directory {row.userId}
                  </p>
                  <p className="mt-1 break-all">Source: {row.provider ?? "Not reported"}</p>
                  <p className="mt-1">
                    {utcTime(row.startUtc)} → {utcTime(row.endUtc)}
                  </p>
                  <p className="mt-1 break-all">Scope: {row.scopeHash ?? "Not reported"}</p>
                  {row.state !== "complete" ? (
                    <p className="mt-2 text-warning">
                      Incomplete / unsupported evidence. Resolve this provider state before relying on the day.
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
