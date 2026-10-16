"use client";

import { Bookmark, BookmarkPlus, Check, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { useScopedStorageKey } from "@/components/providers/browser-storage-scope-provider";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClientGeneratedId, readScopedJson, safeStorageSet, stableSerialize } from "@/lib/browser-storage";
import { cn } from "@/lib/utils";

export type SavedWorkspaceView<T> = {
  id: string;
  name: string;
  state: T;
  system?: boolean;
};

function statesEqual<T>(left: T, right: T) {
  return stableSerialize(left) === stableSerialize(right);
}

export function SavedViewBar<T>({
  storageKey,
  currentState,
  defaultViews,
  onApply,
  onReset,
  className,
}: {
  storageKey: string;
  currentState: T;
  defaultViews: Array<SavedWorkspaceView<T>>;
  onApply: (state: T) => void;
  onReset: () => void;
  className?: string;
}) {
  const scopedStorageKey = useScopedStorageKey(storageKey);
  const [customViews, setCustomViews] = useState<Array<SavedWorkspaceView<T>>>([]);
  const [loadedStorageKey, setLoadedStorageKey] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const parsed = readScopedJson<unknown>({
        storage: window.localStorage,
        scopedKey: scopedStorageKey,
        legacyKeys: [storageKey],
      });
      if (Array.isArray(parsed)) {
        setCustomViews(
          parsed.filter(
            (view): view is SavedWorkspaceView<T> =>
              Boolean(view) &&
              typeof view === "object" &&
              typeof (view as SavedWorkspaceView<T>).id === "string" &&
              typeof (view as SavedWorkspaceView<T>).name === "string" &&
              "state" in view,
          ),
        );
      } else {
        setCustomViews([]);
      }
      setLoadedStorageKey(scopedStorageKey);
    });
    return () => {
      cancelled = true;
    };
  }, [scopedStorageKey, storageKey]);

  const effectiveCustomViews = loadedStorageKey === scopedStorageKey ? customViews : [];
  const views = useMemo(
    () => [...defaultViews, ...effectiveCustomViews],
    [defaultViews, effectiveCustomViews],
  );
  const activeView = views.find((view) => statesEqual(view.state, currentState));

  function persist(next: Array<SavedWorkspaceView<T>>) {
    setCustomViews(next);
    setLoadedStorageKey(scopedStorageKey);
    safeStorageSet(window.localStorage, scopedStorageKey, JSON.stringify(next));
  }

  function saveCurrent() {
    const trimmed = name.trim();
    if (!trimmed) return;
    persist(
      [
        ...effectiveCustomViews.filter((view) => view.name.toLowerCase() !== trimmed.toLowerCase()),
        {
          id: createClientGeneratedId("custom-view"),
          name: trimmed,
          state: currentState,
        },
      ].slice(-12),
    );
    setName("");
    setCreating(false);
  }

  return (
    <div
      aria-label="Saved workspace views"
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-xl ie-outline bg-secondary/22 p-2",
        className,
      )}
    >
      <span className="inline-flex items-center gap-2 px-1 text-sm font-semibold text-muted-foreground">
        <Bookmark className="size-3.5" /> Views
      </span>
      <select
        aria-label="Choose saved view"
        className="h-8 min-w-44 rounded-lg ie-outline bg-background/70 px-2.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        onChange={(event) => {
          const view = views.find((item) => item.id === event.target.value);
          if (view) onApply(view.state);
        }}
        value={activeView?.id ?? "custom-current"}
      >
        {!activeView ? <option value="custom-current">Current custom view</option> : null}
        <optgroup label="Recommended">
          {defaultViews.map((view) => (
            <option key={view.id} value={view.id}>
              {view.name}
            </option>
          ))}
        </optgroup>
        {effectiveCustomViews.length ? (
          <optgroup label="My views">
            {effectiveCustomViews.map((view) => (
              <option key={view.id} value={view.id}>
                {view.name}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>

      {creating ? (
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:max-w-xs">
          <Input
            aria-label="Saved view name"
            autoFocus
            className="h-8"
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            onKeyDown={(event) => {
              if (event.key === "Enter") saveCurrent();
              if (event.key === "Escape") {
                setCreating(false);
                setName("");
              }
            }}
            placeholder="Name this view"
            value={name}
          />
          <Button aria-label="Save view" onClick={saveCurrent} size="icon-sm" variant="secondary">
            <Check />
          </Button>
          <Button
            aria-label="Cancel saving view"
            onClick={() => {
              setCreating(false);
              setName("");
            }}
            size="icon-sm"
            variant="ghost"
          >
            <X />
          </Button>
        </div>
      ) : (
        <Button onClick={() => setCreating(true)} size="sm" variant="ghost">
          <BookmarkPlus /> Save current
        </Button>
      )}

      <Button onClick={onReset} size="sm" variant="ghost">
        <RotateCcw /> Reset
      </Button>

      {activeView && !activeView.system ? (
        <Button
          aria-label={`Delete ${activeView.name}`}
          className="ml-auto"
          onClick={() => {
            persist(effectiveCustomViews.filter((view) => view.id !== activeView.id));
            onReset();
          }}
          size="icon-sm"
          variant="ghost"
        >
          <Trash2 />
        </Button>
      ) : null}
    </div>
  );
}
