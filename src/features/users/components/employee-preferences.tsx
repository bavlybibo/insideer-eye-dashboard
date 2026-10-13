"use client";

import { Check, Laptop, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

const themes = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "Use device setting", icon: Laptop },
] as const;

export function EmployeePreferences() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [supportUpdates, setSupportUpdates] = useState(true);
  const [securityUpdates, setSecurityUpdates] = useState(true);

  useEffect(() => setMounted(true), []);

  return (
    <div className="grid gap-5">
      <section className="border-y border-border py-4">
        <h2 className="text-base font-semibold">Appearance</h2>
        <p className="mt-1 text-sm text-muted-foreground">This preference stays in this browser.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {themes.map(({ value, label, icon: Icon }) => {
            const active = mounted && theme === value;
            return (
              <button
                aria-pressed={active}
                className={cn(
                  "flex min-h-14 items-center gap-3 border border-border px-4 text-left text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active && "border-primary bg-primary/8",
                )}
                key={value}
                onClick={() => setTheme(value)}
                type="button"
              >
                <Icon className="size-4 text-primary" />
                <span className="flex-1">{label}</span>
                {active ? <Check className="size-4 text-primary" /> : null}
              </button>
            );
          })}
        </div>
      </section>

      <section className="border-b border-border pb-4">
        <h2 className="text-base font-semibold">Updates shown here</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          These controls change this portal view only. They do not alter security monitoring or incident retention.
        </p>
        <div className="mt-4 divide-y divide-border border-y border-border">
          <label className="flex items-center justify-between gap-4 py-3 text-sm">
            <span><strong className="block">Support updates</strong><small className="text-muted-foreground">Case replies and consent requests</small></span>
            <input checked={supportUpdates} onChange={(event) => setSupportUpdates(event.target.checked)} type="checkbox" />
          </label>
          <label className="flex items-center justify-between gap-4 py-3 text-sm">
            <span><strong className="block">Security updates</strong><small className="text-muted-foreground">Device attention and protection status</small></span>
            <input checked={securityUpdates} onChange={(event) => setSecurityUpdates(event.target.checked)} type="checkbox" />
          </label>
        </div>
      </section>
    </div>
  );
}
