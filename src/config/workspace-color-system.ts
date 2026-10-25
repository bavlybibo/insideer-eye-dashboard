export type WorkspaceColorDomain =
  | "situation"
  | "threat"
  | "network"
  | "endpoint"
  | "identity"
  | "governance"
  | "intelligence"
  | "platform";

export type WorkspaceChromaticProfile = {
  domain: WorkspaceColorDomain;
  label: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  tertiary: string;
  glow: string;
  canvas: string;
};

const PROFILES: Record<WorkspaceColorDomain, WorkspaceChromaticProfile> = {
  situation: {
    domain: "situation",
    label: "Situation intelligence",
    primary: "#4f8cff",
    primaryForeground: "#ffffff",
    secondary: "#2bd9d0",
    tertiary: "#20c997",
    glow: "rgba(79, 140, 255, 0.28)",
    canvas: "rgba(43, 217, 208, 0.08)",
  },
  threat: {
    domain: "threat",
    label: "Threat and exposure",
    primary: "#f6a723",
    primaryForeground: "#15100a",
    secondary: "#ff5363",
    tertiary: "#8b6cff",
    glow: "rgba(246, 167, 35, 0.26)",
    canvas: "rgba(255, 83, 99, 0.065)",
  },
  network: {
    domain: "network",
    label: "Network visibility",
    primary: "#22c7d6",
    primaryForeground: "#071417",
    secondary: "#4f8cff",
    tertiary: "#20c997",
    glow: "rgba(34, 199, 214, 0.27)",
    canvas: "rgba(79, 140, 255, 0.07)",
  },
  endpoint: {
    domain: "endpoint",
    label: "Endpoint operations",
    primary: "#20c997",
    primaryForeground: "#061712",
    secondary: "#4f8cff",
    tertiary: "#2bd9d0",
    glow: "rgba(32, 201, 151, 0.25)",
    canvas: "rgba(32, 201, 151, 0.07)",
  },
  identity: {
    domain: "identity",
    label: "Identity and organization",
    primary: "#8b6cff",
    primaryForeground: "#ffffff",
    secondary: "#2bd9d0",
    tertiary: "#4f8cff",
    glow: "rgba(139, 108, 255, 0.28)",
    canvas: "rgba(139, 108, 255, 0.075)",
  },
  governance: {
    domain: "governance",
    label: "Governance and assurance",
    primary: "#f6a723",
    primaryForeground: "#171008",
    secondary: "#8b6cff",
    tertiary: "#4f8cff",
    glow: "rgba(246, 167, 35, 0.25)",
    canvas: "rgba(139, 108, 255, 0.06)",
  },
  intelligence: {
    domain: "intelligence",
    label: "Intelligence and analytics",
    primary: "#8b6cff",
    primaryForeground: "#ffffff",
    secondary: "#4f8cff",
    tertiary: "#2bd9d0",
    glow: "rgba(139, 108, 255, 0.3)",
    canvas: "rgba(79, 140, 255, 0.065)",
  },
  platform: {
    domain: "platform",
    label: "Platform operations",
    primary: "#4f8cff",
    primaryForeground: "#ffffff",
    secondary: "#2bd9d0",
    tertiary: "#8b6cff",
    glow: "rgba(79, 140, 255, 0.25)",
    canvas: "rgba(79, 140, 255, 0.055)",
  },
};

const ROUTE_RULES: ReadonlyArray<{ prefixes: readonly string[]; domain: WorkspaceColorDomain }> = [
  { prefixes: ["/profile", "/users", "/teams", "/access"], domain: "identity" },
  { prefixes: ["/network"], domain: "network" },
  { prefixes: ["/devices", "/agents", "/applications", "/assets", "/my-device", "/endpoint-control", "/updates"], domain: "endpoint" },
  { prefixes: ["/incidents", "/alerts", "/soc", "/cases", "/risk", "/vulnerabilities"], domain: "threat" },
  { prefixes: ["/analytics", "/search"], domain: "intelligence" },
  { prefixes: ["/policies", "/compliance", "/audit"], domain: "governance" },
  { prefixes: ["/admin", "/organization", "/telemetry", "/integrations", "/settings", "/platform-health", "/design-quality", "/all-tools", "/onboarding", "/notifications"], domain: "platform" },
];

export function resolveWorkspaceChromaticProfile(pathname: string): WorkspaceChromaticProfile {
  if (pathname === "/") return PROFILES.situation;
  const match = ROUTE_RULES.find(({ prefixes }) => prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)));
  return PROFILES[match?.domain ?? "platform"];
}

export const WORKSPACE_CHROMATIC_PROFILES = PROFILES;
