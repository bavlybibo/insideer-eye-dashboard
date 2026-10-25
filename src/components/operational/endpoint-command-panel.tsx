"use client";

import { Activity, CheckCircle2, RefreshCw, RotateCcw, Send, ShieldCheck } from "lucide-react";
import { useState } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type CommandType = "collect_snapshot" | "refresh_policy" | "flush_event_queue" | "restart_agent" | "run_connection_test";
type LastCommand = { id: string; state: string; type: CommandType };

const commands: Array<{ type: CommandType; label: string; icon: typeof Activity; approval?: boolean }> = [
  { type: "run_connection_test", label: "Connection test", icon: Activity },
  { type: "collect_snapshot", label: "Collect snapshot", icon: ShieldCheck },
  { type: "refresh_policy", label: "Refresh policy", icon: RefreshCw },
  { type: "flush_event_queue", label: "Flush queue", icon: Send },
  { type: "restart_agent", label: "Restart Agent", icon: RotateCcw, approval: true },
];

export function EndpointCommandPanel({ agentId, compact = false }: { agentId?: string; compact?: boolean }) {
  const [pending, setPending] = useState<CommandType | null>(null);
  const [lastCommand, setLastCommand] = useState<LastCommand | null>(null);
  const [message, setMessage] = useState<string>(agentId ? "Commands execute through the authenticated Agent and produce an audit trail." : "No Agent is associated with this endpoint.");

  async function run(commandType: CommandType) {
    if (!agentId) return;
    setPending(commandType);
    try {
      const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          commandType,
          reason: `Operator requested ${commandType.replaceAll("_", " ")} from the live endpoint workspace.`,
          idempotencyKey: crypto.randomUUID(),
          expiresInMinutes: 30,
          parameters: {},
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "Command request failed.");
      const mutation = payload?.data;
      const command = mutation?.resource;
      if (command?.id) setLastCommand({ id: command.id, state: command.state ?? "queued", type: commandType });
      setMessage(mutation?.message ?? (command?.state === "approval_pending" ? "Command is waiting for approval." : "Command queued."));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Command request failed.");
    } finally {
      setPending(null);
    }
  }

  async function approve() {
    if (!agentId || !lastCommand) return;
    try {
      const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/commands/${encodeURIComponent(lastCommand.id)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "approve", reason: "Approved from Endpoint Control after operator review." }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "Approval failed.");
      const mutation = payload?.data;
      const command = mutation?.resource;
      setLastCommand((value) => value ? { ...value, state: command?.state ?? "queued" } : value);
      setMessage(mutation?.message ?? "Command approved and queued.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Approval failed.");
    }
  }

  async function refreshStatus() {
    if (!agentId || !lastCommand) return;
    try {
      const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/commands/${encodeURIComponent(lastCommand.id)}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "Command status unavailable.");
      const command = payload?.data?.command;
      if (command) {
        setLastCommand((value) => value ? { ...value, state: command.state } : value);
        const result = command.verificationSummary || command.failureReason;
        setMessage(result ? `${command.state.replaceAll("_", " ")} · ${result}` : `Command state: ${command.state.replaceAll("_", " ")}.`);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Command status unavailable.");
    }
  }

  return (
    <section className="rounded-xl border border-primary/20 bg-primary/[0.035] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-sm font-semibold">Endpoint controls</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Authenticated typed endpoint commands with policy, approval and backend verification.</p></div>
        <StatusLabel tone={agentId ? "success" : "warning"}>{agentId ? "Execution available" : "Unavailable"}</StatusLabel>
      </div>
      <div className={`mt-4 flex ${compact ? "flex-col" : "flex-wrap"} gap-2`}>
        {commands.map(({ type, label, icon: Icon, approval }) => <Button disabled={!agentId || pending !== null} key={type} onClick={() => run(type)} size="sm" variant={approval ? "danger" : "outline"}><Icon />{pending === type ? "Sending…" : label}</Button>)}
      </div>
      {lastCommand ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/50 pt-3">
          <StatusLabel tone={["completed"].includes(lastCommand.state) ? "success" : lastCommand.state === "failed" ? "danger" : "info"}>{lastCommand.state.replaceAll("_", " ")}</StatusLabel>
          {lastCommand.state === "approval_pending" ? <Button onClick={approve} size="sm"><CheckCircle2 />Approve</Button> : null}
          <Button onClick={refreshStatus} size="sm" variant="ghost"><RefreshCw />Check status</Button>
        </div>
      ) : null}
      <p className="mt-3 text-xs leading-5 text-muted-foreground">{message}</p>
    </section>
  );
}
