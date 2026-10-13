"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

export type TabItem<T extends string> = {
  value?: T;
  id?: T;
  label: string;
  count?: number;
  disabled?: boolean;
};

export function Tabs<T extends string>({
  items,
  value,
  onValueChange,
  ariaLabel,
  className,
  orientation = "horizontal",
  id,
}: {
  items: readonly TabItem<T>[];
  value: T;
  onValueChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  orientation?: "horizontal" | "vertical";
  id?: string;
}) {
  const generatedId = React.useId();
  const tabListId = id ?? `tabs-${generatedId.replaceAll(":", "")}`;
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);

  const enabledIndexes = React.useMemo(
    () => items.map((item, index) => ({ item, index })).filter(({ item }) => !item.disabled).map(({ index }) => index),
    [items],
  );

  function focusIndex(index: number) {
    refs.current[index]?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const previousKey = orientation === "horizontal" ? "ArrowLeft" : "ArrowUp";
    const nextKey = orientation === "horizontal" ? "ArrowRight" : "ArrowDown";
    if (![previousKey, nextKey, "Home", "End"].includes(event.key)) return;

    event.preventDefault();
    if (!enabledIndexes.length) return;
    if (event.key === "Home") return focusIndex(enabledIndexes[0]);
    if (event.key === "End") return focusIndex(enabledIndexes.at(-1) ?? enabledIndexes[0]);

    const currentPosition = enabledIndexes.indexOf(index);
    const delta = event.key === nextKey ? 1 : -1;
    const nextPosition = (currentPosition + delta + enabledIndexes.length) % enabledIndexes.length;
    const nextIndex = enabledIndexes[nextPosition];
    const nextValue = (items[nextIndex].value ?? items[nextIndex].id) as T;
    focusIndex(nextIndex);
    onValueChange(nextValue);
  }

  return (
    <div
      aria-label={ariaLabel}
      aria-orientation={orientation}
      className={cn(
        "lens-tabs flex items-center gap-1 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        orientation === "vertical" && "flex-col items-stretch overflow-x-visible",
        className,
      )}
      id={tabListId}
      role="tablist"
    >
      {items.map((item, index) => {
        const itemValue = (item.value ?? item.id) as T;
        const selected = itemValue === value;
        return (
          <button
            aria-selected={selected}
            className={cn(
              "relative min-h-10 shrink-0 rounded-[11px_11px_11px_4px] px-3 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-ring/70",
              selected
                ? "lens-tab-active bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:bg-accent/55 hover:text-foreground",
              item.disabled && "cursor-not-allowed opacity-45",
            )}
            disabled={item.disabled}
            id={`${tabListId}-${itemValue}`}
            key={itemValue}
            onClick={() => onValueChange(itemValue)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            ref={(element) => {
              refs.current[index] = element;
            }}
            role="tab"
            tabIndex={selected ? 0 : -1}
            type="button"
          >
            {item.label}
            {item.count !== undefined ? (
              <span aria-label={`${item.count} items`} className="ml-2 text-xs text-muted-foreground">
                {item.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
