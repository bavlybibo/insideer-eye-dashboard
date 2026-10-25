# Provider truthfulness

The UI distinguishes `observed-zero`, `no-data-window`, `not-collected`, `provider-unavailable`, `permission-denied`, `not-configured`, `loading` and `error`. Zero is shown only when a configured/available source actually returned zero within the relevant scope/window.

Identity/device external providers default to disabled. Data Fabric connectors expose their own configured/health/last-sync truth. Endpoint command/support/remediation authorization remains separate from Agent/provider execution receipts. External at-rest or immutable-storage configuration is never presented as verified evidence until the provider/deployment supplies proof.
