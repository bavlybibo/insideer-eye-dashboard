const value = process.env.TEST_DATABASE_RUNTIME_URL?.trim();
if (!value) {
  console.error("TEST_DATABASE_RUNTIME_URL is required for PostgreSQL integration tests.");
  process.exit(1);
}
let parsed;
try { parsed = new URL(value); } catch {
  console.error("TEST_DATABASE_RUNTIME_URL must be a valid PostgreSQL URL.");
  process.exit(1);
}
const database = decodeURIComponent(parsed.pathname.replace(/^\//u, ""));
if (!database || !database.toLowerCase().includes("test")) {
  console.error(`Refusing integration tests against database '${database || "<missing>"}'. The database name must contain 'test'.`);
  process.exit(1);
}
console.log(`Integration test database accepted: ${database}`);
