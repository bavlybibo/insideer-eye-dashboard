import "server-only";
import { z } from "zod";
import { readBoundedJson } from "@/lib/api/bounded-body";
import { networkSensorConfiguration } from "@/lib/network-sensor/config";
import { networkAdmissionLimiter } from "@/lib/network-sensor/admission";
import { networkFailure, NetworkSensorError } from "@/lib/network-sensor/errors";
import { postgresNetworkSensorRepository } from "@/repositories/network-sensor/postgres.repository";
import { authorizeTarget } from "@/services/iam/authorization.service";
import { authenticateNetworkRequest, type NetworkAuthorizer } from "@/services/network-sensor/auth.service";
import { enrollNetworkSensor } from "@/services/network-sensor/credential-lifecycle.service";
import { ingestNetworkBatch } from "@/services/network-sensor/ingest.service";
import type { NetworkSensorRepository } from "@/repositories/network-sensor.repository";

type Dependencies = {
  configuration: typeof networkSensorConfiguration;
  repository: () => NetworkSensorRepository;
  authorize: NetworkAuthorizer;
  now: () => Date;
};
const admit = networkAdmissionLimiter();
const enrollmentSchema = z.strictObject({ sensorVersion: z.literal("0.1.0") });
export function createNetworkProducerHandler(kind: "enroll" | "heartbeat" | "observations", dependencies: Partial<Dependencies> = {}) {
  const deps: Dependencies = { configuration: networkSensorConfiguration, repository: () => postgresNetworkSensorRepository, authorize: authorizeTarget, now: () => new Date(), ...dependencies };
  return async (request: Request) => {
    let releaseAdmission: (() => void) | undefined;
    try {
      const configuration = deps.configuration();
      if (!configuration.enabled) networkFailure("PROVIDER_UNAVAILABLE", 503, "Independent Network producer is disabled/unregistered.");
      const url = new URL(request.url);
      if (url.protocol !== "https:" && !(url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))) networkFailure("PERMISSION_DENIED", 403, "Secure sensor transport is required.");
      if (request.headers.has("cookie") || request.headers.has("origin")) networkFailure("AUTHENTICATION_FAILED", 401, "Interactive browser credentials are not accepted.");
      const header = request.headers.get("authorization") ?? "";
      if (!header.startsWith("Bearer ie_ns_v1.")) networkFailure("AUTHENTICATION_FAILED", 401, "A Network sensor SERVICE credential is required.");
      releaseAdmission = admit(header, deps.now().getTime());
      if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) networkFailure("MALFORMED", 415, "JSON transport is required.");
      // Body bounds precede expensive parsing/authorization/persistence. No body
      // or token enters logs, diagnostics, errors or qualification records.
      const body = await readBoundedJson(request, configuration.maximumBodyBytes);
      if (!body.ok) networkFailure("MALFORMED", 413, "Invalid or oversized Network request body.");
      if (kind === "enroll") {
        const enrollment = enrollmentSchema.safeParse(body.data);
        if (!enrollment.success) networkFailure("MALFORMED", 400, "Invalid sensor enrollment request.");
        return Response.json(await enrollNetworkSensor(deps.repository(), header.slice(7), enrollment.data.sensorVersion, deps.now(), deps.authorize), { status: 201, headers: { "cache-control": "no-store" } });
      }
      const permission = kind === "heartbeat" ? "network.sensor.heartbeat" : "network.observations.ingest";
      const authentication = await authenticateNetworkRequest(request, deps.repository(), permission, deps.now(), deps.authorize);
      const receipt = await ingestNetworkBatch(deps.repository(), authentication, body.data, deps.now(), kind === "heartbeat");
      return Response.json(receipt, { headers: { "cache-control": "no-store" } });
    } catch (error) {
      const known = error instanceof NetworkSensorError;
      return Response.json({ error: { code: known ? error.code : "RETRYABLE_STORAGE_FAILURE", message: known ? error.message : "Network persistence is unavailable; no acceptance receipt was issued." } },
        { status: known ? error.status : 503, headers: { "cache-control": "no-store", ...(known && error.status === 429 ? { "retry-after": "60" } : {}) } });
    } finally { releaseAdmission?.(); }
  };
}
