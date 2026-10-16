import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { DetectionEfficacyRun } from "@/types/detection-efficacy";
import type { EntityScope } from "@/types/tenancy";

export async function insertDetectionEfficacyRun(scope: EntityScope, record: DetectionEfficacyRun) {
  const sql = getPostgresClient();
  await withRlsScope(
    sql,
    scope,
    (tx) => tx`
    insert into detection_efficacy_runs (
      tenant_id, organization_id, environment_id, id, corpus_id, corpus_version,
      attack_framework, attack_framework_version, evidence_mode, verdict, threshold_verdict,
      attack_case_recall_percent, technique_coverage_percent, tactic_coverage_percent,
      benign_specificity_percent, false_positive_rate_percent, p50_analytic_evaluation_ms,
      p95_analytic_evaluation_ms, p99_analytic_evaluation_ms, report_sha256,
      started_at, finished_at, record
    ) values (
      ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${record.id},
      ${record.corpusId}, ${record.corpusVersion}, ${record.attackFramework}, ${record.attackFrameworkVersion},
      ${record.evidenceMode}, ${record.verdict}, ${record.thresholdVerdict},
      ${record.attackCaseRecallPercent}, ${record.techniqueCoveragePercent}, ${record.tacticCoveragePercent},
      ${record.benignSpecificityPercent}, ${record.falsePositiveRatePercent}, ${record.p50AnalyticEvaluationMs},
      ${record.p95AnalyticEvaluationMs}, ${record.p99AnalyticEvaluationMs}, ${record.reportSha256},
      ${record.startedAt}, ${record.finishedAt}, ${tx.json(record)}
    )
  `,
  );
}

export async function listDetectionEfficacyRunRecords(scope: EntityScope, limit: number) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(
    sql,
    scope,
    (tx) => tx<{ record: DetectionEfficacyRun }[]>`
    select record from detection_efficacy_runs order by finished_at desc limit ${Math.min(Math.max(limit, 1), 100)}
  `,
  );
  return rows.map((row) => row.record);
}
