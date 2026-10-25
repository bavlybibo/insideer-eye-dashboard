import { z } from "zod";
import common from "../../modules/network-sensor/contracts/proposed/network-common-v1.schema.json";
import { compileNetworkSchema } from "@/schemas/network-schema-compiler";
import type { NetworkEnvelope, NetworkRecord } from "@/types/network-sensor";

const definitions = common.$defs;
export const networkRecordNames = ["NetworkFlowV1", "DNSObservationV1", "TLSObservationV1", "NetworkAssetV1", "NetworkDetectionV1", "NetworkSensorHealthV1", "NetworkEndpointCorrelationV1"] as const;
export const networkRecordSchema = z.union(networkRecordNames.map((name) => compileNetworkSchema(definitions[name], definitions))) as z.ZodType<NetworkRecord>;
const id = z.string().min(8).max(200).refine((value) => !value.includes("\0"));
export const networkScopeSchema = compileNetworkSchema(definitions.Scope, definitions);
export const networkEnvelopeSchema = z.strictObject({
  schemaVersion: z.literal("1.0"), batchId: id, sensorId: id, scope: networkScopeSchema,
  generatedAt: z.string().datetime({ offset: true }), observations: z.array(networkRecordSchema).min(1).max(1000),
}) as z.ZodType<NetworkEnvelope>;

export const networkTransportBatchSchema = z.strictObject({
  identityVersion: z.literal("network-observation-v2"),
  sourceEpochId: z.string().regex(/^(?:replay:[a-f0-9]{64}:zeek-metadata-v1|generation:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/),
  envelope: networkEnvelopeSchema,
  sourceRecords: z.array(z.strictObject({
    ordinal: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    sourceRecordSha256: z.string().regex(/^[a-f0-9]{64}$/),
    evaluatedAt: z.string().datetime({ offset: true }).optional(),
  })).min(1).max(1000),
}).refine((batch) => batch.sourceRecords.length === batch.envelope.observations.length, "Source identity count must match observations");
export type NetworkTransportBatch = z.infer<typeof networkTransportBatchSchema>;
