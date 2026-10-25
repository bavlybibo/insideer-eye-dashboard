# Network Detection Pack v0.1

Status: DETERMINISTIC FIXTURE SPECIFICATION, NOT AUTOMATICALLY ENABLED

Rules are in `network-detections-v0.1.json`. Each rule requires positive, boundary, and negative fixtures. Thresholds are scoped per tenant/environment/sensor or asset as declared. Warm-up and allowlists are evidence, not silent suppressions. Outputs must be canonical `NetworkDetectionV1` with exact evidence IDs and completeness.

