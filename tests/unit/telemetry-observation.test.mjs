import test from "node:test";
import assert from "node:assert/strict";
import { describeTelemetryObservation } from "../../src/lib/telemetry-observation.ts";
const base = { eventType: "file_modified", truthState: "provider_observed", metadata: {} };
test("audit access, correlated transfer and device presence retain separate analyst semantics", () => {
  const audit = describeTelemetryObservation({ ...base, eventType: "file_write_access", userId: "opaque", metadata: { actorAttribution: "native_audit_subject_sid" } });
  assert.equal(audit.semantics, "Audited write access"); assert.equal(audit.coverage, "Partial collection"); assert.equal(audit.behaviorInput, "investigation_only");
  const correlation = describeTelemetryObservation({ ...base, behavior: { truthClass: "CORRELATED" } });
  assert.equal(correlation.semantics, "Correlated transfer"); assert.equal(correlation.behaviorInput, "investigation_only");
  const presence = describeTelemetryObservation({ ...base, eventType: "usb_connected", userId: "endpoint-owner" });
  assert.equal(presence.actorObserved, false); assert.equal(presence.semantics, "Device presence");
});
test("foreground context is not attribution and exact native generation is retained as text", () => {
  const event = describeTelemetryObservation({ ...base, userId: "opaque", metadata: { actorAttribution: "verified_process_token_owner", processAttribution: "foreground_context_only", nativeProcessCreationTime100ns: "134413956011234567" } });
  assert.equal(event.actorObserved, false); assert.equal(event.processGeneration, "134413956011234567");
  assert.equal(event.coverage, "Coverage not established");
});

test("unsupported actor claims never become operating-system attribution", () => {
  const claim = describeTelemetryObservation({ ...base, userId: "endpoint-owner", metadata: { actorAttribution: "machine_owner" } });
  assert.equal(claim.actorObserved, false);
  assert.equal(claim.behaviorInput, "investigation_only");
});
