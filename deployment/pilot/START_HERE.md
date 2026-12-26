# INSIDEER EYE | Private Windows monitoring pilot

One dedicated control plane with PostgreSQL, one scheduler, a browser console and one reusable Windows x64 package. Use only on approved machines with company IT present. Start at **one** PC. Stop if any gate fails. No customer or development databases, test identities, client keys, credentials, model files or activity records are bundled.

## Before travelling

- Bring the complete ZIP and verify its SHA-256 over an independent channel. Keep it private. The Windows executable is **unsigned**. If policy requires signing, stop until IT has an approved signed distribution. Never turn off OS protection.
- Arrange the private server, database, operator login, private DNS and PKI below. Prepare the approved endpoint list and IT-issued device certificates. An administrator must be able to install a Windows service. Confirm outbound private HTTPS only and working time synchronization.
- Use an approved npm registry on the server and finish the one-time site build in advance. The ten endpoints do not need Node, npm, PostgreSQL or Python.
- Review with IT that this pilot collects service health only. The Backend still requires protected computer and scope identifiers, hostname, OS, architecture, heartbeat and event times, policy, integrity, provider state, queue depth, Agent CPU and memory. No user activity monitoring or remote response worker is started by this build. Agree retention and offboarding before enrollment.

## Operate

1. Follow the server guide at `ControlPlane/OPERATE.md` on the separate private server. Follow the endpoint guide at `Windows/QUICK_START.md` on each approved endpoint. Prepare and preflight the first PC to obtain its public roster entry before starting Web.
2. Work through [the acceptance and recovery checklist](CHECKLIST.md). Keep the CompanyPilot package private. Never copy the server settings, production signing keys, client credentials or operator sessions into the kit.
3. Keep the service running normally after successful installation. Open **Agents** for delivery status. Expand an endpoint for the last persisted sample time, policy and provider details. Use **Search & filter** to find the hostname. Missing readings, waiting, offline and zero backlog mean distinct things.
4. The development Intelligence records stay in their original environment. The pilot has no user-day inputs and runs no behavioral inference. The absence of scores is expected.

**Evidence boundary**  The release candidate was built and reviewed on the development system. An installer dry run is not a Windows service installation. A working development browser is not evidence of company network, mTLS or ten-device acceptance. Record actual results on site.
