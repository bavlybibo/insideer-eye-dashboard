import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";
import {
  cursorChanged,
  getSocRealtimeCursor,
  type SocRealtimeCursor,
} from "@/services/soc/realtime.service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authorizeApi("soc.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) {
    return apiError(
      auth.message,
      auth.status,
      undefined,
      auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED",
      { correlationId },
    );
  }

  const encoder = new TextEncoder();
  let stopped = false;
  let last: SocRealtimeCursor = {};
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, payload: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`),
        );
      };

      const poll = async () => {
        if (stopped) return;
        try {
          const next = await getSocRealtimeCursor(auth.scope);
          if (cursorChanged(last, next)) {
            last = next;
            send("soc-update", {
              observedAt: new Date().toISOString(),
              cursor: next,
            });
          } else {
            send("keepalive", { observedAt: new Date().toISOString() });
          }
        } catch {
          send("degraded", {
            observedAt: new Date().toISOString(),
            message: "Realtime cursor polling failed; the client should retain its last known state.",
          });
        }
        if (!stopped) timer = setTimeout(poll, 3_000);
      };

      send("connected", {
        observedAt: new Date().toISOString(),
        correlationId,
      });
      void poll();

      request.signal.addEventListener("abort", () => {
        stopped = true;
        if (timer) clearTimeout(timer);
        try {
          controller.close();
        } catch {
          // Connection is already closed.
        }
      }, { once: true });
    },
    cancel() {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      "x-correlation-id": correlationId,
    },
  });
}
