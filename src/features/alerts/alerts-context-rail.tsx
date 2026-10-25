"use client";

import { AlertTriangle, CheckCheck, ExternalLink, Eye, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { ContextRail, ResponseReadiness, type ReadinessStatus } from "@/components/experience/security-truth";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EvidenceTruth, severityTone, statusTone } from "@/features/alerts/alerts-queue-table";
import { formatUtcDateTime } from "@/lib/format";
import type { OperationalAlert, OperationalAlertStatus } from "@/types/operational-alert";

export function AlertsContextRail({
  current,
  canManage,
  note,
  notice,
  readinessStatus,
  onNoteChange,
  onStatusChange,
}: {
  current?: OperationalAlert;
  canManage: boolean;
  note: string;
  notice: string;
  readinessStatus: ReadinessStatus;
  onNoteChange: (value: string) => void;
  onStatusChange: (alert: OperationalAlert, status: OperationalAlertStatus) => void;
}) {
  return (
    <ContextRail
      className="soc-context-panel"
      eyebrow="Selected detection"
      title={current?.title ?? "No detection selected"}
    >
      {current ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <StatusLabel tone={severityTone(current.severity)}>{current.severity}</StatusLabel>
            <StatusLabel tone={statusTone(current.status)}>{current.status}</StatusLabel>
          </div>
          <p>{current.summary}</p>
          <dl className="soc-workbench-facts mt-4">
            <div>
              <dt>Device</dt>
              <dd>{current.deviceId ?? "Not attributed"}</dd>
            </div>
            <div>
              <dt>User</dt>
              <dd>
                {current.userCanonicalId ? (
                  <Link className="text-primary" href={`/users/${encodeURIComponent(current.userCanonicalId)}`}>
                    {current.userDisplayName ?? current.userCanonicalId}
                  </Link>
                ) : (
                  (current.userId ?? "Not attributed")
                )}
                {current.userId ? (
                  <small className="block text-muted-foreground">
                    {current.userAuthority === "iam" ? "IAM authoritative" : "Endpoint observed"}
                    {current.userLinkState ? ` · ${current.userLinkState}` : ""}
                  </small>
                ) : null}
              </dd>
            </div>
            <div>
              <dt>Owner</dt>
              <dd>{current.ownerId ?? "Unassigned"}</dd>
            </div>
            <div>
              <dt>Evidence</dt>
              <dd>{current.eventIds.length} event refs</dd>
            </div>
            <div>
              <dt>Integrity</dt>
              <dd>
                <EvidenceTruth alert={current} field="integrity" />
              </dd>
            </div>
            <div>
              <dt>Completeness</dt>
              <dd>
                <EvidenceTruth alert={current} field="completeness" />
              </dd>
            </div>
            <div>
              <dt>Provider truth</dt>
              <dd>
                <EvidenceTruth alert={current} field="provider" />
              </dd>
            </div>
            <div>
              <dt>Response</dt>
              <dd>{current.responseState.replaceAll("_", " ")}</dd>
            </div>
            <div>
              <dt>First seen</dt>
              <dd>{formatUtcDateTime(current.firstObservedAt)}</dd>
            </div>
            <div>
              <dt>Last seen</dt>
              <dd>{formatUtcDateTime(current.lastObservedAt)}</dd>
            </div>
          </dl>

          <div className="mt-4">
            <ResponseReadiness
              status={readinessStatus}
              checks={[
                {
                  label: "Evidence",
                  state: current.detectionEvidence ? "pass" : "unverified",
                  detail: current.detectionEvidence ? "DetectionEvidenceV1 bound" : "Structured evidence unavailable",
                },
                {
                  label: "Integrity",
                  state: current.detectionEvidence?.integrityState === "verified" ? "pass" : "unverified",
                  detail: current.detectionEvidence?.integrityState ?? "Legacy / unavailable",
                },
                {
                  label: "Completeness",
                  state: current.detectionEvidence?.completeness === "complete" ? "pass" : "pending",
                  detail: current.detectionEvidence?.completeness ?? "Not represented",
                },
                {
                  label: "Provider",
                  state: current.detectionEvidence?.providerState === "active" ? "pass" : "pending",
                  detail: current.detectionEvidence?.providerState ?? "Historical state unavailable",
                },
                {
                  label: "Response",
                  state:
                    current.responseState === "available"
                      ? "pass"
                      : current.responseState === "unavailable"
                        ? "block"
                        : "pending",
                  detail: current.responseState.replaceAll("_", " "),
                },
                {
                  label: "Authority",
                  state: canManage ? "pass" : "block",
                  detail: canManage ? "Alert lifecycle authority present" : "Read-only role",
                },
              ]}
            />
          </div>

          {canManage ? (
            <div className="mt-5 border-t border-border/60 pt-4">
              <textarea
                className="min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                onChange={(event) => onNoteChange(event.target.value)}
                placeholder="Analyst note (optional)"
                value={note}
              />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button size="sm" onClick={() => onStatusChange(current, "investigating")}>
                  <Eye />
                  Investigate
                </Button>
                <Button size="sm" variant="outline" onClick={() => onStatusChange(current, "acknowledged")}>
                  <ShieldCheck />
                  Acknowledge
                </Button>
                <Button size="sm" variant="outline" onClick={() => onStatusChange(current, "resolved")}>
                  <CheckCheck />
                  Resolve
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onStatusChange(current, "suppressed")}>
                  Suppress 24h
                </Button>
              </div>
            </div>
          ) : null}

          <Button asChild className="mt-4 w-full" size="sm" variant="outline">
            <Link href={`/alerts/${encodeURIComponent(current.fingerprint)}`}>
              <ExternalLink />
              Open evidence
            </Link>
          </Button>
          {notice ? (
            <p className="mt-3 text-xs text-muted-foreground" role="status">
              {notice}
            </p>
          ) : null}
        </>
      ) : (
        <div className="soc-context-empty">
          <AlertTriangle />
          Select a detection.
        </div>
      )}
    </ContextRail>
  );
}
