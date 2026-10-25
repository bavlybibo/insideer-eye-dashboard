import "server-only";

import { updateFilePolicyMatchByCommand } from "@/repositories/file-policy.repository";
import type { AgentCommand } from "@/types/agent-control-plane";
import type { FilePolicyMatch } from "@/types/file-policy";
import type { EntityScope } from "@/types/tenancy";

export async function syncFilePolicyCommandReceipt(scope: EntityScope, command: AgentCommand) {
  return updateFilePolicyMatchByCommand(scope, command.id, (current) => {
    const actionState: FilePolicyMatch["actionState"] = command.state === "completed" ? "completed" : "failed";
    return {
      ...current,
      actionState,
      verification: command.state === "completed"
        ? command.verificationSummary ?? "Agent command completed with a verified receipt."
        : command.failureReason ?? "Agent command failed verification.",
    };
  });
}
