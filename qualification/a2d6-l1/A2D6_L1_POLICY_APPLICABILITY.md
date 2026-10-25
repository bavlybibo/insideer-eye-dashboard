# A2D6-L1 Linux Policy Applicability

Authority 1.5 remains unchanged. A verified/digest-bound policy is not proof that
every policy field is applied. The Linux producer validates and retains the
additive document; local collection configuration controls the read-only fleet.
No policy engine or new command trust is introduced here.

| Fields (all members of a named group unless qualified) | Classification | Current behavior |
| --- | --- | --- |
| schemaVersion, policyId, version, issuedAt, authority | SUPPORTED | Validate identity, scheduling bounds, receipt version/bundle, device/scope, freshness and canonical content digest; retain verified policy identity |
| heartbeatIntervalSeconds | SUPPORTED | Effective heartbeat scheduling uses a currently verified policy, with existing local fallback |
| etag | SUPPORTED | Existing policy retrieval/cache identity; not authorization by itself |
| commandPollIntervalSeconds | NOT_APPLICABLE | Bounds validated/digest retained; read-only command worker performs no traffic regardless of value |
| capabilities.safeCommands | UNSUPPORTED | Dashboard forces false; independent enrolled-platform server guard and local read-only boundary deny execution |
| capabilities.health/processActivity/dataMovement/networkAttribution/sessionPresence | IGNORED_BY_DESIGN | Digest-bound declarations; these remote booleans do not hot-toggle Linux providers. Local provider config, scope and observation quality govern collection |
| capabilities.registryActivity/usbPortMonitoring/foregroundActivity/clipboardActivity/removableTransferCorrelation | UNSUPPORTED | Dashboard masks false; no Linux implementation is claimed |
| dashboardControls.allow* | UNSUPPORTED | All masked false before receipt issuance. No Linux fleet command is queued/delivered/executable |
| dashboardControls.requireReason/maximumCommandTtlSeconds/humanApprovalRequiredForContainment | NOT_APPLICABLE | Retained and digest-bound; no Linux fleet command path can reach execution |
| eventBatch.maximumEvents/maximumDelaySeconds | IGNORED_BY_DESIGN | Existing local batch/queue configuration is authoritative; no remote hot-application claim |
| privacy.collectClipboardMetadata/collectForegroundApplicationName | UNSUPPORTED | Masked false; no Linux foreground/clipboard provider |
| Other privacy fields, network.collectPacketContent, dataMovement.collectFileContent | IGNORED_BY_DESIGN | Retained/digest-bound policy statements; existing local metadata-only collection/privacy invariants are not changed by remote fields |
| performance | IGNORED_BY_DESIGN | Retained/digest-bound; no remote adaptive-mode/hot-scheduling claim |
| risk | IGNORED_BY_DESIGN | Retained/digest-bound; no Linux policy-driven rule enforcement claim |
| deviceControls | UNSUPPORTED | USB mutation/unknown-storage controls disabled and hashes cleared in Linux projection |
| aiGovernance | UNSUPPORTED | enabled/discoveryEnabled false; no Linux enforcement or collection claim |
| sensitiveDataGuard | UNSUPPORTED | enabled false; no Linux DLP/content enforcement claim |
| endpointOperations | UNSUPPORTED | Disabled/observe mode; automatic changes, software actions and self-healing mutation false |
| network.approvedDomains | IGNORED_BY_DESIGN | Retained/digest-bound; not a Linux network allow/block engine |
| dataMovement.extensions/monitoredLocations | IGNORED_BY_DESIGN | Retained/digest-bound; local watched-root bounds control scope, no remote path expansion |
| Future/additive fields | IGNORED_BY_DESIGN | Preserved in the existing open records and covered by digest; never interpreted as newly granted authority |

Software inventory is a six-provider catalog capability, not a newly invented
policy field. Windows receives its original policy unchanged. Tests verify Linux
masking before the existing receipt hash, tamper/scope rejection, unchanged
Windows projection and independent command refusal. Real policy delivery,
receipt persistence and post-reconnect behavior require an approved isolated
Dashboard/database and safe Linux host.
