# Adapter-only mapping correction (2026-10-24)

The user explicitly approved: "Approve adapter-only correction; keep
DetectionEvidenceV1 unchanged" after two synthetic compatibility cases failed
the actual existing V1 completeness parser.

Correction: V1 missingEvidence/completeness are derived exactly from existing V1
provider/truth rules. Offline maps to degraded, yielding provider_degraded and
provider_limited under those rules. No extra provider_unavailable reason is
invented when the resulting V1 fields cannot justify it. Original offline state
and Network-specific reasons remain in immutable Network source records and the
adapter's separate source-reference result. They never enter the closed V1 list
as arbitrary strings. A source limitation that would otherwise become stronger
truth causes adapter rejection. No parser, binary canonical writer, shared V1
content authority, privacy constant or Agent binding is changed.

Other A2D6.1 field classifications remain unchanged. N1 emits no production
alerts/incidents and attaches no inferred endpoint entities/screenshots. The
source-generation transport profile is separate from closed original v1 records;
original observation IDs and producer receipt time remain source provenance.
