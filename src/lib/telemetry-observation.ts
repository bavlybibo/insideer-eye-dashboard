/** Analyst-facing evidence semantics. No foreground/device ownership inference. */
export function describeTelemetryObservation(event: {
  eventType: string;
  userId?: string;
  truthState: string;
  metadata: Record<string, unknown>;
  behavior?: { truthClass?: string; operationSemantics?: string };
}) {
  const m = event.metadata;
  const audit = event.eventType === "file_write_access" || event.behavior?.operationSemantics === "AUDITED_ACCESS_USED";
  const correlation = event.behavior?.truthClass === "CORRELATED" || event.behavior?.operationSemantics === "CORRELATED_TRANSFER";
  const presence = m.observationMode === "presence_reconciliation" || event.eventType.startsWith("usb_");
  const actorObserved = Boolean(event.userId) && ["native_audit_subject_sid", "verified_process_token_owner", "native_session_reconciled"].includes(String(m.actorAttribution)) &&
    m.processAttribution !== "foreground_context_only" && m.observationMode !== "snapshot" && !presence;
  const nonHuman = ["system", "service"].includes(String(m.actorKind));
  const actor = nonHuman ? "System / service principal" : actorObserved ? "OS principal observed" : "Actor unavailable";
  const semantics = audit ? "Audited write access" : correlation ? "Correlated transfer" : presence ? "Device presence" :
    event.eventType.startsWith("file_") ? "File change observed" : "Native observation";
  const explanation = audit ? "Windows recorded a subject using write access. This does not establish a completed copy, deletion or model input." :
    correlation ? "Related observations suggest a transfer; they do not prove a separate completed user action." :
    presence ? "Device presence does not identify the person who connected or removed it." :
    !actorObserved ? "No causal actor was established. Foreground activity and endpoint ownership are not attribution." :
    "The operating system supplied a principal; employee identity requires a verified scoped directory binding.";
  const coverage = String(m.sensorCoverage ?? "unknown");
  return { actor, actorObserved, semantics, explanation,
    coverage: coverage === "partial" || audit ? "Partial collection" : coverage === "full" ? "Provider scope covered" : "Coverage not established",
    processGeneration: typeof m.nativeProcessCreationTime100ns === "string" ? m.nativeProcessCreationTime100ns : undefined,
    behaviorInput: audit || correlation || presence || !actorObserved || nonHuman ? "investigation_only" : "requires_directory_binding_and_complete_coverage",
  };
}
