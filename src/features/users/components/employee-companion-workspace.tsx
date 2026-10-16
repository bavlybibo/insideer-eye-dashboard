import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  HardDrive,
  HeartHandshake,
  KeyRound,
  LockKeyhole,
  MessageSquareMore,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";

import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { EmployeePreferences } from "@/features/users/components/employee-preferences";
import type { DirectoryUser } from "@/types/user-management";
import type { RemoteSupportSession, SupportMessage, SupportTicket } from "@/types/support";
import type { SessionUser } from "@/types/user";

export type EmployeeCompanionView =
  | "employee"
  | "my-device"
  | "my-notifications"
  | "my-support"
  | "privacy-access"
  | "my-settings";

type SupportModel = {
  tickets: SupportTicket[];
  messages: SupportMessage[];
  sessions: RemoteSupportSession[];
};

const viewCopy: Record<EmployeeCompanionView, { eyebrow: string; title: string; description: string }> = {
  employee: {
    eyebrow: "My workspace",
    title: "Your security home",
    description: "A clear view of device attention, protection, support, and the next action that belongs to you.",
  },
  "my-device": {
    eyebrow: "My workspace · Device",
    title: "My device",
    description: "Current health and security context reported by the managed endpoint assigned to you.",
  },
  "my-notifications": {
    eyebrow: "My workspace · Updates",
    title: "Notifications",
    description: "Only support, consent, and device updates that may need your attention.",
  },
  "my-support": {
    eyebrow: "My workspace · Help",
    title: "Support",
    description: "Your cases, conversation history, technician identity, and remote-support consent state.",
  },
  "privacy-access": {
    eyebrow: "My workspace · Trust",
    title: "Privacy & access",
    description: "What the managed endpoint reports, what it deliberately excludes, and when attended access is active.",
  },
  "my-settings": {
    eyebrow: "My workspace · Preferences",
    title: "Settings",
    description: "Simple local display and update preferences. Security collection and retention are not changed here.",
  },
};

function stateTone(state?: string) {
  if (state === "healthy" || state === "active" || state === "acknowledged") return "success" as const;
  if (state === "offline" || state === "failed") return "danger" as const;
  return "warning" as const;
}

function Header({ view, user }: { view: EmployeeCompanionView; user: SessionUser }) {
  const copy = viewCopy[view];
  return (
    <header className="employee-companion-header">
      <div>
        <p>{copy.eyebrow}</p>
        <h1>{copy.title}</h1>
        <span>{copy.description}</span>
      </div>
      <div className="employee-companion-identity">
        <strong>{user.name}</strong>
        <span>{user.department}</span>
      </div>
    </header>
  );
}

function Home({ person, support }: { person?: DirectoryUser; support: SupportModel }) {
  const device = person?.devices[0];
  const needsAttention = !device || device.status !== "healthy" || (person?.endpointActivity?.counts.alerts ?? 0) > 0;
  const waiting = support.tickets.filter((ticket) => ticket.requiresEmployeeAction).length;
  return (
    <div className="employee-home-decisions">
      <Link href="/my-device">
        {needsAttention ? <TriangleAlert /> : <CheckCircle2 />}
        <span><small>Does my device need attention?</small><strong>{needsAttention ? "Review device status" : "No current action represented"}</strong><em>{device ? `${device.hostname} · ${device.status}` : "No assigned managed device was found"}</em></span>
        <ArrowRight />
      </Link>
      <Link href="/my-device">
        <ShieldCheck />
        <span><small>Am I protected?</small><strong>{device?.status === "healthy" ? "Protection is reporting normally" : "Protection confidence needs review"}</strong><em>{person?.endpointActivity ? "Current Agent-observed context" : "No current endpoint observation"}</em></span>
        <ArrowRight />
      </Link>
      <Link href="/my-notifications">
        <BellRing />
        <span><small>Is something waiting for me?</small><strong>{waiting ? `${waiting} support action${waiting === 1 ? "" : "s"} waiting` : "Nothing is waiting for your acknowledgement"}</strong><em>{support.tickets.length} support case{support.tickets.length === 1 ? "" : "s"} in your history</em></span>
        <ArrowRight />
      </Link>
      <Link href={waiting ? "/my-support" : "/privacy-access"}>
        <HeartHandshake />
        <span><small>What should I do next?</small><strong>{waiting ? "Open Support and review the request" : "Review your privacy and access boundary"}</strong><em>No SOC terminology or tenant-wide data is shown here</em></span>
        <ArrowRight />
      </Link>
    </div>
  );
}

function Device({ person }: { person?: DirectoryUser }) {
  const device = person?.devices[0];
  if (!person || !device) return <DataState state="not-collected" title="No managed device is linked to this account" description="Ask your IT team to verify the endpoint identity assignment." />;
  const activity = person.endpointActivity;
  return (
    <div className="employee-device-layout">
      <section>
        <div className="flex flex-wrap items-center gap-2"><HardDrive className="size-5 text-primary" /><h2 className="text-lg font-semibold">{device.hostname}</h2><StatusLabel tone={stateTone(device.status)}>{device.status}</StatusLabel></div>
        <p className="mt-2 text-sm text-muted-foreground">{device.os} · last account activity {person.lastActivity}</p>
        <dl className="employee-fact-grid">
          <div><dt>Current application</dt><dd>{activity?.foregroundApplication?.processName ?? "Not observed"}</dd></div>
          <div><dt>Security alerts</dt><dd>{activity?.counts.alerts ?? 0}</dd></div>
          <div><dt>Active processes</dt><dd>{activity?.counts.activeProcesses ?? 0}</dd></div>
          <div><dt>Connected USB</dt><dd>{activity?.counts.connectedUsbDevices ?? 0}</dd></div>
        </dl>
      </section>
      <aside>
        <h2 className="text-base font-semibold">Protection status</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Device health comes from the managed Agent. A healthy state means the Agent is reporting; it is not a promise
          that no security issue exists.
        </p>
        <Link className="employee-text-link" href="/my-support">Get help with this device <ArrowRight /></Link>
      </aside>
    </div>
  );
}

