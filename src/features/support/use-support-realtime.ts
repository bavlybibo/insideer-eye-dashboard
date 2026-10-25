"use client";

import { useEffect, useRef, useState } from "react";

import type { SupportRealtimeEvent, SupportRealtimeStatus } from "@/types/support";

type Options = {
  environmentId: string;
  onEvents: (events: SupportRealtimeEvent[]) => void;
};

type ParsedSse = { event?: string; id?: string; data?: string };

function parseFrame(value: string): ParsedSse {
  const result: ParsedSse = {};
  for (const line of value.split("\n")) {
    if (line.startsWith("event:")) result.event = line.slice(6).trim();
    else if (line.startsWith("id:")) result.id = line.slice(3).trim();
    else if (line.startsWith("data:")) result.data = `${result.data ?? ""}${line.slice(5).trim()}`;
  }
  return result;
}

export function useSupportRealtime({ environmentId, onEvents }: Options) {
  const [status, setStatus] = useState<SupportRealtimeStatus>("connecting");
  const [lastEventAt, setLastEventAt] = useState<string>();
  const callback = useRef(onEvents);
  const cursor = useRef<string | undefined>(undefined);

  useEffect(() => {
    callback.current = onEvents;
  }, [onEvents]);

  useEffect(() => {
    let stopped = false;
    let activeController: AbortController | undefined;
    let retryTimer: number | undefined;
    let backoff = 1_000;

    const documentIsHidden = () => document.visibilityState === "hidden";

    const connect = async () => {
      if (stopped || documentIsHidden()) {
        setStatus("paused");
        return;
      }
      setStatus(cursor.current ? "reconnecting" : "connecting");
      const controller = new AbortController();
      activeController = controller;
      const params = new URLSearchParams();
      if (cursor.current) params.set("after", cursor.current);
      const queryString = params.toString();
      try {
        const response = await fetch(`/api/support/events${queryString ? `?${queryString}` : ""}`, {
          cache: "no-store",
          headers: { accept: "text/event-stream", "x-environment-id": environmentId },
          signal: controller.signal,
        });
        if (!response.ok || !response.body) throw new Error("Support realtime stream unavailable.");
        setStatus("live");
        backoff = 1_000;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!stopped && !controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replaceAll("\r\n", "\n");
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";
          const batch: SupportRealtimeEvent[] = [];
          for (const raw of frames) {
            if (!raw.trim() || raw.trimStart().startsWith(":")) continue;
            const parsed = parseFrame(raw);
            if (parsed.id) cursor.current = parsed.id;
            if (parsed.event === "support.event" && parsed.data) {
              try {
                batch.push(JSON.parse(parsed.data) as SupportRealtimeEvent);
              } catch {
                /* malformed event is ignored */
              }
            }
          }
          if (batch.length) {
            setLastEventAt(batch.at(-1)?.occurredAt ?? new Date().toISOString());
            callback.current(batch);
          }
        }
      } catch {
        if (!controller.signal.aborted && !stopped) setStatus("reconnecting");
      } finally {
        if (activeController === controller) activeController = undefined;
      }
      if (!stopped && !documentIsHidden()) {
        retryTimer = window.setTimeout(() => {
          void connect();
        }, backoff);
        backoff = Math.min(backoff * 2, 15_000);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        activeController?.abort();
        if (retryTimer) window.clearTimeout(retryTimer);
        setStatus("paused");
      } else if (!activeController) {
        if (retryTimer) window.clearTimeout(retryTimer);
        void connect();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    void connect();
    return () => {
      stopped = true;
      activeController?.abort();
      if (retryTimer) window.clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [environmentId]);

  return { status, lastEventAt };
}
