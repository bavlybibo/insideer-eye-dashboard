import {
  AlertTriangle,
  Fingerprint,
  HelpCircle,
  CircleCheck,
} from "lucide-react";

import { InlineSurface, Section } from "@/components/experience/surfaces";
import { TextBody, TextLabel, TextSecondary } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Incident } from "@/types/incident";

export function IncidentAnswerLayer({ incident }: { incident: Incident }) {
  const missing = incident.evidence.length === 0 || incident.confidence < 75;
  return (
    <Section aria-labelledby="incident-answer-title" id="summary" className="pt-0">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(17rem,0.65fr)]">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.12em] text-danger">Answer</p>
          <h2 id="incident-answer-title" className="mt-2 text-xl font-semibold tracking-[-0.025em] sm:text-2xl">
            {incident.summary}
          </h2>
          <TextBody className="mt-3 max-w-4xl text-foreground/82">
            {incident.blastRadius} may be affected. Review is required before intent, disposition, or a high-impact response is assigned.
          </TextBody>
        </div>
        <InlineSurface className="self-start border-warning/25 bg-warning/[0.045]">
          <TextLabel className="text-warning">What remains unknown</TextLabel>
          <TextSecondary className="mt-1">
            {missing
              ? "Evidence is incomplete. Attribution, destination approval, or provider confirmation still needs review."
              : "The evidence is sufficiently correlated for investigation, but human review is still required before response."}
          </TextSecondary>
        </InlineSurface>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <AuthorityItem
          icon={CircleCheck}
          label="Verified fact"
          title={`${incident.evidence.length} evidence records are linked`}
          detail="Evidence records carry source and capture time."
          tone="fact"
        />
        <AuthorityItem
          icon={Fingerprint}
          label="System conclusion"
          title={`${incident.signals} signals were correlated`}
          detail={`Detection source: ${incident.source}`}
          tone="inference"
        />
        <AuthorityItem
          icon={HelpCircle}
          label="Analyst hypothesis"
          title={incident.rootCauseHypothesis}
          detail="Requires accountable human confirmation."
          tone="hypothesis"
        />
        <AuthorityItem
          icon={AlertTriangle}
          label="Missing information"
          title={incident.confidence < 80 ? "Correlation confidence needs strengthening" : "No verified response evidence is attached"}
          detail="Missing evidence stays visible and cannot be replaced by a zero value."
          tone="missing"
        />
      </div>
    </Section>
  );
}

function AuthorityItem({
  icon: Icon,
  label,
  title,
  detail,
  tone,
}: {
  icon: typeof CircleCheck;
  label: string;
  title: string;
  detail: string;
  tone: "fact" | "inference" | "hypothesis" | "missing";
}) {
  const styles = {
    fact: "border-success/25 bg-success/[0.045] text-success",
    inference: "border-info/25 bg-info/[0.045] text-info",
    hypothesis: "border-border bg-muted/25 text-foreground",
    missing: "border-warning/25 bg-warning/[0.045] text-warning",
  }[tone];
  return (
    <div className={cn("min-w-0 border-l-2 py-2 pl-3", styles)}>
      <div className="flex items-center gap-2">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span className="text-sm font-semibold uppercase tracking-[0.08em]">{label}</span>
      </div>
      <p className="mt-2 line-clamp-3 text-sm font-semibold leading-5 text-foreground">{title}</p>
      <p className="mt-1 line-clamp-2 text-sm leading-5 text-muted-foreground">{detail}</p>
    </div>
  );
}

