export type HuntingCoverageInput = {
  requestedTimeRangeHours: number;
  effectiveTimeRangeHours: number;
  recordsExamined: number;
  matchingRecordsBeforeResultLimit: number;
  returnedRecords: number;
  sourceLimit: number;
  sourceTruncated: boolean;
  resultLimit: number;
  resultTruncated: boolean;
};

export function buildHuntingCoverage(input: HuntingCoverageInput) {
  const reasons: string[] = [];
  if (input.requestedTimeRangeHours > input.effectiveTimeRangeHours) reasons.push("retention_window_clipped");
  if (input.sourceTruncated) reasons.push("source_row_cap");
  if (input.resultTruncated) reasons.push("result_row_cap");
  return {
    ...input,
    completeness: reasons.length ? "partial" as const : "complete" as const,
    reasons,
  };
}
