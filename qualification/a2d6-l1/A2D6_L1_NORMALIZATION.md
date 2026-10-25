# Linux Producer Normalization

Authority 1.5 and canonical telemetry enums are unchanged. The existing open
`metadata` JSON record carries provider terminology; no new top-level wire field
or database column is introduced. All Linux lifecycle records remain PARTIAL
bounded snapshot differences, not lossless lifecycle events or verified actions.

| Linux raw value | Canonical value | Raw value preserved where | Truth semantic | Loss / limitation |
| --- | --- | --- | --- | --- |
| process_start | process_start | metadata.rawEventType | Process first observed in current procfs scope | Not a precise kernel creation event |
| process_exit | process_stop | metadata.rawEventType | Process no longer observed after a complete scope comparison | Exact exit time unavailable; partial scans do not manufacture disappearance |
| file_create | file_created | metadata.rawEventType | File first observed; canonical family only, not proven creation causality | File birth time, origin and creating process unavailable |
| file_modify | file_modified | metadata.rawEventType | Watched-file size/mtime/ctime metadata changed | Does not prove a write, read, copy or source/destination relationship |
| file_delete | file_deleted | metadata.rawEventType | File no longer observed after complete watched-scope comparison | Exact deletion time/cause unavailable |
| network_socket_open, non-listener | network_connection | metadata.rawEventType and metadata.transition | Local socket first observed | Not a handshake or lossless connection history |
| network_socket_open, listener | network_listener | metadata.rawEventType and metadata.transition | Local listener first observed | No network-wide visibility or packet inspection |
| network_socket_close | network_connection or network_listener by the previous socket category | metadata.rawEventType and metadata.transition | Socket no longer observed, not a new connection/listener | Exact close time unavailable; UI labels the disappearance explicitly |
| watched_path_metadata file classification | Omitted optional file.classification | metadata.classificationScope | Describes collection scope, not information sensitivity | No public/internal/confidential/restricted sensitivity is invented |
| parent PID 0 | Omitted optional process.parentPid | No raw parent field; loss recorded here | Linux parent unavailable at canonical positive-PID boundary | Zero is not serialized as a valid canonical process target |
| unknown raw event name | Unchanged unknown name | metadata.rawEventType | No stronger meaning assigned | Canonical validator rejects; no accepted unknown fallback |

`metadata.operationSemantics=observed_snapshot_difference`, provider identity,
copyCausality=UNAVAILABLE and removableDeviceIdentity=UNAVAILABLE accompany file
observations. Network provenance is AGENT_DERIVED, never NETWORK_SENSOR.
Linux-specific UI labels are first-observed/metadata-changed/no-longer-observed;
the canonical event family is not shown as proof of kernel/file causality.

Process identity is the approved strict metadata.processInstanceIdentity union:
bootIdentity UUID + numeric PID + startIdentity decimal u64 ticks. The convenience
processInstanceKey is not a substitute. Tick strings are not converted to epoch
time or JavaScript numbers. Existing telemetry JSON persistence retains all
components without a migration. Missing/invalid identities cannot gain a Linux
PID-only read-model key or any response authority.

Producer-generated synthetic fixtures are exported by the Rust unit test and
validated through the actual Dashboard schema and endpoint read model. This is
DETERMINISTIC_BEHAVIORAL evidence, not Linux live collection or database proof.
