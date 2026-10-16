import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { WorkspacePersona } from "@/types/experience";

export type { WorkspacePersona } from "@/types/experience";

type ShellState = {
  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
  commandMenuOpen: boolean;
  favoriteNavigation: string[];
  collapsedNavigationGroups: string[];
  interfaceDensity: "comfortable" | "compact" | "dense";
  workspacePersona: WorkspacePersona;
  hasHydrated: boolean;
  toggleSidebar: () => void;
  setMobileSidebarOpen: (open: boolean) => void;
  setCommandMenuOpen: (open: boolean) => void;
  setHasHydrated: (hydrated: boolean) => void;
  toggleFavoriteNavigation: (href: string) => void;
  toggleNavigationGroup: (label: string) => void;
  toggleInterfaceDensity: () => void;
  setInterfaceDensity: (density: "comfortable" | "compact" | "dense") => void;
  setWorkspacePersona: (persona: WorkspacePersona) => void;
};

export const useShellStore = create<ShellState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      mobileSidebarOpen: false,
      commandMenuOpen: false,
      favoriteNavigation: ["/", "/incidents", "/network"],
      collapsedNavigationGroups: [],
      interfaceDensity: "comfortable",
      workspacePersona: "adaptive",
      hasHydrated: false,
      toggleSidebar: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setMobileSidebarOpen: (mobileSidebarOpen) => set({ mobileSidebarOpen }),
      setCommandMenuOpen: (commandMenuOpen) => set({ commandMenuOpen }),
      setHasHydrated: (hasHydrated) => set({ hasHydrated }),
      toggleFavoriteNavigation: (href) =>
        set((state) => ({
          favoriteNavigation: state.favoriteNavigation.includes(href)
            ? state.favoriteNavigation.filter((item) => item !== href)
            : [...state.favoriteNavigation, href].slice(-6),
        })),
      toggleNavigationGroup: (label) =>
        set((state) => ({
          collapsedNavigationGroups: state.collapsedNavigationGroups.includes(label)
            ? state.collapsedNavigationGroups.filter((item) => item !== label)
            : [...state.collapsedNavigationGroups, label],
        })),
      toggleInterfaceDensity: () =>
        set((state) => ({ interfaceDensity: state.interfaceDensity === "comfortable" ? "compact" : state.interfaceDensity === "compact" ? "dense" : "comfortable" })),
      setInterfaceDensity: (interfaceDensity) => set({ interfaceDensity }),
      setWorkspacePersona: (workspacePersona) => set({ workspacePersona }),
    }),
    {
      name: "insideer-eye-shell",
      skipHydration: true,
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
        favoriteNavigation: state.favoriteNavigation,
        collapsedNavigationGroups: state.collapsedNavigationGroups,
        interfaceDensity: state.interfaceDensity,
        workspacePersona: state.workspacePersona,
      }),
    },
  ),
);
