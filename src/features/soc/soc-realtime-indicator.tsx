"use client";

import { useEffect, useRef, useState } from "react";
import { Radio, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";

import { StatusLabel } from "@/components/ui/badge";

type StreamState = "connecting" | "live" | "reconnecting";

export function SocRealtimeIndicator() {
  const router = useRouter();
  const [state, setState] = useState<StreamState>("connecting");
  const [lastUpdateAt, setLastUpdateAt] = useState<string>();
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let source: EventSource | undefined;
    let closed = false;

    const connect = () => {
      if (closed) return;
      source = new EventSource("/api/soc/stream", { withCredentials: true });
      source.addEventListener("connected", () => setState("live"));
      source.addEventListener("soc-update", () => {
        setState("live");
        setLastUpdateAt(new Date().toISOString());
        if (refreshTimer.current) clearTimeout(refreshTimer.current);
        refreshTimer.current = setTimeout(() => {
          if (document.visibilityState === "visible") router.refresh();
        }, 350);
      });
      source.addEventListener("degraded", () => setState("reconnecting"));
      source.onerror = () => setState("reconnecting");
    };

    connect();
    const onVisibility = () => {
      if (document.visibilityState === "visible" && source?.readyState === EventSource.CLOSED) {
        connect();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      closed = true;
      source?.close();
      document.removeEventListener("visibilitychange", onVisibility);
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [router]);

  const live = state === "live";
  return (
    <div
      aria-live="polite"
      className="flex min-h-9 items-center gap-2 rounded-xl border border-border/60 bg-background/45 px-3"
      role="status"
    >
      {live ? <Radio className="size-3.5 text-success" /> : <WifiOff className="size-3.5 text-warning" />}
      <StatusLabel tone={live ? "success" : "warning"}>
        {live ? "Live" : state === "connecting" ? "Connecting" : "Reconnecting"}
      </StatusLabel>
      <span className="hidden text-xs text-muted-foreground sm:inline">
        {lastUpdateAt ? `Updated ${new Date(lastUpdateAt).toLocaleTimeString()}` : "Server-sent SOC changes"}
      </span>
    </div>
  );
}
