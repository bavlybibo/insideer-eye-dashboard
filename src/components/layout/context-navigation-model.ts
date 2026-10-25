import {
  Activity,
  ArrowRightLeft,
  BookOpenCheck,
  CircleGauge,
  FileSearch,
  FolderSearch2,
  KeyRound,
  Network,
  PlayCircle,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  type LucideIcon,
} from "lucide-react";

export type ContextLink = { label: string; href: string; description: string; icon: LucideIcon };
type Context = { label: string; links: ContextLink[] };

const at = (base: string, fragment: string) => `${base}#${fragment}`;
const link = (label: string, href: string, icon: LucideIcon, description: string): ContextLink => ({
  label,
  href,
  icon,
  description,
});

export function entityContext(pathname: string): Context | null {
  const match = pathname.match(/^\/(users|devices|incidents|policies|alerts)\/([^/]+)$/);
  if (!match) return null;
  const [, type, encodedId] = match;
  const id = decodeURIComponent(encodedId);
  const base = pathname;

  if (type === "alerts")
    return {
      label: `Detection ${id}`,
      links: [
        link("Decision", base, CircleGauge, "Immediate decision and evidence trust."),
        link("Integrity", at(base, "evidence-integrity"), ShieldCheck, "Evidence binding and hash integrity."),
        link("Provider truth", at(base, "provider-truth"), Activity, "Detection-time and current truth."),
        link("Completeness", at(base, "completeness"), FileSearch, "Missing evidence and coverage limits."),
        link("Source", at(base, "supporting-source-evidence"), Network, "Retained source evidence."),
        link("Response", at(base, "exact-instance-response"), ArrowRightLeft, "Exact-instance response preflight."),
        link("Outcome", at(base, "response-receipt"), ScrollText, "Backend and endpoint verification receipt."),
      ],
    };

  if (type === "incidents")
    return {
      label: `Incident ${id}`,
      links: [
        link("Summary", at(base, "summary"), CircleGauge, "Five-second answer and investigation priority."),
        link("Story", at(base, "story"), PlayCircle, "Evidence-linked attack story."),
        link("Evidence", at(base, "evidence"), FileSearch, "Evidence quality, source, integrity, and freshness."),
        link("Entities", at(base, "entities"), Network, "Affected entities and blast radius."),
        link("Decisions", at(base, "decisions"), ShieldCheck, "Governed recommendations and approval context."),
        link("Actions", at(base, "actions"), ArrowRightLeft, "Response and execution lifecycle."),
        link("Audit", at(base, "audit"), ScrollText, "Investigation and provider event chronology."),
      ],
    };

  if (type === "users")
    return {
      label: `User ${id}`,
      links: [
        link("Overview", at(base, "overview"), Users, "Identity and current review context."),
        link("Behavior", at(base, "behavior"), Activity, "Current behavior, user baseline, and peer comparison."),
        link("Risk", at(base, "risk"), CircleGauge, "Drivers, mitigations, and limitations."),
        link("Activity", at(base, "activity"), PlayCircle, "Meaningful behavioral change chronology."),
        link("Entities", at(base, "entities"), Network, "Devices, identities, applications, and access relationships."),
        link("Privacy", at(base, "privacy"), KeyRound, "Collection purpose, visibility, and audit implications."),
        link("Actions", at(base, "actions"), ShieldCheck, "Governed access and session review."),
      ],
    };

  if (type === "devices")
    return {
      label: `Device ${id}`,
      links: [
        link("Overview", at(base, "overview"), CircleGauge, "Device anatomy and response channel."),
        link("Activity", at(base, "activity"), Activity, "Process, file, network, policy, and response events."),
        link("Risk", at(base, "security"), ShieldCheck, "Endpoint risk dimensions and telemetry confidence."),
        link(
          "Processes",
          at(base, "anatomy-processes"),
          PlayCircle,
          "Processes represented by the current provider contract.",
        ),
        link("Files", at(base, "anatomy-files"), FolderSearch2, "File metadata and evidence availability."),
        link("Network", at(base, "anatomy-network"), Network, "Destination relationships and connection context."),
        link("Policies", at(base, "anatomy-policies"), BookOpenCheck, "Effective controls and conflicts."),
        link(
          "Response",
          at(base, "response"),
          ArrowRightLeft,
          "Provider support, approval, and verification readiness.",
        ),
      ],
    };

  return {
    label: `Policy ${id}`,
    links: [
      link("Overview", at(base, "rule"), CircleGauge, "Purpose and human-readable rule intent."),
      link("Rule", at(base, "rule"), SlidersHorizontal, "Condition, scope, exceptions, and detection outcome."),
      link("Scope", at(base, "scope"), Users, "Included entities and governed exceptions."),
      link("Simulation", at(base, "simulation"), Activity, "Expected impact without enforcement."),
      link("Versions", at(base, "versions"), ScrollText, "Recorded change comparison."),
      link("Deployment", at(base, "deployment"), ArrowRightLeft, "Review, approval, deployment, and observation."),
      link("Outcomes", at(base, "outcomes"), ShieldCheck, "Observed or simulated control outcomes."),
    ],
  };
}
