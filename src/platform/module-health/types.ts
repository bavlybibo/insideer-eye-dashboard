import type { ModuleOperationalState } from "@/platform/modules/types";

export type RuntimeModuleHealth = {
  moduleId: string;
  state: ModuleOperationalState;
  label: string;
  detail: string;
  lastConfirmedAt?: string;
  source: "shell-provider" | "manifest-default";
};
