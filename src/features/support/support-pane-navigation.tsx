"use client";

import { ListFilter, MessageSquareMore, PanelRight } from "lucide-react";

export type SupportPane = "queue" | "case" | "context";

export function SupportPaneNavigation({
  current,
  hasTicket,
  onChange,
}: {
  current: SupportPane;
  hasTicket: boolean;
  onChange: (pane: SupportPane) => void;
}) {
  const panes = [
    { id: "queue" as const, label: "Queue", icon: ListFilter, disabled: false },
    { id: "case" as const, label: "Case", icon: MessageSquareMore, disabled: !hasTicket },
    { id: "context" as const, label: "Context", icon: PanelRight, disabled: !hasTicket },
  ];
  return (
    <nav aria-label="Support workspace panes" className="support-pane-navigation">
      {panes.map((item) => (
        <button
          aria-pressed={current === item.id}
          disabled={item.disabled}
          key={item.id}
          onClick={() => onChange(item.id)}
          type="button"
        >
          <item.icon />
          {item.label}
        </button>
      ))}
    </nav>
  );
}
