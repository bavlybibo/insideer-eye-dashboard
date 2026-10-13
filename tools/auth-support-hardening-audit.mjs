import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const checks = [];
function read(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }
function check(name, ok) { checks.push({ name, ok: Boolean(ok) }); }
function has(rel, ...needles) { const text = read(rel); return needles.every((needle) => text.includes(needle)); }

check("Login separates emergency access from primary SSO", has("src/features/auth/components/login-experience.tsx", "Emergency break-glass access", "breakGlassReason", "rememberMe: false"));
check("Login preserves only safe internal returnTo", has("src/app/(auth)/login/page.tsx", "startsWith(\"/\")", "!value.startsWith(\"//\")"));
check("Break-glass reason has server-side minimum", has("src/app/api/auth/login/route.ts", "break_glass_reason_rejected", "breakGlassReason"));
check("Registration has bounded schema and governance reason", has("src/schemas/auth.schema.ts", "accessReason", ".min(12", "registrationRequestActionSchema"));
check("Registration has dedicated hashed rate limiting", has("src/lib/auth/rate-limit.ts", "checkRegistrationRateLimit", "createHash", "registration"));
check("Registration response avoids request identifier disclosure", !read("src/app/api/auth/register-request/route.ts").includes("requestId:"));
check("Registration workflow has protected admin action route", has("src/app/api/admin/access-requests/[requestId]/route.ts", "users.manage", "updateRegistrationRequest"));
check("Registration lifecycle migration exists", has("database/migrations/023_auth_support_experience_hardening.sql", "reviewed", "fulfilled", "request_count", "support_tickets_queue_idx"));
check("Identity recovery does not implement local password reset", has("src/app/(auth)/forgot-password/page.tsx", "does not issue or reset normal workforce passwords", "Emergency account recovery is deliberately not self-service"));
check("MFA page delegates workforce MFA to IdP", has("src/app/(auth)/verify-mfa/page.tsx", "MFA stays with your identity provider", "does not run a second, local MFA challenge"));

check("Support queue is separated from conversation", fs.existsSync(path.join(root, "src/features/support/support-ticket-queue.tsx")) && fs.existsSync(path.join(root, "src/features/support/support-conversation.tsx")));
check("Support uses awaiting-read truth instead of generic unread label", has("src/features/support/support-ticket-queue.tsx", "awaiting read") && !read("src/features/support/support-ticket-queue.tsx").includes(">Unread<"));
check("Support close is disabled during an active remote session", has("src/features/support/support-ticket-service-desk-panel.tsx", "hasActiveRemoteSession", "End the attended remote session before resolving or closing this request", "props.hasActiveRemoteSession"));
check("Server blocks closing ticket with active remote session", has("src/services/support-ticket-governance.service.ts", "hasActiveRemoteSession", "End the attended remote session before resolving or closing this request") && has("src/repositories/support/support-ticket.repository.ts", "remote_support_sessions", "waiting_for_consent", "paused"));
check("Server blocks duplicate active remote sessions", has("src/services/attended-support.service.ts", "already active or awaiting consent", "waiting_for_consent", "requested"));
check("Closed tickets reject new operator messages", has("src/services/support.service.ts", "ticket.state === \"closed\""));
check("Remote support requires meaningful IT-action reason", has("src/features/support/remote-support-live-panel.tsx", "reason.trim().length < 12"));
check("Disruptive remote actions require explicit confirmation", has("src/features/support/remote-support-live-panel.tsx", "disruptiveActions", "disruptiveConfirmed"));
check("Remote input is capability and banner gated", has("src/features/support/remote-support-live-panel.tsx", "mouse_keyboard_control", "visibleSessionBanner", "canInput"));
check("Remote live frame refresh stops when tab is hidden", has("src/features/support/remote-support-live-panel.tsx", "document.hidden"));

const passed = checks.filter((item) => item.ok).length;
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.name}`);
console.log(`\nAuth + Support hardening: ${passed}/${checks.length} PASS`);
if (passed !== checks.length) process.exit(1);
