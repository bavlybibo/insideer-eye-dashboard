import { z } from "zod";

import { isExactProcessInstanceTarget } from "@/lib/agents/exact-process-instance";
import { agentCommandTypes } from "@/types/agent-control-plane";

const agentCommandTypeSchema = z.enum(agentCommandTypes);
const commandParameterSchema = z.union([z.string().max(4096), z.number(), z.boolean(), z.null()]);

function isInteger(value: unknown, minimum?: number) {
  return Number.isInteger(value) && (minimum === undefined || Number(value) >= minimum);
}

function isSha256(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}

function keysOnly(parameters: Record<string, unknown>, allowed: readonly string[]) {
  return Object.keys(parameters).every((key) => allowed.includes(key));
}

export const agentCommandCreateSchema = z.object({
  commandType: agentCommandTypeSchema,
  reason: z.string().trim().min(10).max(2000),
  parameters: z.record(z.string(), commandParameterSchema).default({}),
  idempotencyKey: z.string().min(8).max(240),
  expiresInMinutes: z.number().int().min(1).max(1440).default(30),
}).strict().superRefine((value, context) => {
  const parameters = value.parameters as Record<string, unknown>;
  const prohibited = ["powershell", "bash", "cmd.exe", "download", "registry", "firewall", "shell", "arguments", "script", "commandline"];
  for (const key of Object.keys(parameters)) {
    const token = prohibited.find((candidate) => key.toLowerCase().includes(candidate));
    if (token) {
      context.addIssue({ code: "custom", path: ["parameters", key], message: `Unsafe command parameter rejected: ${token}.` });
    }
  }

  const fail = (message: string, path: Array<string | number> = ["parameters"]) =>
    context.addIssue({ code: "custom", path, message });

  switch (value.commandType) {
    case "terminate_process":
      if (!isExactProcessInstanceTarget(parameters)) {
        fail("terminate_process requires exactly pid > 4 and Agent-observed startedAtEpochSeconds.");
      }
      break;
    case "terminate_process_tree":
      if (!isExactProcessInstanceTarget(parameters)) {
        fail("terminate_process_tree requires exactly pid > 4 and Agent-observed startedAtEpochSeconds.");
      }
      break;
    case "isolate_network": {
      if (!keysOnly(parameters, ["autoReleaseSeconds"])) fail("isolate_network accepts only autoReleaseSeconds.");
      const seconds = parameters.autoReleaseSeconds;
      if (seconds !== undefined && (!isInteger(seconds) || Number(seconds) < 60 || Number(seconds) > 900)) fail("autoReleaseSeconds must be 60–900 seconds.", ["parameters", "autoReleaseSeconds"]);
      break;
    }
    case "quarantine_file":
      if (!keysOnly(parameters, ["path", "expectedSha256"]) || typeof parameters.path !== "string" || !parameters.path.trim() || (parameters.expectedSha256 !== undefined && !isSha256(parameters.expectedSha256))) fail("quarantine_file requires path and optional expectedSha256 (64 hex).");
      break;
    case "restore_quarantined_file":
      if (!keysOnly(parameters, ["quarantineId"]) || typeof parameters.quarantineId !== "string" || parameters.quarantineId.length < 3) fail("restore_quarantined_file requires quarantineId.");
      break;
    case "block_file_hash":
      if (!keysOnly(parameters, ["sha256", "expiresAt"]) || !isSha256(parameters.sha256) || (parameters.expiresAt !== undefined && (typeof parameters.expiresAt !== "string" || Number.isNaN(Date.parse(parameters.expiresAt))))) fail("block_file_hash requires sha256 and optional RFC3339 expiresAt.");
      break;
    case "unblock_file_hash":
      if (!keysOnly(parameters, ["sha256"]) || !isSha256(parameters.sha256)) fail("unblock_file_hash requires sha256.");
      break;
    case "isolate_program_network": {
      if (!keysOnly(parameters, ["pid", "startedAtEpochSeconds", "autoReleaseSeconds"]) || !isInteger(parameters.pid, 5) || !isInteger(parameters.startedAtEpochSeconds, 1)) fail("isolate_program_network requires pid > 4 and startedAtEpochSeconds.");
      const seconds = parameters.autoReleaseSeconds;
      if (seconds !== undefined && (!isInteger(seconds) || Number(seconds) < 60 || Number(seconds) > 900)) fail("autoReleaseSeconds must be 60–900 seconds.");
      break;
    }
    case "release_program_network":
      if (!keysOnly(parameters, ["isolationId"]) || typeof parameters.isolationId !== "string" || parameters.isolationId.length < 3) fail("release_program_network requires isolationId.");
      break;
    case "disable_usb_device":
    case "enable_usb_device":
      if (!keysOnly(parameters, ["deviceHash"]) || typeof parameters.deviceHash !== "string" || !/^[a-f0-9]{16,256}$/i.test(parameters.deviceHash)) fail(`${value.commandType} requires a privacy-safe deviceHash.`);
      break;
    default:
      if (Object.keys(parameters).length) fail(`${value.commandType} does not accept parameters.`);
  }
});
