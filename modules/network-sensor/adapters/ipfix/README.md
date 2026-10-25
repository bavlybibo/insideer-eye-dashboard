# NetFlow v9 / IPFIX adapter — NOT IMPLEMENTED (committed plan)

RECOMMENDED for v0.1, not implemented; per handoff §5 this is recorded as
PARTIAL with a committed contract/fixture plan:

1. Contract: reuse NetworkFlowV1 with `sourceType=ipfix`,
   `collectionMode=flow_export`; observationId binds the scoped
   (sensor, observation domain, flow id, uptime-millis) tuple.
2. Template lifecycle REQUIRED: template withdrawal/refresh must be modeled
   as provider quality events, never silent field drift.
3. Fixtures: sample template + data sets, template-loss and
   template-refresh failure corpora under fixtures/negative/.
4. Escalation: none required (new producer), but broad flow-export claims
   are blocked until this adapter ships.
