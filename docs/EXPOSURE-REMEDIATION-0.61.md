# Exposure → Remediation 0.61

## Purpose

0.61 converts exposure findings from a prioritization-only workspace into governed remediation objectives without weakening the existing distinction between security risk, business criticality and exploitation evidence.

## Evidence model

Applicability is an eligibility gate, not a weighted score. Only current exact-CPE assessment findings enter the active backlog. The contextual priority model then combines:

- exploitation evidence;
- EPSS probability as an exploitation-likelihood signal;
- explicit device criticality;
- observed 24-hour network listener/connection context;
- documented compensating controls.

CISA KEV confirmation applies a local urgency floor. Ransomware campaign evidence applies a stricter local floor. These are INSIDEER EYE prioritization policies, not universal CISA/FIRST SLA requirements.

Patch availability is represented separately as actionability. A missing patch must never make a real exposure look less important.

## CISA KEV truth

The default KEV feed is the CISA JSON feed. A successfully refreshed feed can support `confirmed` or `not_listed`. If the provider is unavailable, INSIDEER EYE reports `unavailable`; if an expired cache is used, negative status becomes `stale_unknown`. A provider outage is never converted to “not exploited”.

## EPSS truth

The FIRST public EPSS API is queried in bounded CVE batches. Probability and percentile are stored separately. EPSS probability remains the forecast input; percentile is presentation/ranking context. No universal EPSS high/medium/low bands are invented and EPSS is not multiplied by CVSS.

Authoritative references used for this design:

- CISA Known Exploited Vulnerabilities Catalog: `https://www.cisa.gov/known-exploited-vulnerabilities-catalog`
- FIRST EPSS: `https://www.first.org/epss/`
- FIRST EPSS API: `https://api.first.org/data/v1/epss`

## Objective lifecycle

A current CVE can create one scope-bound objective with:

- owner;
- contextual priority snapshot;
- due date;
- optional bounded maintenance window;
- compensating-control posture;
- expiring deferral or risk acceptance;
- optional 0.60 patch campaign linkage;
- verification result.

Default recommended due dates are local product policy: KEV on Tier 0/1 = 48h, other KEV = 72h, score ≥80 = 72h, score ≥65 = 7d, otherwise 30d. Operators can change the due date with an audited reason.

## Execution and verification

Exposure does not implement a second patch executor. It creates a normal 0.60 campaign, which retains approval, trusted package source, Canary/Pilot/Broad/Production waves, retry/reboot/rollback/exception and provider-receipt boundaries.

Campaign creation snapshots the objective due date and maintenance window. Install-wave starts and retries are refused outside the approved maintenance window; rollback is intentionally not blocked by that window.

An objective can be marked `verified` only when:

1. the current scope has zero applicable endpoints for the CVE;
2. a linked campaign, when present, has completed;
3. every endpoint that was affected when the objective opened has a fresh exposure assessment after the campaign completion (or after objective creation when remediation happened out-of-band).

Source exposure assessments are never rewritten by case/remediation governance.

## Repository cleanup

Before implementing 0.61, obsolete root release reports, validation snapshots and release-specific verifier scripts were removed. The maintained source keeps one generic verifier and one cumulative changelog. `tools/repository-hygiene-audit.mjs` prevents that root clutter from returning.
