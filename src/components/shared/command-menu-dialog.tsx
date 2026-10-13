"use client";

import { ArrowRight, Search, X } from "lucide-react";
import type { KeyboardEvent, RefObject } from "react";
import { createPortal } from "react-dom";

import type { CommandEntry } from "@/components/shared/command-menu-model";
import { DataState } from "@/components/ui/data-state";
import { cn } from "@/lib/utils";

type CommandMenuDialogProps = {
  activeIndex: number;
  dialogRef: RefObject<HTMLDivElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  onActiveIndexChange: (index: number) => void;
  onClose: () => void;
  onQueryChange: (query: string) => void;
  onRunCommand: (command: CommandEntry) => void;
  query: string;
  results: CommandEntry[];
};

export function CommandMenuDialog({
  activeIndex,
  dialogRef,
  inputRef,
  onActiveIndexChange,
  onClose,
  onQueryChange,
  onRunCommand,
  query,
  results,
}: CommandMenuDialogProps) {
  const groupedResults = results.reduce<Array<{ group: string; entries: Array<{ item: CommandEntry; index: number }> }>>(
    (groups, item, index) => {
      const existing = groups.find((candidate) => candidate.group === item.group);
      if (existing) existing.entries.push({ item, index });
      else groups.push({ group: item.group, entries: [{ item, index }] });
      return groups;
    },
    [],
  );

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="command-veil fixed inset-0 z-[100] flex items-start justify-center px-4 pt-[8vh] backdrop-blur-md"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <div
        aria-label="Global command menu"
        aria-modal="true"
        className="command-focus-dialog w-full max-w-3xl overflow-hidden"
        onKeyDown={(event) => trapFocus(event, dialogRef.current)}
        ref={dialogRef}
        role="dialog"
      >
        <div className="flex items-center gap-3 ie-divider-bottom px-4">
          <span className="grid size-8 place-items-center rounded-[12px_12px_12px_4px] border border-primary/20 bg-primary/10 text-primary">
            <Search className="size-4" />
          </span>
          <input
            aria-activedescendant={results[activeIndex] ? `command-${results[activeIndex].id}` : undefined}
            aria-autocomplete="list"
            aria-controls="global-command-results"
            aria-expanded="true"
            className="h-14 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            onChange={(event) => {
              onQueryChange(event.target.value);
              onActiveIndexChange(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                onActiveIndexChange(Math.min(results.length - 1, activeIndex + 1));
              }
              if (event.key === "ArrowUp") {
                event.preventDefault();
                onActiveIndexChange(Math.max(0, activeIndex - 1));
              }
              if (event.key === "Enter" && results[activeIndex]) {
                event.preventDefault();
                onRunCommand(results[activeIndex]);
              }
            }}
            placeholder="Search entities, workspaces, actions or views…"
            ref={inputRef}
            role="combobox"
            value={query}
          />
          <kbd className="hidden rounded-md ie-outline bg-background/70 px-2 py-0.5 font-mono text-[12px] text-muted-foreground sm:block">Esc</kbd>
          <button
            aria-label="Close search"
            className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={onClose}
            type="button"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="max-h-[64vh] overflow-y-auto p-2 scrollbar-thin" id="global-command-results" role="listbox">
          {results.length ? (
            groupedResults.map((group) => (
              <section aria-labelledby={`command-group-${group.group.replaceAll(" ", "-").toLowerCase()}`} className="command-result-group" key={group.group}>
                <h2 className="command-result-group-title" id={`command-group-${group.group.replaceAll(" ", "-").toLowerCase()}`}>
                  {group.group}
                  <span>{group.entries.length}</span>
                </h2>
                <div>
                  {group.entries.map(({ item, index }) => (
                    <button
                      aria-selected={index === activeIndex}
                      className={cn(
                        "command-focus-result group flex w-full items-center gap-3 rounded-[14px_14px_14px_5px] px-3 py-3 text-left transition",
                        index === activeIndex ? "bg-primary/[0.075] text-foreground" : "hover:bg-accent/70",
                      )}
                      id={`command-${item.id}`}
                      key={item.id}
                      onClick={() => onRunCommand(item)}
                      onMouseEnter={() => onActiveIndexChange(index)}
                      role="option"
                      type="button"
                    >
                      <div className="rounded-lg ie-outline bg-secondary p-2 text-muted-foreground group-hover:text-primary">
                        <item.icon className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{item.label}</p>
                        <p className="mt-0.5 truncate text-sm text-muted-foreground">{item.description}</p>
                      </div>
                      {item.shortcut ? (
                        <kbd className="hidden rounded-md ie-outline bg-background/60 px-1.5 py-0.5 font-mono text-[12px] text-muted-foreground sm:block">
                          {item.shortcut}
                        </kbd>
                      ) : null}
                      <ArrowRight className="size-4 text-muted-foreground opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                    </button>
                  ))}
                </div>
              </section>
            ))
          ) : (
            <div className="px-4 py-6"><DataState compact state="observed-zero" title="0 permitted results" description="Try a hostname, user, incident, policy, or operational view." /></div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 ie-divider-top px-4 py-3 text-[12.5px] text-muted-foreground">
          <span>Results respect role, tenant, environment and feature availability.</span>
          <span className="hidden sm:inline">↑↓ navigate · Enter open · Ctrl K search</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function trapFocus(event: KeyboardEvent<HTMLDivElement>, dialog: HTMLDivElement | null) {
  if (event.key !== "Tab" || !dialog) return;
  const focusable = Array.from(
    dialog.querySelectorAll<HTMLElement>(
      'input:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => element.offsetParent !== null);
  const first = focusable[0];
  const last = focusable.at(-1);
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
