export function formatExposurePercent(value?: number | null) {
  return typeof value === "number" ? `${(value * 100).toFixed(value < 0.1 ? 1 : 0)}%` : "—";
}

export function exposurePriorityTone(score: number) {
  return score >= 85 ? "danger" : score >= 65 ? "warning" : "info";
}
