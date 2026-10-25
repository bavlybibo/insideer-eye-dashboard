import "server-only";
import { networkTransportBatchSchema } from "@/schemas/network-sensor.schema";
import { canonicalNetworkJson, networkDigest, networkSourceIdentity } from "@/lib/network-sensor/identity";
import { networkCredentialMatches } from "@/lib/network-sensor/credentials";
import { networkFailure } from "@/lib/network-sensor/errors";
import { assertNetworkRecordIdentity } from "@/lib/network-sensor/provider";
import { requireNetworkRetention } from "@/lib/network-sensor/retention";
import { adaptNetworkDetection } from "@/lib/network-sensor/evidence-adapter";
import type { NetworkSensorRepository, NetworkEvidenceCapsule, NetworkPersistedItem } from "@/repositories/network-sensor.repository";
import type { NetworkCredential, NetworkIdentity, NetworkBatchReceipt, NetworkStoredObservation, NetworkMachinePermission } from "@/types/network-sensor";

type Authentication = { identity: NetworkIdentity; credential: NetworkCredential; tokenSecret: string; permission: NetworkMachinePermission };
const streamKinds = { flow: "conn", dns: "dns", tls: "ssl", asset: "asset", detection: "detection", sensor_health: "health", correlation: "correlation" } as const;