function Notifications({ person, support }: { person?: DirectoryUser; support: SupportModel }) {
  const alerts = person?.endpointActivity?.alerts ?? [];
  const tickets = support.tickets.filter((ticket) => ticket.requiresEmployeeAction || ticket.unreadMessages > 0);
  return (
    <div className="employee-update-list">
      {tickets.map((ticket) => (
        <Link href={`/my-support?case=${encodeURIComponent(ticket.id)}`} key={ticket.id}>
          <MessageSquareMore /><span><strong>{ticket.title}</strong><small>{ticket.requiresEmployeeAction ? "Your acknowledgement is requested" : `${ticket.unreadMessages} unread update(s)`}</small></span><StatusLabel tone={ticket.requiresEmployeeAction ? "warning" : "info"}>{ticket.state.replaceAll("_", " ")}</StatusLabel>
        </Link>
      ))}
      {alerts.slice(0, 12).map((alert) => (
        <div key={alert.id}><ShieldCheck /><span><strong>{alert.title}</strong><small>{alert.summary}</small></span><StatusLabel tone={alert.severity === "critical" ? "danger" : alert.severity === "high" ? "warning" : "info"}>{alert.severity}</StatusLabel></div>
      ))}
      {!tickets.length && !alerts.length ? <DataState state="observed-zero" title="Nothing needs your attention" description="No support acknowledgement or device update is represented right now." /> : null}
    </div>
  );
}

function Support({ support, selectedCase }: { support: SupportModel; selectedCase?: string }) {
  const selected = support.tickets.find((ticket) => ticket.id === selectedCase) ?? support.tickets[0];
  const messages = selected ? support.messages.filter((message) => message.ticketId === selected.id) : [];
  const session = selected ? support.sessions.find((item) => item.ticketId === selected.id) : undefined;
  return (
    <div className="employee-support-layout">
      <nav aria-label="Your support cases">
        {support.tickets.map((ticket) => <Link aria-current={ticket.id === selected?.id ? "page" : undefined} href={`/my-support?case=${encodeURIComponent(ticket.id)}`} key={ticket.id}><strong>{ticket.title}</strong><span>{ticket.state.replaceAll("_", " ")} · {ticket.priority}</span></Link>)}
        {!support.tickets.length ? <DataState compact state="observed-zero" title="No support cases" description="Your account has no represented support history." /> : null}
      </nav>
      <main>
        {selected ? (
          <>
            <header><div><StatusLabel tone={stateTone(selected.state)}>{selected.state.replaceAll("_", " ")}</StatusLabel><h2>{selected.title}</h2><p>{selected.assigneeName ?? selected.owner} · {selected.assignedTeam.replaceAll("_", " ")}</p></div>{session ? <StatusLabel tone={stateTone(session.state)}>{session.state.replaceAll("_", " ")}</StatusLabel> : null}</header>
            <div className="employee-conversation">
              {messages.map((message) => <article data-sender={message.senderRole === "employee" ? "self" : "support"} key={message.id}><strong>{message.senderDisplayName}</strong><p>{message.body}</p><small>{new Date(message.createdAt).toLocaleString()} · {message.deliveryState}</small></article>)}
              {!messages.length ? <DataState compact state="observed-zero" title="No conversation messages" description="The case exists without represented message history." /> : null}
            </div>
            <footer><LockKeyhole /><span><strong>{session ? `Remote support: ${session.state.replaceAll("_", " ")}` : "No remote-support session"}</strong><small>{session ? `${session.technician.displayName} · ${session.technician.identityVerified ? "identity verified" : "identity not verified"} · ${session.accessLevel}` : "Screen access is never implied by opening a support case."}</small></span></footer>
          </>
        ) : null}
      </main>
    </div>
  );
}

function Privacy({ support }: { support: SupportModel }) {
  const active = support.sessions.filter((session) => !["ended", "declined", "expired", "failed"].includes(session.state));
  return (
    <div className="employee-privacy-layout">
      <section><ShieldCheck /><div><h2>Reported by your managed device</h2><p>Process names, file metadata, network destinations, USB metadata, and device health.</p></div></section>
      <section><LockKeyhole /><div><h2>Not collected by this contract</h2><p>Screen content, keystrokes, clipboard content, message content, raw file content, and browser URLs.</p></div></section>
      <section><KeyRound /><div><h2>Attended access</h2><p>{active.length ? `${active.length} active or pending session(s). Each access level requires explicit consent and is audited.` : "No active or pending attended-support session is represented."}</p></div></section>
    </div>
  );
}

export function EmployeeCompanionWorkspace({
  view,
  user,
  person,
  support,
  selectedCase,
}: {
  view: EmployeeCompanionView;
  user: SessionUser;
  person?: DirectoryUser;
  support: SupportModel;
  selectedCase?: string;
}) {
  return (
    <PageContainer className="employee-companion-page pb-14">
      <Header user={user} view={view} />
      {view === "employee" ? <Home person={person} support={support} /> : null}
      {view === "my-device" ? <Device person={person} /> : null}
      {view === "my-notifications" ? <Notifications person={person} support={support} /> : null}
      {view === "my-support" ? <Support selectedCase={selectedCase} support={support} /> : null}
      {view === "privacy-access" ? <Privacy support={support} /> : null}
      {view === "my-settings" ? <EmployeePreferences /> : null}
    </PageContainer>
  );
}
