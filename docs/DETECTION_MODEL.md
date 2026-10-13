# Detection Model

## Deterministic rules in 0.26.0

- Sensitive file copied to removable media.
- Sensitive file uploaded to an unapproved cloud destination.
- Endpoint agent tampering.
- Privileged tool execution outside declared maintenance context.

Each match records:

- rule ID and version,
- exact matched conditions,
- source event ID,
- explanation,
- required evidence,
- data completeness,
- risk contribution,
- evaluation time.

No rule executes untrusted code.

## Explainable risk v1

The risk score combines deterministic matches, data sensitivity, destination trust, mitigating maintenance context and missing telemetry. Every contribution is visible. The score is a review-priority signal, not proof of intent.

## Future behavioral engine

P1/P2 may add moving averages, percentile deviation, peer-group rarity and risk decay after enough real telemetry exists. Confidence will not be displayed without a documented calculation.
