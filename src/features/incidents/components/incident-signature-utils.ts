export function incidentConfidenceTone(confidence: number) {
  if (confidence >= 85) return "success" as const;
  if (confidence >= 65) return "warning" as const;
  return "neutral" as const;
}
