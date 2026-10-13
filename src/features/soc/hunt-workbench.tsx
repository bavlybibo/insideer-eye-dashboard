import { Clock3, Database, SearchCode, Telescope } from "lucide-react";

import { DecisionStrip, TruthBar } from "@/components/experience/security-truth";
import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { HuntQueryStudio } from "@/features/soc/hunt-query-studio";
import type { getHuntingSchema } from "@/services/agent-hunting.service";
import type { DetectionEngineeringOverview } from "@/types/detection-engineering";

export function HuntWorkbench({
  schema,
  data,
  canManageHunts,
  canManageDetections,
}: {
  schema: ReturnType<typeof getHuntingSchema>;
  data: DetectionEngineeringOverview;
  canManageHunts: boolean;
  canManageDetections: boolean;
}) {
  return (
    <PageContainer className="hunt-operations-workbench pb-14">
      <header className="hunt-operations-header">
        <div>
          <p>SOC · Evidence Hunting</p>
          <div>
            <Telescope />
            <h1>Hunt Workbench</h1>
            <StatusLabel tone="success">Read-only · bounded</StatusLabel>
          </div>
          <span>
            Ask a scoped security question, inspect raw evidence, preserve time and entity context, then promote only
            reviewed complete results.
          </span>
        </div>
        <dl>
          <div>
            <dt>Datasets</dt>
            <dd>{schema.tables.length}</dd>
          </div>
          <div>
            <dt>Retention</dt>
            <dd>{schema.retentionHours}h</dd>
          </div>
          <div>
            <dt>Maximum rows</dt>
            <dd>{schema.maxRows}</dd>
          </div>
          <div>
            <dt>Saved work</dt>
            <dd>{data.savedHunts.length}</dd>
          </div>
        </dl>
      </header>

      <TruthBar
        label="Hunting contract truth"
        items={[
          { label: "Query model", value: "Structured JSON", state: "verified", detail: schema.queryModel },
          { label: "Write access", value: "Read-only", state: "verified" },
          { label: "Retention", value: `${schema.retentionHours} hours`, state: "info" },
          { label: "Result boundary", value: `${schema.maxRows} rows`, state: "warning" },
          {
            label: "Saved hunts",
            value: data.savedHunts.length,
            state: data.savedHunts.length ? "info" : "unavailable",
          },
          {
            label: "Promotion",
            value: canManageDetections ? "Gated" : "View only",
            state: canManageDetections ? "verified" : "unavailable",
          },
        ]}
      />

      <DecisionStrip
        label="Hunt decision"
        title="Define the hypothesis before interpreting returned rows"
        description="Coverage, source truncation, result limits, and query drift remain visible. A result story summarizes returned facts only and never invents intent or causality."
        tone="info"
      />

      <section className="hunt-contract-lanes" aria-label="Hunt workflow">
        <div>
          <Database />
          <span>
            <strong>Schema</strong>
            <small>Choose one supported evidence dataset.</small>
          </span>
        </div>
        <div>
          <SearchCode />
          <span>
            <strong>Query</strong>
            <small>Apply explicit fields, operators, and bounds.</small>
          </span>
        </div>
        <div>
          <Clock3 />
          <span>
            <strong>Result story</strong>
            <small>Inspect observed time and entity shape.</small>
          </span>
        </div>
        <div>
          <Telescope />
          <span>
            <strong>Raw evidence</strong>
            <small>Retain every returned field below the summary.</small>
          </span>
        </div>
      </section>

      <HuntQueryStudio
        canManageDetections={canManageDetections}
        canManageHunts={canManageHunts}
        savedHunts={data.savedHunts}
        schema={schema}
      />
    </PageContainer>
  );
}
