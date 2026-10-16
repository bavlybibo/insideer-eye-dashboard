"use client";

import { Check, Laptop, Moon, Rows3, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useShellStore } from "@/store/shell.store";

const themeOptions = [
  { value: "dark", label: "Dark", icon: Moon },
  { value: "light", label: "Light", icon: Sun },
  { value: "system", label: "System", icon: Laptop },
] as const;

const densityOptions = [
  { value: "comfortable", label: "Comfortable", detail: "More breathing room for review and presentations." },
  { value: "compact", label: "Compact", detail: "Default analyst density for sustained SOC work." },
  { value: "dense", label: "Dense", detail: "Maximum evidence density for high-volume triage." },
] as const;

export function FocusedSettingsPanel() {
  const { theme, setTheme } = useTheme();
  const density = useShellStore((state) => state.interfaceDensity);
  const setDensity = useShellStore((state) => state.setInterfaceDensity);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>Stored locally in this browser. No backend provider is required.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          {themeOptions.map(({ value, label, icon: Icon }) => {
            const active = mounted && theme === value;
            return (
              <button
                className={cn(
                  "relative flex min-h-24 flex-col items-start justify-between rounded-xl border border-border/70 bg-background/45 p-4 text-left transition hover:border-primary/40 hover:bg-accent/40",
                  active && "border-primary/60 bg-primary/10",
                )}
                key={value}
                onClick={() => setTheme(value)}
                type="button"
              >
                <Icon className="size-5 text-primary" />
                <span className="text-sm font-semibold">{label}</span>
                {active ? <Check className="absolute right-3 top-3 size-4 text-primary" /> : null}
              </button>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Workspace density</CardTitle>
          <CardDescription>Choose evidence density without changing what the platform collects or stores.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          {densityOptions.map((option) => (
            <button
              aria-pressed={density === option.value}
              className={cn(
                "flex items-center gap-3 rounded-xl border border-border/70 bg-background/45 p-3.5 text-left transition hover:border-primary/35 hover:bg-accent/35",
                density === option.value && "border-primary/55 bg-primary/[0.07]",
              )}
              key={option.value}
              onClick={() => setDensity(option.value)}
              type="button"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Rows3 className="size-4" /></span>
              <span className="min-w-0 flex-1">
                <strong className="block text-sm">{option.label}</strong>
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{option.detail}</span>
              </span>
              {density === option.value ? <Check className="size-4 text-primary" /> : null}
            </button>
          ))}
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Runtime boundaries</CardTitle>
          <CardDescription>Interface preferences change the product shell and analyst ergonomics only; security capabilities remain governed by existing provider contracts.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Agent control", "Authenticated allowlisted commands"],
            ["Identity control", "Read-only until an authoritative identity provider is connected"],
            ["Policy rollout", "Versioned PostgreSQL + Agent acknowledgement"],
            ["SOC UX", "Navigation, context and workbench consolidation only"],
          ].map(([label, detail]) => (
            <div className="rounded-xl border border-border/70 bg-background/40 p-4" key={label}>
              <strong className="text-sm">{label}</strong>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
