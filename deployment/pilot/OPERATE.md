# Central server | IT operator

## Prepare once

Use a dedicated, encrypted, access-controlled Windows x64 server, PowerShell 7.4+, Node 22.16.0 / npm 10.9.2 and a **separate** PostgreSQL 16 instance with trusted TLS. IT must provide a dedicated empty database, owner with the required bootstrap rights, approved backup/key management, IdP and two private DNS names with valid server certificates. Do not use an existing cluster with shared insideer roles. Bootstrap can set role passwords across an instance. Archive the original kit and preserve protected backups separately.

In the extracted ControlPlane folder run Build once before the visit in a fresh unprivileged shell. It installs from package-lock.json, then compiles the included release sources. This creates private Next.js build keys and paths on the target, keeping the development host and its keys out of the kit. Use the approved npm registry. Allow the site build several GiB of free disk and memory. Never use a developer .env or place site settings inside this folder. Use a dedicated unprivileged account for the web process.

~~~powershell
node --version
npm --version
.\Server.ps1 Build
~~~

Outside this folder, prepare an IT-restricted settings directory. The examples below use $settings for the absolute path of this directory. Create separate migration.env, runtime.env and scheduler.env from the matching .env.example templates under deployment/pilot. Grant only the corresponding operator/process access to each. Set NODE_EXTRA_CA_CERTS before starting Node if the approved internal CA is not already trusted. Never disable TLS validation.

- **migration.env** contains the owner connection URL, verify-full and three distinct generated role passwords for insideer_runtime, insideer_scheduler and insideer_provider_admin. Never use it to run the web server. Match the two runtime URLs to those roles and the same pilot database. URL-encode username/password components. Use a single dedicated database and real server hostname.
- **runtime.env** uses the organization’s own tenant, organization and environment IDs. Match these three on each endpoint. Replace every .invalid host and REPLACE field. Configure exact private HTTPS console and agent origins. Register the console OIDC callback at /api/auth/oidc/callback with the IdP. Restrict IdP app assignment to approved IT groups and verify MFA. Map only enrollment administrators to it_admin. Other authorized observers use soc_analyst. Configure real encrypted storage, IT key-provider name, key ID and the 32-byte backup key from the provider (base64). Generate distinct random authentication, proxy and scheduler secrets of at least 32 bytes each. No private command-signing key. Never set up action or outbound integration schedules in this database.
- **scheduler.env** receives the identical scheduler token and only local job URLs. Do not copy the DB owner, OIDC or proxy secrets here.
- **AGENT_PILOT_ROSTER** is a comma-separated list of COMPUTERNAME=64_HEX_SHA256 entries from Windows Preflight checked independently against IT's issued client certificates. Use one unique leaf per computer. Limit ten. For each wave, replace the list with the complete cumulative authorized roster and restart Web before enrolling the new wave. Withdrawal takes effect on Web restart. For emergency removal immediately block at ingress and revoke with the CA. Do not reuse a consumed certificate or device identity.

## Private access

Terminate TLS on the same dedicated host. Bind the ingress **only** to its approved private IPv4 address on 443. Restrict by company network ACLs to the approved machines and IT console subnet. No public DNS publishing, port forwarding or public listeners. Port 3162 stays on 127.0.0.1. Never expose PostgreSQL or scheduler endpoints to PCs. Keep the server free of other local tenants.

Use the company's approved gateway or adapt deployment/pilot/Caddyfile.example with Caddy 2.10+ and absolute certificate paths. Set PILOT_PROXY_SECRET in its protected environment to the same proxy secret. The two HTTPS hosts must be distinct. Only the agent origin accepts the four health endpoints and requires a trusted client certificate. The gateway must validate expiry and revocation, strip external identity and forwarding headers, replace the secret header and inject the verified leaf certificate SHA-256 (not the public-key hash). Maintain revocation controls via IT and the application roster. Verify the ingress rejects untrusted clients before issuing a token. Example requires site validation. See [client TLS](https://caddyserver.com/docs/caddyfile/directives/tls) and [request placeholders](https://caddyserver.com/docs/json/apps/http/). Do not log headers or tokens.

~~~powershell
caddy validate --config "$settings\Caddyfile" --adapter caddyfile
~~~

## Start and stop

Use a fresh, dedicated process environment. Do not inherit previous development variables. Check the database name before Migrate. Execute Migrate once from the authorized setup account. It runs role creation, the pinned migration chain through 049, then role grants. Do not migrate a retained installation for this pilot. Failure means stop and diagnose.

~~~powershell
.\Server.ps1 Migrate -Settings "$settings\migration.env"
.\Server.ps1 Check -Settings "$settings\runtime.env"
.\Server.ps1 Web -Settings "$settings\runtime.env"
~~~

Leave Web running. In a **second** PowerShell window at ControlPlane check readiness and start one scheduler.

~~~powershell
.\Server.ps1 Status
.\Server.ps1 Scheduler -Settings "$settings\scheduler.env"
~~~

Start the validated ingress using IT's service manager. Verify the console HTTPS certificate and sign in. Check Platform health and the scheduler terminal for a successful cycle. Readiness alone does not establish scheduler freshness. For ordinary restarts start PostgreSQL, Web, Scheduler and then ingress, without Migrate. Use the same working directory and arguments under IT's process manager with restart on failure for unattended operation. For foreground shutdown stop intake, then Ctrl+C in Scheduler, then Web. Confirm both exit before orderly PostgreSQL shutdown. Never delete its data directory.

## Troubleshoot

- Check fails — review the named setting. Remove conflicting inherited variables. Never share completed configuration to diagnose failures.
- Database unavailable — verify the TLS host, CA, DNS, owner/runtime role separation, schema head and grants. Never bypass RLS or downgrade verify-full.
- Sign-in or enrollment denied — verify OIDC issuer, group and MFA claims, assigned role, callback host, tenant scope, computer name, active certificate roster, endpoint certificate chain, private agent origin and valid unconsumed grant. Check the reverse proxy TLS result and stripped headers. Never log or replay a token.
- Heartbeat absent — inspect the service, Windows clock and reachability from that machine. A stored Agent row alone is not an active connection. Delayed delivery — compare the last confirmed sample time with queue depth. Preserve unsent data and diagnose before reinstalling.
