import { create } from "zustand";
import { persist } from "zustand/middleware";

import {
  defaultExperienceMode,
  defaultWorkspaceDisplayMode,
  defaultPersonaForRole,
  type ExperienceMode,
  type ExperiencePreference,
  type WorkspaceDisplayMode,
  type WorkspacePersona,
} from "@/types/experience";
import type { UserRole } from "@/types/user";

type ExperiencePreferencesState = {
  preferences: Record<string, ExperiencePreference>;
  initializeUser: (userId: string, role: UserRole) => void;
  setPersona: (userId: string, persona: WorkspacePersona) => void;
  setMode: (userId: string, mode: ExperienceMode) => void;
  setDisplayMode: (userId: string, displayMode: WorkspaceDisplayMode) => void;
  resetUser: (userId: string, role: UserRole) => void;
};

function defaults(role: UserRole): ExperiencePreference {
  return {
    persona: defaultPersonaForRole(role),
    mode: defaultExperienceMode(role),
    displayMode: defaultWorkspaceDisplayMode(role),
    updatedAt: new Date().toISOString(),
  };
}

export const useExperiencePreferencesStore = create<ExperiencePreferencesState>()(
  persist(
    (set) => ({
      preferences: {},
      initializeUser: (userId, role) =>
        set((state) => {
          if (state.preferences[userId]) return state;
          return {
            preferences: {
              ...state.preferences,
              [userId]: defaults(role),
            },
          };
        }),
      setPersona: (userId, persona) =>
        set((state) => ({
          preferences: {
            ...state.preferences,
            [userId]: {
              ...(state.preferences[userId] ?? {
                persona: "adaptive" as const,
                mode: "simple" as const,
                displayMode: "immersive" as const,
                updatedAt: new Date().toISOString(),
              }),
              persona,
              updatedAt: new Date().toISOString(),
            },
          },
        })),
      setMode: (userId, mode) =>
        set((state) => ({
          preferences: {
            ...state.preferences,
            [userId]: {
              ...(state.preferences[userId] ?? {
                persona: "adaptive" as const,
                mode: "simple" as const,
                displayMode: "immersive" as const,
                updatedAt: new Date().toISOString(),
              }),
              mode,
              updatedAt: new Date().toISOString(),
            },
          },
        })),
      setDisplayMode: (userId, displayMode) =>
        set((state) => ({
          preferences: {
            ...state.preferences,
            [userId]: {
              ...(state.preferences[userId] ?? {
                persona: "adaptive" as const,
                mode: "simple" as const,
                displayMode: "immersive" as const,
                updatedAt: new Date().toISOString(),
              }),
              displayMode,
              updatedAt: new Date().toISOString(),
            },
          },
        })),
      resetUser: (userId, role) =>
        set((state) => ({
          preferences: {
            ...state.preferences,
            [userId]: defaults(role),
          },
        })),
    }),
    {
      name: "insideer-eye-experience-preferences",
      skipHydration: true,
      partialize: (state) => ({ preferences: state.preferences }),
    },
  ),
);
