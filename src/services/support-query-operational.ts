import type { Sql } from "postgres";

import type { SupportTicket } from "@/types/support";

export function supportPriorityRankSql(tx: Sql) {
  return tx`case t.priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end`;
}

export function supportStateRankSql(tx: Sql) {
  return tx`case t.state when 'waiting_on_it' then 0 when 'open' then 1 when 'triaged' then 2 when 'assigned' then 3 when 'in_progress' then 4 when 'waiting_on_employee' then 5 when 'resolved' then 6 else 7 end`;
}

export function supportOperationalProjection(ticket: SupportTicket) {
  const terminal = ticket.state === "resolved" || ticket.state === "closed";
  const nextAction =
    ticket.state === "waiting_on_employee"
      ? "Await employee response."
      : ticket.state === "waiting_on_it"
        ? "Assign IT follow-up and record the technical result."
        : terminal
          ? "No active support action."
          : ticket.assigneeIamUserId
            ? "Continue the owned investigation and record the next outcome."
            : "Assign an accountable support owner.";
  const blocker =
    ticket.state === "waiting_on_employee"
      ? "Employee response pending"
      : ticket.state === "waiting_on_it"
        ? "IT provider or technician action pending"
        : !ticket.assigneeIamUserId && !terminal
          ? "Owner unassigned"
          : undefined;
  return {
    nextAction,
    blocker,
    verificationState: terminal ? ("verified" as const) : ("pending" as const),
  };
}
