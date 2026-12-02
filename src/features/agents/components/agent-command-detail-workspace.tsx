"use client";

import { CircleAlert, KeyRound, Send } from "lucide-react";
import { useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

import { ContextRail, PageSurface } from "@/components/experience/surfaces";
import { TextMetadata, TextSecondary, TextTechnical } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  AgentCommandLifecycle,
  AgentSectionHeading,
  agentCommandTone,
} from "@/features/agents/components/agent-experience-primitives";
import { exactProcessInstanceTargetSummary } from "@/lib/agents/exact-process-instance";
import type { AgentCommand, AgentCommandType, AgentDetail } from "@/types/agent-control-plane";
import type { ApiMutationResult } from "@/types/api";

function formatLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function AgentCommandDetailWorkspace({
  detail,
  commands,
  setCommands,
  canCreateCommand,
}: {
  detail: AgentDetail;
  commands: AgentCommand[];
  setCommands: Dispatch<SetStateAction<AgentCommand[]>>;
  canCreateCommand: boolean;
}) {
  const [commandType, setCommandType] = useState<AgentCommandType>("run_connection_test");
  const [reason, setReason] = useState(
    "Validate Backend Core, policy delivery, and telemetry reachability for this Agent.",
  );
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const commandEvents = useMemo(
    () =>
      new Map(
        commands.map((command) => [command.id, detail.commandEvents.filter((event) => event.commandId === command.id)]),
      ),
    [commands, detail.commandEvents],
  );

  async function createCommand() {
    setPending(true);
    setNotice("");
    try {
      const idempotencyKey = crypto.randomUUID();
      const response = await fetch(`/api/agents/${encodeURIComponent(detail.agent.id)}/commands`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
        body: JSON.stringify({ commandType, reason, parameters: {}, idempotencyKey, expiresInMinutes: 30 }),
      });
      const body = (await response.json()) as ApiMutationResult<AgentCommand> | { error?: { message?: string } };
      if (!response.ok || !("data" in body)) {
        const message = "error" in body ? body.error?.message : undefined;
        throw new Error(message ?? "Command request failed.");
      }
      if (body.data.resource) setCommands((current) => [body.data.resource!, ...current]);
      setNotice(body.data.message);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Command request failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="agent-command-detail-layout grid items-start gap-5 xl:grid-cols-[minmax(19rem,.34fr)_minmax(0,1fr)]"
      id="agent-command-workspace"
    >
      <ContextRail className="agent-command-composer">
        <AgentSectionHeading
          eyebrow="Governed request"
          title="Request safe command"
          description="The request may require approval. It is not execution and it is not verification."
        />
        {canCreateCommand ? (
          <div className="space-y-4">
            <label className="block text-sm font-medium">
              Command
              <Select
                className="mt-2"
                value={commandType}
                onChange={(event) => setCommandType(event.target.value as AgentCommandType)}
              >
                <option value="run_connection_test">Run connection test</option>
                <option value="refresh_policy">Refresh policy</option>
                <option value="collect_snapshot">Collect metadata snapshot</option>
                <option value="flush_event_queue">Flush event queue</option>
                <option value="restart_agent">Restart Agent service</option>
              </Select>
            </label>
            <label className="block text-sm font-medium">
              Business reason
              <Input className="mt-2" value={reason} onChange={(event) => setReason(event.target.value)} />
            </label>
            <Button
              className="w-full"
              disabled={pending || reason.trim().length < 10 || detail.agent.status === "offline"}
              onClick={createCommand}
            >
              <Send /> {pending ? "Requesting…" : "Request command"}
            </Button>
            {detail.agent.status === "offline" ? (
              <p className="agent-command-warning flex items-start gap-2 text-sm leading-5 text-warning">
                <CircleAlert /> Endpoint is offline. A command cannot be delivered until connectivity is restored.
              </p>
            ) : null}
            <TextSecondary>
              Only a valid Agent result followed by Backend verification can become completed.
            </TextSecondary>
          </div>
        ) : (
          <TextSecondary>Your role can inspect command history but cannot create Agent commands.</TextSecondary>
        )}
        {notice ? (
          <div className="agent-operation-notice mt-4 rounded-xl border border-info/25 bg-info/5 p-3 text-sm">
            {notice}
          </div>
        ) : null}
      </ContextRail>
      <PageSurface>
        <div className="p-5 sm:p-6">
          <AgentSectionHeading
            eyebrow="Execution truth"
            title="Command lifecycle history"
            description="Every transition is immutable. Completed receives the strongest success treatment only after verification."
            action={<span>{commands.length} commands</span>}
          />
        </div>
        <div className="agent-command-list">
          {commands.length ? (
            commands.map((command) => (
              <article
                className="agent-command-row min-w-0 border-b border-border p-5 last:border-b-0 sm:p-6"
                key={command.id}
              >
                <div className="agent-command-row-head flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3>{formatLabel(command.commandType)}</h3>
                      <StatusLabel tone={agentCommandTone[command.state]}>{formatLabel(command.state)}</StatusLabel>
                    </div>
                    <TextSecondary>{command.reason}</TextSecondary>
                    {command.commandType === "terminate_process" ? (
                      <TextMetadata className="mt-1 block">
                        {exactProcessInstanceTargetSummary(command.parameters)}
                      </TextMetadata>
                    ) : null}
                  </div>
                  <div className="text-right">
                    <TextMetadata>{command.createdAt}</TextMetadata>
                    <TextMetadata className="mt-1 block">Version {command.version}</TextMetadata>
                  </div>
                </div>
                <div className="my-4 overflow-x-auto">
                  <AgentCommandLifecycle state={command.state} />
                </div>
                <div className="agent-command-row-foot flex flex-wrap items-start gap-x-4 gap-y-2 text-sm text-muted-foreground">
                  <TextTechnical className="block min-w-0 break-all">{command.id}</TextTechnical>
                  <span>{commandEvents.get(command.id)?.length ?? 0} immutable transitions</span>
                  <span>{command.verificationHash ? "Verification evidence stored" : "Not verified"}</span>
                  <span>{command.failureReason ?? command.verificationSummary ?? command.auditReference}</span>
                </div>
              </article>
            ))
          ) : (
            <div className="agent-empty-state">
              <KeyRound />
              <h3>No command history</h3>
              <p>Create a predefined command when there is a clear business reason and the endpoint is ready.</p>
            </div>
          )}
        </div>
      </PageSurface>
    </div>
  );
}
