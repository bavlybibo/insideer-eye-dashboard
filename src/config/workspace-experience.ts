export type WorkspaceExperienceKey =
  | "situation"
  | "incidents"
  | "soc"
  | "devices"
  | "network"
  | "vulnerabilities"
  | "users"
  | "teams"
  | "profile"
  | "policies"
  | "risk"
  | "cases"
  | "audit"
  | "telemetry"
  | "access"
  | "settings"
  | "agents"
  | "applications"
  | "assets"
  | "analytics"
  | "search"
  | "notifications"
  | "onboarding"
  | "decisions"
  | "organization"
  | "admin"
  | "platform";

export type WorkspaceExperienceProfile = {
  key: WorkspaceExperienceKey;
  label: string;
  rhythm: "cockpit" | "story" | "map" | "laboratory" | "pipeline" | "ledger" | "constellation" | "studio";
  atmosphere: "calm" | "focused" | "active" | "governed" | "investigative";
  density: "balanced" | "dense" | "spacious";
};

const PROFILES: Record<WorkspaceExperienceKey, WorkspaceExperienceProfile> = {
  situation: { key: "situation", label: "Situation intelligence cockpit", rhythm: "cockpit", atmosphere: "calm", density: "balanced" },
  incidents: { key: "incidents", label: "Incident investigation war room", rhythm: "story", atmosphere: "investigative", density: "dense" },
  soc: { key: "soc", label: "SOC analyst workbench", rhythm: "cockpit", atmosphere: "investigative", density: "dense" },
  devices: { key: "devices", label: "Fleet posture operations", rhythm: "map", atmosphere: "focused", density: "dense" },
  network: { key: "network", label: "Living connectivity map", rhythm: "map", atmosphere: "active", density: "dense" },
  vulnerabilities: { key: "vulnerabilities", label: "Exposure and attackability workspace", rhythm: "map", atmosphere: "investigative", density: "dense" },
  users: { key: "users", label: "Identity trust workspace", rhythm: "constellation", atmosphere: "focused", density: "balanced" },
  teams: { key: "teams", label: "Organizational topology", rhythm: "map", atmosphere: "calm", density: "balanced" },
  profile: { key: "profile", label: "Personal security identity", rhythm: "constellation", atmosphere: "calm", density: "spacious" },
  policies: { key: "policies", label: "Policy design laboratory", rhythm: "laboratory", atmosphere: "governed", density: "balanced" },
  risk: { key: "risk", label: "Business risk terrain", rhythm: "map", atmosphere: "focused", density: "dense" },
  cases: { key: "cases", label: "Collaborative hypothesis board", rhythm: "story", atmosphere: "investigative", density: "balanced" },
  audit: { key: "audit", label: "Integrity and accountability ledger", rhythm: "ledger", atmosphere: "governed", density: "dense" },
  telemetry: { key: "telemetry", label: "Telemetry coverage observatory", rhythm: "map", atmosphere: "active", density: "dense" },
  access: { key: "access", label: "Permission and responsibility weave", rhythm: "constellation", atmosphere: "governed", density: "dense" },
  settings: { key: "settings", label: "Platform control topology", rhythm: "laboratory", atmosphere: "calm", density: "balanced" },
  agents: { key: "agents", label: "Agent fleet signal field", rhythm: "map", atmosphere: "active", density: "dense" },
  applications: { key: "applications", label: "Application dependency studio", rhythm: "map", atmosphere: "focused", density: "balanced" },
  assets: { key: "assets", label: "Critical asset atlas", rhythm: "map", atmosphere: "focused", density: "dense" },
  analytics: { key: "analytics", label: "Operational narrative studio", rhythm: "studio", atmosphere: "calm", density: "balanced" },
  search: { key: "search", label: "Entity discovery field", rhythm: "constellation", atmosphere: "calm", density: "balanced" },
  notifications: { key: "notifications", label: "Attention routing stream", rhythm: "story", atmosphere: "active", density: "balanced" },
  onboarding: { key: "onboarding", label: "Readiness journey", rhythm: "pipeline", atmosphere: "calm", density: "spacious" },
  decisions: { key: "decisions", label: "Governed decision runway", rhythm: "ledger", atmosphere: "governed", density: "dense" },
  organization: { key: "organization", label: "Tenant authority topology", rhythm: "constellation", atmosphere: "governed", density: "balanced" },
  admin: { key: "admin", label: "Platform administration", rhythm: "laboratory", atmosphere: "calm", density: "balanced" },
  platform: { key: "platform", label: "Platform operations", rhythm: "cockpit", atmosphere: "calm", density: "balanced" },
};

const RULES: ReadonlyArray<{ prefixes: readonly string[]; key: WorkspaceExperienceKey }> = [
  { prefixes: ["/admin"], key: "admin" },
  { prefixes: ["/decisions"], key: "decisions" },
  { prefixes: ["/organization"], key: "organization" },
  { prefixes: ["/incidents"], key: "incidents" },
  { prefixes: ["/alerts", "/soc"], key: "soc" },
  { prefixes: ["/devices", "/my-device"], key: "devices" },
  { prefixes: ["/network"], key: "network" },
  { prefixes: ["/vulnerabilities"], key: "vulnerabilities" },
  { prefixes: ["/users"], key: "users" },
  { prefixes: ["/teams", "/team"], key: "teams" },
  { prefixes: ["/profile"], key: "profile" },
  { prefixes: ["/policies", "/compliance"], key: "policies" },
  { prefixes: ["/risk"], key: "risk" },
  { prefixes: ["/cases"], key: "cases" },
  { prefixes: ["/audit"], key: "audit" },
  { prefixes: ["/telemetry", "/integrations"], key: "telemetry" },
  { prefixes: ["/access"], key: "access" },
  { prefixes: ["/settings", "/design-quality"], key: "settings" },
  { prefixes: ["/agents", "/updates"], key: "agents" },
  { prefixes: ["/applications"], key: "applications" },
  { prefixes: ["/assets"], key: "assets" },
  { prefixes: ["/analytics"], key: "analytics" },
  { prefixes: ["/search", "/all-tools"], key: "search" },
  { prefixes: ["/notifications"], key: "notifications" },
  { prefixes: ["/onboarding"], key: "onboarding" },
];

export function resolveWorkspaceExperience(pathname: string): WorkspaceExperienceProfile {
  if (pathname === "/") return PROFILES.situation;
  const match = RULES.find(({ prefixes }) => prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)));
  return PROFILES[match?.key ?? "platform"];
}

export const WORKSPACE_EXPERIENCE_PROFILES = PROFILES;
