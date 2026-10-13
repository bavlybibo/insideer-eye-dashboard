import type { UserRole } from "@/types/user";

export type WorkspacePersona =
  | "adaptive"
  | "soc"
  | "it"
  | "security"
  | "grc"
  | "executive"
  | "helpdesk"
  | "employee";

export type ResolvedWorkspacePersona = Exclude<WorkspacePersona, "adaptive">;
export type ExperienceMode = "simple" | "expert";
export type WorkspaceDisplayMode = "immersive" | "compact";

export type ExperiencePreference = {
  persona: WorkspacePersona;
  mode: ExperienceMode;
  displayMode: WorkspaceDisplayMode;
  updatedAt: string;
};

export function defaultPersonaForRole(role: UserRole): WorkspacePersona {
  switch (role) {
    case "soc_analyst":
      return "soc";
    case "it_admin":
      return "it";
    case "it_operator":
      return "helpdesk";
    case "employee":
      return "employee";
    case "super_admin":
      return "security";
  }
}

export function defaultExperienceMode(role: UserRole): ExperienceMode {
  return role === "soc_analyst" || role === "super_admin" ? "expert" : "simple";
}

export function defaultWorkspaceDisplayMode(role: UserRole): WorkspaceDisplayMode {
  return role === "soc_analyst" || role === "it_admin" || role === "it_operator" ? "compact" : "immersive";
}

export function resolveWorkspacePersona(
  persona: WorkspacePersona,
  role: UserRole,
): ResolvedWorkspacePersona {
  const candidate = persona === "adaptive" ? defaultPersonaForRole(role) : persona;
  if (candidate === "adaptive") return "employee";
  return candidate;
}
