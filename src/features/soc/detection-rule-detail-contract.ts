import type {
  DetectionRule,
  DetectionRuleBacktest,
  DetectionRuleRun,
  DetectionRuleVersion,
} from "@/types/detection-engineering";

export type DetectionRuleDetail = {
  rule: DetectionRule;
  versions: DetectionRuleVersion[];
  backtests: DetectionRuleBacktest[];
  runs: DetectionRuleRun[];
};

export function readDetectionRuleDetail(payload: unknown): DetectionRuleDetail {
  const detail = (payload as { data?: DetectionRuleDetail }).data;
  if (!detail?.rule) throw new Error("Rule detail response did not include a rule.");
  return detail;
}
