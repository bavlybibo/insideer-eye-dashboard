import type { IncidentCenterData } from "@/types/incident";

type IncidentItem = IncidentCenterData["incidents"][number];

export function incidentInvestigationStage(incident: IncidentItem) {
  if (incident.status === "resolved" || incident.status === "false-positive") return "Closed";
  if (incident.status === "contained" || incident.status === "monitoring") return "Verification";
  if (incident.responseActions?.some((action) => ["approved", "sent", "acknowledged", "executed", "verification_pending", "verified"].includes(action.state))) return "Response";
  if (incident.confidence >= 80) return "Validated";
  return "Evidence review";
}

export function incidentEvidenceCompleteness(incident: IncidentItem) {
  return Math.min(100, incident.evidence.length * 12 + incident.entities.length * 4 + (incident.attackPath.length ? 20 : 0));
}

export function incidentApprovalState(incident: IncidentItem) {
  const states = incident.responseActions?.map((action) => action.state) ?? [];
  if (states.some((state) => ["approved", "sent", "acknowledged", "executed", "verification_pending", "verified"].includes(state))) return "Approved";
  if (states.includes("pending_approval")) return "Awaiting approval";
  return incident.recommendations.some((item) => item.requiresApproval) ? "Approval required" : "No approval";
}

export function incidentVerificationState(incident: IncidentItem) {
  if (incident.responseActions?.some((action) => action.state === "verified") || incident.status === "resolved") return "Provider verified";
  if (incident.responseActions?.some((action) => action.state === "verification_pending" || action.state === "executed")) return "Verification pending";
  return "Not executed";
}
