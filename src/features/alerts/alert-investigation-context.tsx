import Link from "next/link";

import {
  ContextRail,
  EvidenceProvenance,
  ResponseReadiness,
  type ReadinessStatus,
} from "@/components/experience/security-truth";
import type { AgentCommand } from "@/types/agent-control-plane";
import type { DetectionEvidenceReadModel } from "@/types/detection-evidence-integration";
import type { OperationalAlert } from "@/types/operational-alert";

type ExactTarget = { processName: string; pid: number; startedAtEpochSeconds: number };

export function AlertInvestigationContext({
  alert,
  model,
  exactTarget,
  currentTargetObserved,
  latestCommand,
  readinessStatus,
  canCommand,
  capabilityReady,
  policyEnabled,
}: {
  alert: OperationalAlert;
  model: DetectionEvidenceReadModel | null;
  exactTarget: ExactTarget | null;
  currentTargetObserved: boolean;
  latestCommand?: AgentCommand;
  readinessStatus: ReadinessStatus;
  canCommand: boolean;
  capabilityReady: boolean;
  policyEnabled: boolean;
}) {
  const origin = encodeURIComponent(`/alerts/${alert.fingerprint}`);
  return (
    <ContextRail eyebrow="Evidence spine" title="Decision context">
      <section className="ie-context-section">
        <EvidenceProvenance
          steps={[
            {
              label: "Provider",
              value: model?.evidence.providerQuality.providerId ?? alert.source,
              state: model ? "verified" : "present",
            },
            {
              label: "Source event",
              value: model?.evidence.sourceEventId ?? `${alert.eventIds.length} retained references`,
              state: model ? "verified" : alert.eventIds.length ? "present" : "missing",
            },
            {
              label: "Detection evidence",
              value: model?.evidence.evidenceId ?? "Unavailable",
              state: model ? "verified" : "missing",
            },
            { label: "Alert", value: alert.fingerprint, state: "present" },
            {
              label: "Response target",
              value: exactTarget
                ? `PID ${exactTarget.pid} · start ${exactTarget.startedAtEpochSeconds}`
                : "Exact target unavailable",
              state: exactTarget ? "present" : "missing",
            },
            {
              label: "Verified receipt",
              value: latestCommand?.verificationSummary ?? "No verified receipt",
              state: latestCommand?.state === "completed" ? "verified" : "missing",
            },
          ]}
        />
      </section>
      <section className="ie-context-section">
        <ResponseReadiness
          status={readinessStatus}
          checks={[
            {
              label: "Target",
              state: exactTarget ? (currentTargetObserved ? "pass" : "block") : "unverified",
              detail: exactTarget
                ? currentTargetObserved
                  ? "Exact instance observed now"
                  : "Historical instance not observed now"
                : "PID plus start time unavailable",
            },
            {
              label: "Authority",
              state: canCommand ? "pass" : "block",
              detail: canCommand ? "Command creation permitted" : "Role is read-only",
            },
            {
              label: "Capability",
              state: capabilityReady ? "pass" : "block",
              detail: capabilityReady ? "Exact-instance contract advertised" : "Capability unavailable",
            },
            {
              label: "Policy",
              state: policyEnabled ? "pass" : "block",
              detail: policyEnabled ? "Terminate Process acknowledged" : "Action disabled by policy",
            },
            {
              label: "Evidence",
              state: model?.evidence.integrityState === "verified" ? "pass" : "unverified",
              detail: model?.evidence.integrityState ?? "Structured evidence unavailable",
            },
            {
              label: "Approval",
              state: latestCommand?.state === "approval_pending" ? "pending" : "pass",
              detail:
                latestCommand?.state === "approval_pending" ? "Approval is pending" : "No pending approval represented",
            },
          ]}
        />
      </section>
      <section className="ie-context-section">
        <h3 className="text-xs font-semibold">Investigation pivots</h3>
        <div className="mt-3 grid gap-2 text-xs">
          {alert.userCanonicalId ? (
            <Link
              className="text-primary"
              href={`/users/${encodeURIComponent(alert.userCanonicalId)}?origin=${origin}`}
            >
              Open attributed user
            </Link>
          ) : null}
          {alert.deviceId ? (
            <Link className="text-primary" href={`/devices/${encodeURIComponent(alert.deviceId)}?origin=${origin}`}>
              Open current endpoint
            </Link>
          ) : null}
          {model ? (
            <Link
              className="text-primary"
              href={`/soc/hunting?origin=${origin}&rule=${encodeURIComponent(model.evidence.ruleId)}`}
            >
              Open detection rule
            </Link>
          ) : null}
        </div>
      </section>
    </ContextRail>
  );
}
