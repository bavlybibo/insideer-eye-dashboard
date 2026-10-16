import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";
import { prepareSupportRealtimeCursor, readSupportRealtimeEvents } from "@/services/support-realtime.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const encoder = new TextEncoder();
const STREAM_LIFETIME_MS = 50_000;
const POLL_INTERVAL_MS = 1_250;
const HEARTBEAT_MS = 15_000;

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
  });
}

function frame(event: string, data: unknown, id?: string) {
  const lines = [`event: ${event}`];
  if (id) lines.push(`id: ${id}`);
  lines.push(`data: ${JSON.stringify(data)}`);
  return encoder.encode(`${lines.join("\n")}\n\n`);
}

export async function GET(request: Request) {
  const auth = await authorizeApi("support.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });

  const url = new URL(request.url);
  const requestedCursor = request.headers.get("last-event-id") ?? url.searchParams.get("after") ?? undefined;
  const cursor = await prepareSupportRealtimeCursor(auth.scope, requestedCursor);
  const startedAt = Date.now();
  let cancelled = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let currentCursor = cursor;
      let lastHeartbeat = Date.now();
      let closed = false;

      const safeEnqueue = (value: Uint8Array) => {
        if (closed || cancelled || request.signal.aborted) return false;
        try { controller.enqueue(value); return true; } catch { closed = true; return false; }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        try { controller.close(); } catch { /* consumer already closed */ }
      };

      const run = async () => {
        safeEnqueue(encoder.encode("retry: 1500\n\n"));
        safeEnqueue(frame("support.ready", { cursor: currentCursor, observedAt: new Date().toISOString() }, currentCursor));
        while (!closed && !cancelled && !request.signal.aborted && Date.now() - startedAt < STREAM_LIFETIME_MS) {
          try {
            const events = await readSupportRealtimeEvents(auth.scope, currentCursor);
            if (closed || cancelled || request.signal.aborted) break;
            for (const event of events) {
              currentCursor = event.cursor;
              if (!safeEnqueue(frame("support.event", event, event.cursor))) break;
            }
            if (Date.now() - lastHeartbeat >= HEARTBEAT_MS) {
              safeEnqueue(encoder.encode(`: heartbeat ${Date.now()}\n\n`));
              lastHeartbeat = Date.now();
            }
          } catch {
            if (closed || cancelled || request.signal.aborted) break;
            safeEnqueue(frame("support.degraded", { message: "Realtime read temporarily unavailable." }, currentCursor));
            await sleep(2_500, request.signal);
          }
          await sleep(POLL_INTERVAL_MS, request.signal);
        }
        close();
      };

      request.signal.addEventListener("abort", () => { cancelled = true; }, { once: true });
      void run();
    },
    cancel() { cancelled = true; },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-store, must-revalidate",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      "x-correlation-id": correlationId,
    },
  });
}
