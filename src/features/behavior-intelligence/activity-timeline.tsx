"use client";

import Link from "next/link";
import { useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import type { BehaviorAnalysisView } from "@/types/behavior-intelligence";
import { behaviorCategories, utcTime } from "./source-readiness";
import { input, label, Tag } from "./workspace-presentation";

const categoryTone = { logon_events: "text-primary", file_events: "text-warning", device_events: "text-success" };

export function BehaviorActivityTimeline({ analysis }: { analysis: BehaviorAnalysisView }) {
  const [category, setCategory] = useState("");
  const [bucketAt, setBucketAt] = useState("");
  const [query, setQuery] = useState("");
  const [eventId, setEventId] = useState("");
  const activity = analysis.record.activity;
  if (!activity)
    return (
      <p className="mt-4 text-xs text-muted-foreground">
        Event timeline not supplied for this analysis. Source references remain available below.
      </p>
    );
  const timeline = activity.timeline.toSorted((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const categories = behaviorCategories.filter((key) => !category || key === category);
  const values = timeline
    .flatMap((bucket) => categories.map((key) => bucket[key]))
    .filter((value) => Number.isFinite(value) && value >= 0);
  const maximum = Math.max(1, ...values);
  const activeIndex = timeline.findIndex((bucket) => bucket.at === bucketAt);
  const activeBucket = timeline[activeIndex];
  const nextBucket = timeline[activeIndex + 1];
  const bucketStart = activeBucket ? Date.parse(activeBucket.at) : NaN;
  const bucketEnd = nextBucket
    ? Date.parse(nextBucket.at)
    : analysis.record.window
      ? Date.parse(analysis.record.window.endUtc)
      : Date.parse(analysis.analysis_date + "T00:00:00Z") + 86_400_000;
  const events = activity.events.filter(
    (event) =>
      (!category || event.category === category) &&
      (!activeBucket || (Date.parse(event.occurredAt) >= bucketStart && Date.parse(event.occurredAt) < bucketEnd)) &&
      `${event.eventId} ${event.eventType} ${event.deviceId}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const selected = events.find((event) => JSON.stringify([event.deviceId, event.eventId]) === eventId);
  type Event = (typeof events)[number];
  const columns: DataTableColumn<Event>[] = [
    {
      key: "at",
      header: "Observed (UTC)",
      priority: "primary",
      cell: (event) => (
        <button
          type="button"
          className="text-left text-xs underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-primary"
          onClick={() => setEventId(JSON.stringify([event.deviceId, event.eventId]))}
        >
          {utcTime(event.occurredAt)}
        </button>
      ),
    },
    {
      key: "event",
      header: "Event",
      cell: (event) => (
        <div className="text-xs">
          <p className="break-all">{event.eventType}</p>
          <span className="text-muted-foreground">{label(event.category)}</span>
        </div>
      ),
    },
    {
      key: "source",
      header: "Source",
      cell: (event) => (
        <Link className="break-all text-xs underline" href={"/devices/" + encodeURIComponent(event.deviceId)}>
          {event.deviceId} →
        </Link>
      ),
    },
  ];
  return (
    <section className="mt-5 space-y-3 border-t border-border pt-4" aria-label="Actual observed activity timeline">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Observed activity</h3>
        <span className="text-xs text-muted-foreground">
          {timeline.length} returned buckets · {activity.events.length}
          {analysis.record.activityEventCount !== undefined ? ` of ${analysis.record.activityEventCount}` : ""} event
          references
        </span>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter activity category">
        {["", ...behaviorCategories].map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={category === key}
            className={
              "analyst-secondary-button " + (category === key ? "border-primary text-primary" : "text-muted-foreground")
            }
            onClick={() => {
              setCategory(key);
              setEventId("");
            }}
          >
            {key ? label(key) : "All categories"}
          </button>
        ))}
      </div>
      {timeline.length ? (
        <figure>
          <div className="overflow-x-auto pb-2">
            <div
              className="flex h-32 min-w-full items-stretch gap-1 border-b border-border"
              style={{ minWidth: timeline.length * 14 }}
            >
              {timeline.map((bucket) => (
                <button
                  type="button"
                  key={bucket.at}
                  className={
                    "flex min-w-3 flex-1 items-end justify-center gap-px rounded-t border px-px pb-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " +
                    (bucketAt === bucket.at ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted")
                  }
                  aria-pressed={bucketAt === bucket.at}
                  aria-label={`${utcTime(bucket.at)}: ${categories.map((key) => `${label(key)} ${Number.isFinite(bucket[key]) ? bucket[key] : "unavailable"}`).join(", ")}`}
                  title={`${utcTime(bucket.at)} · ${categories.map((key) => `${label(key)}: ${Number.isFinite(bucket[key]) ? bucket[key] : "unavailable"}`).join(" · ")}`}
                  onClick={() => {
                    setBucketAt(bucketAt === bucket.at ? "" : bucket.at);
                    setEventId("");
                  }}
                >
                  {categories.map((key) =>
                    Number.isFinite(bucket[key]) && bucket[key] >= 0 ? (
                      <span
                        key={key}
                        aria-hidden="true"
                        className={"block w-full max-w-4 self-end bg-current " + categoryTone[key]}
                        style={{ height: `${(bucket[key] / maximum) * 100}%` }}
                      />
                    ) : null,
                  )}
                </button>
              ))}
            </div>
          </div>
          <figcaption className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
            <span>{utcTime(timeline[0].at)}</span>
            <span>{utcTime(timeline.at(-1)?.at)}</span>
          </figcaption>
          <div className="mt-2 flex flex-wrap gap-3 text-xs">
            {categories.map((key) => (
              <span key={key} className={categoryTone[key]}>
                ● {label(key)}
              </span>
            ))}
            <span className="text-muted-foreground">
              Select a bucket to inspect its events. Heights use actual counts.
            </span>
          </div>
        </figure>
      ) : (
        <p className="text-xs text-muted-foreground">No activity buckets returned.</p>
      )}
      {activeBucket ? (
        <div className="space-y-2 text-xs">
          <p>
            {utcTime(activeBucket.at)} →{" "}
            {utcTime(Number.isFinite(bucketEnd) ? new Date(bucketEnd).toISOString() : undefined)}
          </p>
          <div className="flex flex-wrap gap-3">
            {categories.map((key) => (
              <span key={key}>
                {label(key)}: <strong>{Number.isFinite(activeBucket[key]) ? activeBucket[key] : "Unavailable"}</strong>
              </span>
            ))}
            <button type="button" className="text-primary underline" onClick={() => setBucketAt("")}>
              Clear time filter
            </button>
          </div>
        </div>
      ) : null}
      <label className="block">
        <span className="sr-only">Find retained events</span>
        <input
          type="search"
          className={input}
          value={query}
          placeholder="Find event type, ID or device…"
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="max-h-72 overflow-auto">
        <DataTable
          density="compact"
          rows={events}
          columns={columns}
          getRowKey={(event) => JSON.stringify([event.deviceId, event.eventId])}
          getRowLabel={(event) => event.eventId}
          showFieldbar={false}
          ariaLabel="Retained observed events"
          onRowClick={(event) => setEventId(JSON.stringify([event.deviceId, event.eventId]))}
          rowAriaSelected={(event) => JSON.stringify([event.deviceId, event.eventId]) === eventId}
          emptyState={
            <p className="py-3 text-xs text-muted-foreground">
              No returned events match this category, time and search.
            </p>
          }
        />
      </div>
      {selected ? (
        <div className="space-y-2 rounded border border-border p-3 text-xs">
          <Tag value={selected.category} />
          <p className="break-all font-medium">{selected.eventType}</p>
          <p>{utcTime(selected.occurredAt)}</p>
          <p className="break-all font-mono">Event ID: {selected.eventId}</p>
          <Link className="underline" href={"/devices/" + encodeURIComponent(selected.deviceId)}>
            Inspect source device →
          </Link>
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {analysis.record.activityEventsTruncated ? "Event references are truncated. " : ""}Returned evidence only;
        missing buckets and omitted events are not zero activity.
      </p>
    </section>
  );
}
