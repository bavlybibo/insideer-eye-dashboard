import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

function digest(value: string) { return createHash("sha256").update(value, "utf8").digest(); }

export function authenticatePlatformScheduler(request: Request) {
  const configured = process.env.PLATFORM_SCHEDULER_TOKEN?.trim() || process.env.HUNT_SCHEDULER_TOKEN?.trim();
  const authorization = request.headers.get("authorization") ?? "";
  const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  const presented = request.headers.get("x-platform-scheduler-token")?.trim() || request.headers.get("x-hunt-scheduler-token")?.trim() || bearer;
  if (!configured || configured.length < 24 || !presented) return false;
  const expected = digest(configured); const actual = digest(presented);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
