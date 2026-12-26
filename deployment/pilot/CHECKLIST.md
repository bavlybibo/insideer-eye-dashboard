# Supervised acceptance and recovery

Record site, build ID, host alias, authorized operator, UTC start/end, event receipt, identity match, reconnect, resource measurements and pass/stop reason. Do not record credentials.

## One → three → ten

- [ ] IT confirms authorization, network isolation, certificate ownership, approved hash/signing status, privacy, retention and backup restoration plan. Verify distinct operator/device origins. An unapproved client cannot use the agent origin. The scheduler has one current heartbeat.
- [ ] **One PC.** Preflight and enroll. Confirm exactly one matching Windows row with a recent heartbeat, policy acknowledgment, service health only and no unexpected capabilities. Record last stored sample time, local queue depth, CPU and memory when available. Wait for a real persisted sample. Normal idle operation is enough. No test files, user activity, commands or remediation are needed.
- [ ] Briefly interrupt reaching the pilot ingress from this PC only under IT supervision. Keep the service running for at least one sample interval (60–90 seconds). Restore connectivity. Verify the same ID, new heartbeat, prior evidence retained, queued samples drained and a newer stored event. Do not infer delivery from a zero queue. Verify service Stop/Start and ordinary reboot recovery when approved.
- [ ] **Two additional PCs.** Verify both unique identities and certificate bindings while the first remains fresh. Compare all three timestamps and latest queue states. Stop on recurring failures, privacy concerns or abnormal resource use.
- [ ] **Seven remaining PCs.** Add only approved roster entries. Use a different token and unique certificate for each endpoint. Confirm ten distinct hosts, ten recent authenticated heartbeats, independent persisted samples and no growing queue. Verify sorting and filtering in Agents. Record provider limitations and exceptions. Do not sign off a failed stage.
- [ ] At the end, demonstrate uninstall on one IT-selected machine under the retention policy. Check service absence and certificate withdrawal. Never clone an identity to restore the count.

## Stop and recover

Pause enrollment on any discrepancy. For an affected PC stop only its service, preserve the identity, local queue, protected directory and version-matched installer. Remove the certificate from the roster and revoke it if compromised. Follow Windows/QUICK_START.md for deliberate removal. Prefer same-host restore over re-enrolling.

For a server incident block ingress, stop Scheduler and Web, preserve logs without tokens and take an encrypted database backup. Restore the known-good application and matching schema backup into the authorized pilot instance using IT's recovery tooling. Do not perform destructive schema downgrades or restore a live snapshot over active connections. Revalidate the roster, database origin, role separation and one machine before resuming. Never replay enrollment tokens. Record any samples lost beyond retention or queue capacity.
