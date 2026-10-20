import { supportSlaSnapshot } from "@/services/support-ticket-lifecycle";
import type { SupportResolutionCode } from "@/types/support";

export const resolutionCodes: Array<{ value: SupportResolutionCode; label: string }> = [
  { value: "resolved", label: "Resolved" },
  { value: "user_education", label: "User education" },
  { value: "configuration_change", label: "Configuration change" },
  { value: "policy_change", label: "Policy change" },
  { value: "software_fix", label: "Software fix" },
  { value: "hardware_fix", label: "Hardware fix" },
  { value: "duplicate", label: "Duplicate" },
  { value: "not_reproducible", label: "Not reproducible" },
  { value: "security_containment", label: "Security containment" },
  { value: "other", label: "Other" },
];

export function durationLabel(milliseconds?: number) {
  if (milliseconds === undefined || !Number.isFinite(milliseconds)) return "complete";
  const absolute = Math.abs(milliseconds);
  const minutes = Math.ceil(absolute / 60_000);
  const value =
    minutes < 60 ? `${minutes}m` : minutes < 1440 ? `${Math.ceil(minutes / 60)}h` : `${Math.ceil(minutes / 1440)}d`;
  return milliseconds < 0 ? `${value} overdue` : `${value} remaining`;
}

export function slaTone(state: ReturnType<typeof supportSlaSnapshot>["resolution"]) {
  if (state === "breached") return "danger" as const;
  if (state === "at_risk") return "warning" as const;
  if (state === "paused") return "info" as const;
  if (state === "met") return "success" as const;
  return "neutral" as const;
}
