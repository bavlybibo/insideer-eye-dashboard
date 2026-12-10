"use client";

import { usePathname } from "next/navigation";
import { useEffect, type CSSProperties, type ReactNode } from "react";

import { ContextNavigation } from "@/components/layout/context-navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { ControlPlaneContextProvider } from "@/components/providers/control-plane-context-provider";
import { CommandMenu } from "@/components/shared/command-menu";
import { resolveWorkspaceChromaticProfile } from "@/config/workspace-color-system";
import { resolveWorkspaceExperience } from "@/config/workspace-experience";
import { buildScopedStorageKey, migrateLegacyStorageValue } from "@/lib/browser-storage";
import { cn } from "@/lib/utils";
import { useExperiencePreferencesStore } from "@/store/experience-preferences.store";
import { useShellStore } from "@/store/shell.store";
import { defaultExperienceMode, defaultPersonaForRole, resolveWorkspacePersona } from "@/types/experience";
import type { Permission } from "@/types/auth";
import type { ShellData } from "@/types/shell";
import type { SessionUser } from "@/types/user";

export function AppShell({
  children,
  effectivePermissions,
  user,
  shell,
}: {
  children: ReactNode;
  effectivePermissions: readonly Permission[];
  user: SessionUser;
  shell: ShellData;
}) {
  const pathname = usePathname();
  const chromaticProfile = resolveWorkspaceChromaticProfile(pathname);
  const experienceProfile = resolveWorkspaceExperience(pathname);
  const collapsed = useShellStore((state) => state.sidebarCollapsed);
  const density = useShellStore((state) => state.interfaceDensity);
  const preference = useExperiencePreferencesStore((state) => state.preferences[user.id]);
  const initializeUser = useExperiencePreferencesStore((state) => state.initializeUser);
  const persona = resolveWorkspacePersona(preference?.persona ?? defaultPersonaForRole(user.role), user.role);
  const experienceMode = preference?.mode ?? defaultExperienceMode(user.role);
  // One density preference drives both Settings and the header. Retain legacy stored display preferences.
  const displayMode = density === "comfortable" ? "immersive" : "compact";

  useEffect(() => {
    let active = true;
    const scope = {
      tenantId: user.tenantId,
      organizationId: user.organizationId,
      environmentId: user.environmentId,
      userId: user.id,
    };
    const shellStorageKey = buildScopedStorageKey("shell", scope);
    const experienceStorageKey = buildScopedStorageKey("experience-preferences", scope);
    const shellPersistence = useShellStore.persist;
    const experiencePersistence = useExperiencePreferencesStore.persist;

    shellPersistence.setOptions({ name: shellStorageKey });
    experiencePersistence.setOptions({ name: experienceStorageKey });
    migrateLegacyStorageValue({
      storage: window.localStorage,
      scopedKey: shellStorageKey,
      legacyKey: "insideer-eye-shell",
    });
    migrateLegacyStorageValue({
      storage: window.localStorage,
      scopedKey: experienceStorageKey,
      legacyKey: "insideer-eye-experience-preferences",
    });

    useShellStore.getState().setHasHydrated(false);
    void Promise.allSettled([
      Promise.resolve(shellPersistence.rehydrate()),
      Promise.resolve(experiencePersistence.rehydrate()),
    ]).then(() => {
      if (!active) return;
      initializeUser(user.id, user.role);
      useShellStore.getState().setHasHydrated(true);
    });

    return () => {
      active = false;
    };
  }, [initializeUser, user.id, user.role, user.tenantId, user.organizationId, user.environmentId]);

  return (
    <ControlPlaneContextProvider
      environments={shell.environments}
      initialEnvironmentId={shell.defaultEnvironmentId}
      organization={shell.context.organization}
      tenant={shell.context.tenant}
      userId={user.id}
    >
      <div
        className={cn("security-reality-shell min-h-dvh bg-background text-foreground", `density-${density}`, `workspace-persona-${persona}`, `experience-mode-${experienceMode}`, `workspace-display-${displayMode}`)}
        data-chromatic-domain={chromaticProfile.domain}
        data-workspace-key={experienceProfile.key}
        data-workspace-rhythm={experienceProfile.rhythm}
        data-workspace-atmosphere={experienceProfile.atmosphere}
        data-workspace-density={experienceProfile.density}
        data-experience-mode={experienceMode}
        data-workspace-display={displayMode}
        data-interface-density={density}
        data-workspace-persona={persona}
        style={{
          "--workspace-accent": chromaticProfile.primary,
          "--workspace-accent-foreground": chromaticProfile.primaryForeground,
          "--workspace-accent-secondary": chromaticProfile.secondary,
          "--workspace-accent-tertiary": chromaticProfile.tertiary,
          "--workspace-accent-glow": chromaticProfile.glow,
          "--workspace-canvas-tint": chromaticProfile.canvas,
        } as CSSProperties}
      >
        <a className="fixed left-4 top-3 z-[300] -translate-y-[200%] rounded-xl bg-primary px-4 py-3 font-bold text-primary-foreground shadow-2xl transition-transform focus:translate-y-0 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2" href="#main-content">Skip to main content</a>
        <div data-app-shell-content>
          <Sidebar effectivePermissions={effectivePermissions} shell={shell} user={user} />
          <div
            className={cn(
              "analyst-shell-body flex min-h-dvh min-w-0 flex-col transition-[padding] duration-300",
              collapsed ? "lg:pl-[4.5rem]" : "lg:pl-[16.5rem]",
            )}
          >
            <Topbar effectivePermissions={effectivePermissions} shell={shell} user={user} />
            <ContextNavigation user={user} />
            <main className="relative min-h-0 flex-1" id="main-content" tabIndex={-1}>{children}</main>
          </div>
          <CommandMenu effectivePermissions={effectivePermissions} shell={shell} user={user} />
        </div>
      </div>
    </ControlPlaneContextProvider>
  );
}
