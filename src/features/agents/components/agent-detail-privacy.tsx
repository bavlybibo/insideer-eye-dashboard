import { CheckCircle2, Clock3, Database, FileKey, ShieldCheck } from "lucide-react";

import { MetricStrip, PageSurface, Section } from "@/components/experience/surfaces";
import { TextSecondary } from "@/components/experience/typography";
import {
  AgentIntegrityNotice,
  AgentMetric,
  AgentSectionHeading,
  AgentTruthRibbon,
} from "@/features/agents/components/agent-experience-primitives";
import type { AgentDetail } from "@/types/agent-control-plane";

export function AgentPrivacyTab({ detail }: { detail: AgentDetail }) {
  const receipt = detail.privacyReceipt;
  const heartbeat = detail.heartbeats[0];
  return (
    <PageSurface className="agent-privacy-workspace">
      <div className="agent-privacy-receipt-head flex flex-col gap-4 p-6 lg:flex-row lg:items-start lg:justify-between">
        <div><p className="agent-section-eyebrow">INSIDEER EYE Privacy Receipt</p><h2>Security evidence without employee surveillance</h2><TextSecondary>{receipt.collectionReason}</TextSecondary></div>
        <AgentTruthRibbon truthState={receipt.truthState} providerMode={receipt.source} freshness={receipt.lastIntegrityVerification} />
      </div>
      <div className="agent-privacy-columns grid border-y border-border/70 lg:grid-cols-2">
        <Section>
          <AgentSectionHeading eyebrow="Collected" title="Operational metadata" description="Fields collected because they support endpoint health, evidence correlation or governed response." />
          <ul className="agent-receipt-list agent-receipt-collected mt-4 grid gap-2">{receipt.collected.map((item) => <li key={item}><CheckCircle2 />{item}</li>)}</ul>
        </Section>
        <Section>
          <AgentSectionHeading eyebrow="Not collected" title="Deliberately omitted" description="These categories are excluded to preserve the product’s privacy-first boundary." />
          <ul className="agent-receipt-list agent-receipt-omitted mt-4 grid gap-2">{receipt.notCollected.map((item) => <li key={item}><ShieldCheck />{item}</li>)}</ul>
        </Section>
      </div>
      <Section className="agent-queue-integrity-section p-6">
        <AgentSectionHeading eyebrow="Queue integrity" title="Local delivery chain" description="A reported hash is displayed as evidence from the Agent; it is not called cryptographically verified unless Backend validation supports that claim." />
        <MetricStrip className="agent-metric-strip overflow-hidden rounded-2xl bg-card/95 xl:grid-cols-4">
          <AgentMetric label="Queue depth" value={heartbeat?.telemetry.queueDepth ?? detail.agent.queuedTelemetryEvents} detail="Local events waiting for delivery" icon={Database} tone="info" />
          <AgentMetric label="Integrity state" value={receipt.integrityState} detail="Latest reported Agent state" icon={ShieldCheck} tone={receipt.integrityState === "verified" ? "success" : "warning"} />
          <AgentMetric label="Retention" value={receipt.retentionClass} detail="Applied evidence class" icon={Clock3} tone="neutral" />
          <AgentMetric label="Classification" value={receipt.privacyClassification} detail="Access and handling level" icon={FileKey} tone="info" />
        </MetricStrip>
        <div className="mt-5"><AgentIntegrityNotice integrity={receipt.integrityState} message={receipt.queueIntegrityHash ? `Queue head reference: ${receipt.queueIntegrityHash}` : "No queue integrity reference has been reported."} /></div>
      </Section>
    </PageSurface>
  );
}