export async function ingestNetworkBatch(repository: NetworkSensorRepository, authentication: Authentication, input: unknown, now = new Date(), healthOnly = false) {
  if (authentication.permission !== (healthOnly ? "network.sensor.heartbeat" : "network.observations.ingest")) networkFailure("PERMISSION_DENIED", 403, "Authenticated machine permission does not match this write.");
  const parsed = networkTransportBatchSchema.safeParse(input);
  if (!parsed.success) networkFailure("MALFORMED", 400, "Invalid strict Network source-generation batch.");
  const batch = parsed.data;
  const envelope = batch.envelope;
  const { identity, credential, tokenSecret } = authentication;
  if (envelope.sensorId !== identity.sensorId || envelope.scope.tenantId !== identity.tenantId || envelope.scope.organizationId !== identity.organizationId || envelope.scope.environmentId !== identity.environmentId) networkFailure("SCOPE_MISMATCH", 403, "Batch does not match authenticated sensor scope.");
  if (healthOnly ? envelope.observations.length !== 1 || envelope.observations[0].recordType !== "sensor_health" : envelope.observations.some((record) => record.recordType === "sensor_health")) networkFailure("PERMISSION_DENIED", 403, "Health and observation permissions/routes are separate.");
  const immutableDigest = networkDigest(batch);
  return repository.transaction(identity, async (unit) => {
    const current = await unit.getCredential(identity.sensorId, credential.keyId);
    const sensor = await unit.getSensor(identity.sensorId);
    if (!current || current.id !== identity.credentialId || current.principalId !== identity.principalId || !networkCredentialMatches(current, tokenSecret, now, "INGEST") || !sensor || sensor.state !== "ACTIVE" || sensor.principalId !== identity.principalId) networkFailure("AUTHENTICATION_FAILED", 401, "Sensor credential is no longer active.");
    const retention = envelope.observations.map((record) => {
      assertNetworkRecordIdentity(identity, record);
      return requireNetworkRetention(sensor.retention, record, now);
    });
    if (!Number.isInteger(sensor.maximumRequestsPerMinute) || sensor.maximumRequestsPerMinute < 1 || sensor.maximumRequestsPerMinute > 600 || !await unit.consumeRequestBudget(identity.sensorId, sensor.maximumRequestsPerMinute, now.toISOString())) networkFailure("RATE_LIMITED", 429, "Sensor request budget is exhausted.");
    const previous = await unit.getBatch(identity.sensorId, envelope.batchId);
    if (previous) {
      if (previous.digest !== immutableDigest) networkFailure("PERMANENT_REJECTION", 409, "Batch identity already has different immutable content.");
      return previous.receipt;
    }
    const prepared: NetworkStoredObservation[] = envelope.observations.map((record, index) => {
      const source = batch.sourceRecords[index];
      if (source.sourceRecordSha256 !== networkDigest(record)) networkFailure("PERMANENT_REJECTION", 409, "Canonical source digest does not match record content.");
      const sourceIdentity = networkSourceIdentity(identity, record, { sourceEpochId: batch.sourceEpochId,
        streamKind: streamKinds[record.recordType], sourceRecordIdentity: canonicalNetworkJson([source.ordinal, record.sourceRecordId]), sourceRecordSha256: source.sourceRecordSha256 });
      return { identity, sourceIdentity, record, evaluatedAt: source.evaluatedAt,
        canonicalSha256: networkDigest({ record, evaluatedAt: source.evaluatedAt }), receivedAt: now.toISOString(),
        expiresAt: retention[index].expiresAt, recordClasses: retention[index].required,
        sourceClass: record.recordType === "correlation" ? "CORRELATED" : "NETWORK_SENSOR", retainedBytes: 0 };
    });
    const existing = await unit.getObservations(identity.sensorId, prepared.map((item) => item.sourceIdentity.observationId));
    const originals = new Set<string>();
    for (const item of prepared) {
      if (item.record.recordType === "detection" || item.record.recordType === "correlation") for (const id of item.record.evidenceIds) originals.add(id);
      if (item.record.recordType === "correlation") originals.add(item.record.networkObservationId);
    }
    if (originals.size > 1000) networkFailure("PERMANENT_REJECTION", 413, "Batch evidence reference budget exceeded.");
    const storedSources = await unit.getOriginalObservations(identity.sensorId, batch.sourceEpochId, [...originals]);
    const sourceCandidates = [...storedSources, ...prepared.filter((item) => !["detection", "correlation"].includes(item.record.recordType))];
    const accepted = new Map(existing.map((item) => [item.sourceIdentity.observationId, item]));
    const writes: NetworkPersistedItem[] = [];
    const receipt: NetworkBatchReceipt = { batchId: envelope.batchId, receivedAt: now.toISOString(), dispositions: [] };
    for (let index = 0; index < prepared.length; index += 1) {
      const item = prepared[index];
      const id = item.sourceIdentity.observationId;
      const duplicate = accepted.get(id);
      if (duplicate) {
        if (duplicate.canonicalSha256 !== item.canonicalSha256) networkFailure("PERMANENT_REJECTION", 409, "Observation identity has different bytes.");
        receipt.dispositions.push({ observationId: id, disposition: "duplicate" }); continue;
      }
      const evidenceCapsules: NetworkEvidenceCapsule[] = [];
      if (item.record.recordType === "detection" || item.record.recordType === "correlation") {
        const sourceIds = item.record.recordType === "correlation" ? [...item.record.evidenceIds, item.record.networkObservationId] : item.record.evidenceIds;
        for (const sourceId of new Set(sourceIds)) {
          const matches = new Map(sourceCandidates.filter((candidate) => candidate.record.observationId === sourceId && candidate.sourceIdentity.sourceEpochId === batch.sourceEpochId && Date.parse(candidate.expiresAt) > now.getTime()).map((candidate) => [candidate.sourceIdentity.observationId, candidate]));
          if (matches.size !== 1) networkFailure("PERMANENT_REJECTION", 422, "Scoped original observation is missing or ambiguous.");
          const source = [...matches.values()][0];
          evidenceCapsules.push({ observationId: source.sourceIdentity.observationId, originalObservationId: sourceId, canonicalSha256: source.canonicalSha256, observedAt: source.record.observedAt, sourceClass: source.sourceClass });
        }
      }
      if (item.record.recordType === "detection") {
        const evaluatedAt = batch.sourceRecords[index].evaluatedAt;
        if (!evaluatedAt) networkFailure("PERMANENT_REJECTION", 422, "Immutable detector evaluation time is required.");
        adaptNetworkDetection(identity, item.record, { evaluatedAt, immutableSourceSha256: item.canonicalSha256, originalObservationIds: evidenceCapsules.map((capsule) => capsule.originalObservationId) });
      }
      item.retainedBytes = Buffer.byteLength(canonicalNetworkJson(item)) + Buffer.byteLength(canonicalNetworkJson(evidenceCapsules)) + 512;
      if (item.record.recordType === "asset") item.retainedBytes += (item.record.ipAddresses.length + item.record.macAddresses.length + item.record.hostnames.length) * 512;
      if (item.record.recordType === "correlation") item.retainedBytes += 512;
      if (item.retainedBytes > 131072) networkFailure("PERMANENT_REJECTION", 413, "Record and evidence capsule exceed storage bound.");
      writes.push({ observation: item, evidenceCapsules }); accepted.set(id, item);
      receipt.dispositions.push({ observationId: id, disposition: "accepted" });
    }
    const usage = await unit.getUsage();
    const batchBytes = Buffer.byteLength(canonicalNetworkJson(receipt)) + 512;
    if (batchBytes > 262144) networkFailure("PERMANENT_REJECTION", 413, "Batch receipt exceeds its storage bound.");
    for (const policy of retention.flatMap((entry) => entry.budgets)) {
      const currentUsage = usage.find((row) => row.recordClass === policy.recordClass);
      const addition = writes.filter(({ observation }) => observation.recordClasses.includes(policy.recordClass));
      if ((currentUsage?.rows ?? 0) + addition.length + 1 > policy.maximumRows || (currentUsage?.bytes ?? 0) + addition.reduce((sum, item) => sum + item.observation.retainedBytes, 0) + batchBytes > policy.maximumBytes) networkFailure("RATE_LIMITED", 429, "Network retention quota is exhausted.");
    }
    await unit.insertObservations(writes);
    await unit.saveBatch(identity, immutableDigest, receipt, retention.map((entry) => entry.expiresAt).sort()[0], [...new Set(retention.flatMap((entry) => entry.required))], batchBytes);
    await unit.audit(identity.sensorId, healthOnly ? "network.health.accepted" : "network.batch.accepted", identity.principalId, identity.credentialId, now.toISOString());
    return receipt;
  });
}
