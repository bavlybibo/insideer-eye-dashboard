"use client";

import { CircleGauge, FileCheck2, FileClock, HardDrive, Network, ShieldAlert, UserRound, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { useControlPlaneContext } from "@/components/providers/control-plane-context-provider";
import { CommandMenuDialog } from "@/components/shared/command-menu-dialog";
import { operationalCommands, shortcutRoutes, type CommandEntry } from "@/components/shared/command-menu-model";
import { getCommandItemsForRole } from "@/config/navigation";
import { useExperiencePreferencesStore } from "@/store/experience-preferences.store";
import { useShellStore } from "@/store/shell.store";
import type { Permission } from "@/types/auth";
import type { ShellData } from "@/types/shell";
import type { SessionUser } from "@/types/user";
import { defaultPersonaForRole, resolveWorkspacePersona } from "@/types/experience";

export function CommandMenu({
  effectivePermissions,
  user,
  shell,
}: {
  effectivePermissions: readonly Permission[];
  user: SessionUser;
  shell: ShellData;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const open = useShellStore((state) => state.commandMenuOpen);
  const setOpen = useShellStore((state) => state.setCommandMenuOpen);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const chordRef = useRef(false);
  const chordTimerRef = useRef<number | null>(null);
  const { tenant, organization, environment } = useControlPlaneContext();
  const preference = useExperiencePreferencesStore((state) => state.preferences[user.id]);
  const setExperienceMode = useExperiencePreferencesStore((state) => state.setMode);
  const persona = resolveWorkspacePersona(preference?.persona ?? defaultPersonaForRole(user.role), user.role);
  const moduleStates = useMemo(
    () => Object.fromEntries(shell.moduleHealth.map((item) => [item.moduleId, item.state])),
    [shell.moduleHealth],
  );
  const capabilities = useMemo(() => new Set<string>(effectivePermissions), [effectivePermissions]);
  const navigationCommands = useMemo<CommandEntry[]>(
    () =>
      getCommandItemsForRole(user.role, {
        capabilities,
        featureContext: {
          tenantId: tenant.id,
          organizationId: organization.id,
          environmentId: environment.id,
          role: user.role,
          userId: user.id,
        },
        workspacePersona: persona,
        moduleStates,
        navigationCounts: shell.navigationCounts,
      }).map((item) => ({
        id: `navigation-${item.href}`,
        label: item.label,
        description: `Open ${item.label} in the current ${environment.name} environment.`,
        group: item.group,
        href: item.href,
        icon: item.icon,
        aliases: [item.group],
      })),
    [capabilities, environment.id, environment.name, moduleStates, organization.id, persona, shell.navigationCounts, tenant.id, user.id, user.role],
  );
  const permittedOperationalCommands = useMemo<CommandEntry[]>(
    () =>
      operationalCommands
        .filter((item) => capabilities.has(item.permission))
        .map((item) => ({
          id: item.id,
          label: item.label,
          description: item.description,
          group: item.group,
          href: item.href,
          icon: item.icon,
          aliases: item.aliases,
          shortcut: item.shortcut,
        })),
    [capabilities],
  );
  const experienceCommands = useMemo<CommandEntry[]>(
    () => [
      {
        id: "experience-simple",
        label: "Switch to Simple mode",
        description: "Use guided language and progressive disclosure without changing permissions.",
        group: "Experience",
        icon: UserRound,
        aliases: ["beginner mode", "guided mode", "simple"],
        action: () => setExperienceMode(user.id, "simple"),
      },
      {
        id: "experience-expert",
        label: "Switch to Expert mode",
        description: "Expose raw evidence, provider metadata, advanced filters, and audit identifiers.",
        group: "Experience",
        icon: CircleGauge,
        aliases: ["advanced mode", "analyst mode", "expert"],
        action: () => setExperienceMode(user.id, "expert"),
      },
    ],
    [setExperienceMode, user.id],
  );
  const queryCommands = useMemo<CommandEntry[]>(() => {
    const value = query.trim();
    if (value.length < 2) return [];
    const encoded = encodeURIComponent(value);
    const commands: CommandEntry[] = [];
    if (capabilities.has("devices.view")) {
      commands.push({
        id: "query-devices",
        label: `Search devices for “${value}”`,
        description: "Hostname, user, IP address or tag.",
        group: "Search current data",
        href: `/devices?query=${encoded}`,
        icon: HardDrive,
      });
    }
    if (capabilities.has("users.view")) {
      commands.push({
        id: "query-users",
        label: `Search users for “${value}”`,
        description: "Identity, role, department or email.",
        group: "Search current data",
        href: `/users?query=${encoded}`,
        icon: Users,
      });
    }
    if (capabilities.has("incidents.view")) {
      commands.push({
        id: "query-incidents",
        label: `Search incidents for “${value}”`,
        description: "Incident, affected entity or assignee.",
        group: "Search current data",
        href: `/incidents?query=${encoded}`,
        icon: ShieldAlert,
      });
    }
    if (capabilities.has("policies.view")) {
      commands.push({
        id: "query-policies",
        label: `Search policies for “${value}”`,
        description: "Policy name, owner, scope or control.",
        group: "Search current data",
        href: `/policies?query=${encoded}`,
        icon: FileCheck2,
      });
    }
    if (capabilities.has("network.view")) {
      commands.push({
        id: "query-network",
        label: `Search network evidence for “${value}”`,
        description: "Device, domain, destination or connection evidence.",
        group: "Search current data",
        href: `/network/connections?query=${encoded}`,
        icon: Network,
      });
    }
    if (capabilities.has("audit.view")) {
      commands.push({
        id: "query-audit",
        label: `Search audit evidence for “${value}”`,
        description: "Actor, action, target, approval or audit ID.",
        group: "Search current data",
        href: `/audit?query=${encoded}`,
        icon: FileClock,
      });
    }
    return commands;
  }, [capabilities, query]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (!open) setQuery("");
        setOpen(!open);
        return;
      }
      if (!open && !isTyping && event.key.toLowerCase() === "g") {
        chordRef.current = true;
        if (chordTimerRef.current) window.clearTimeout(chordTimerRef.current);
        chordTimerRef.current = window.setTimeout(() => {
          chordRef.current = false;
        }, 1100);
        return;
      }
      if (!open && !isTyping && chordRef.current) {
        const route = shortcutRoutes[event.key.toLowerCase()];
        chordRef.current = false;
        if (route && capabilities.has(route.permission)) {
          event.preventDefault();
          router.push(route.href);
        }
        return;
      }
      if (event.key === "Escape") {
        setQuery("");
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (chordTimerRef.current) window.clearTimeout(chordTimerRef.current);
    };
  }, [capabilities, open, router, setOpen]);
  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const appContent = document.querySelector<HTMLElement>("[data-app-shell-content]");
    const previousOverflow = document.body.style.overflow;
    appContent?.setAttribute("inert", "");
    appContent?.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => {
      setActiveIndex(0);
      inputRef.current?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      appContent?.removeAttribute("inert");
      appContent?.removeAttribute("aria-hidden");
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open]);
  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const base = [...experienceCommands, ...permittedOperationalCommands, ...navigationCommands];
    if (!normalized) return base.slice(0, 11);
    const matched = base.filter((item) => {
      const searchText = [item.label, item.description, item.group, ...(item.aliases ?? [])]
        .join(" ")
        .toLowerCase();
      return searchText.includes(normalized);
    });
    return [...queryCommands, ...matched].slice(0, 12);
  }, [experienceCommands, navigationCommands, permittedOperationalCommands, query, queryCommands]);
  function runCommand(command: CommandEntry) {
    setQuery("");
    setOpen(false);
    if (command.action) {
      command.action();
      return;
    }
    if (command.href) router.push(command.href);
  }
  if (!open) return null;
  return (
    <CommandMenuDialog
      activeIndex={activeIndex}
      dialogRef={dialogRef}
      inputRef={inputRef}
      onActiveIndexChange={setActiveIndex}
      onClose={() => {
        setQuery("");
        setOpen(false);
      }}
      onQueryChange={setQuery}
      onRunCommand={runCommand}
      query={query}
      results={results}
    />
  );
}
