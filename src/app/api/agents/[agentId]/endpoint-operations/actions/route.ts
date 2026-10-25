import { z } from "zod";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { agentApiError } from "@/lib/agents/http";
import { agentRouteParamsSchema } from "@/schemas/agent-control-plane.schema";
import { createEndpointOperationsAction } from "@/services/agent-0191.service";

const bodySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("patch_scan"), action: z.literal("scan"), target: z.string().trim().max(500).default(""), reason: z.string().trim().min(10).max(1000) }).strict(),
  z.object({ kind: z.literal("patch_install"), action: z.enum(["install", "install_security"]), target: z.string().trim().min(1).max(500), reason: z.string().trim().min(10).max(1000) }).strict(),
  z.object({ kind: z.literal("software_install"), action: z.literal("install"), target: z.string().trim().min(1).max(500), reason: z.string().trim().min(10).max(1000) }).strict(),
  z.object({ kind: z.literal("software_update"), action: z.literal("update"), target: z.string().trim().min(1).max(500), reason: z.string().trim().min(10).max(1000) }).strict(),
  z.object({ kind: z.literal("software_uninstall"), action: z.literal("uninstall"), target: z.string().trim().min(1).max(500), reason: z.string().trim().min(10).max(1000) }).strict(),
  z.object({ kind: z.literal("self_heal"), action: z.enum(["flush_dns", "restart_spooler", "restart_windows_audio", "restart_explorer", "refresh_policy"]), target: z.string().trim().min(1).max(500), reason: z.string().trim().min(10).max(1000) }).strict(),
]);

export async function POST(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const auth = await authorizeApi("remediation.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const correlationId = getCorrelationId(request);
  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const parsed = await parseJsonBody(request, bodySchema, { maximumBytes: 16_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try { return apiOk(await createEndpointOperationsAction({ scope: auth.scope, actor: auth.user, agentId: route.data.agentId, correlationId, ...parsed.data }), { scope: auth.scope, correlationId, source: "backend-core" }); }
  catch (cause) { return agentApiError(cause, { scope: auth.scope, correlationId }); }
}
