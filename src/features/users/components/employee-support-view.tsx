import { ArrowLeft, LockKeyhole } from "lucide-react";
import Link from "next/link";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { sessionTone, stateTone } from "@/features/support/support-ui";
import type { RemoteSupportSession, SupportMessage, SupportTicket } from "@/types/support";

type EmployeeSupportModel = {
  tickets: SupportTicket[];
  messages: SupportMessage[];
  sessions: RemoteSupportSession[];
};

export function EmployeeSupportView({
  support,
  selectedCase,
}: {
  support: EmployeeSupportModel;
  selectedCase?: string;
}) {
  const selected = support.tickets.find((ticket) => ticket.id === selectedCase) ?? support.tickets[0];
  const messages = selected ? support.messages.filter((message) => message.ticketId === selected.id) : [];
  const session = selected ? support.sessions.find((item) => item.ticketId === selected.id) : undefined;
  return (
    <div className="employee-support-layout">
      <nav aria-label="Your support cases" id="employee-support-cases">
        {support.tickets.map((ticket) => (
          <Link
            aria-current={ticket.id === selected?.id ? "page" : undefined}
            href={`/my-support?case=${encodeURIComponent(ticket.id)}`}
            key={ticket.id}
          >
            <strong>{ticket.title}</strong>
            <span>
              {ticket.state.replaceAll("_", " ")} · {ticket.priority}
            </span>
          </Link>
        ))}
        {!support.tickets.length ? (
          <DataState
            compact
            state="observed-zero"
            title="No support cases"
            description="Your account has no represented support history."
          />
        ) : null}
      </nav>
      <main>
        {selected ? (
          <>
            <header>
              <div>
                <a className="employee-support-back" href="#employee-support-cases">
                  <ArrowLeft />
                  Your requests
                </a>
                <StatusLabel tone={stateTone(selected.state)}>{selected.state.replaceAll("_", " ")}</StatusLabel>
                <h2>{selected.title}</h2>
                <p suppressHydrationWarning>
                  {selected.assigneeName ?? selected.owner} · {selected.assignedTeam.replaceAll("_", " ")} · updated{" "}
                  {new Date(selected.updatedAt).toLocaleDateString()}
                </p>
              </div>
              {session ? (
                <StatusLabel tone={sessionTone(session)}>{session.state.replaceAll("_", " ")}</StatusLabel>
              ) : null}
            </header>
            <div className="employee-conversation">
              {messages.map((message) => (
                <article data-sender={message.senderRole === "employee" ? "self" : "support"} key={message.id}>
                  <strong>{message.senderDisplayName}</strong>
                  <p>{message.body}</p>
                  <small suppressHydrationWarning>
                    {new Date(message.createdAt).toLocaleString()} · {message.deliveryState}
                  </small>
                </article>
              ))}
              {!messages.length ? (
                <DataState
                  compact
                  state="observed-zero"
                  title="No conversation messages"
                  description="The case exists without represented message history."
                />
              ) : null}
            </div>
            <footer>
              <LockKeyhole />
              <span>
                <strong>
                  {session ? `Remote support: ${session.state.replaceAll("_", " ")}` : "No remote-support session"}
                </strong>
                <small>
                  {session
                    ? `${session.technician.displayName} · ${session.technician.identityVerified ? "identity verified" : "identity not verified"} · ${session.accessLevel}`
                    : "Screen access is never implied by opening a support case."}
                </small>
              </span>
            </footer>
          </>
        ) : null}
      </main>
    </div>
  );
}
