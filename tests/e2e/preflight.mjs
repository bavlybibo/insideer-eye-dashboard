const raw = process.env.E2E_BASE_URL?.trim() || "http://127.0.0.1:3000";
const url = new URL(raw);
const local = ["127.0.0.1", "localhost", "::1"].includes(url.hostname);
if (!local && process.env.E2E_ALLOW_NONLOCAL !== "true") {
  console.error(`Refusing E2E against non-local host ${url.hostname}. Set E2E_ALLOW_NONLOCAL=true only for an isolated test environment.`);
  process.exit(1);
}
console.log(`E2E target accepted: ${url.origin}`);
