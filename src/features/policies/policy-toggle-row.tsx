import { StatusLabel } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function PolicyToggleRow({
  label,
  detail,
  enabled,
  disabled,
  onClick,
  tone = "primary",
}: {
  label: string;
  detail: string;
  enabled: boolean;
  disabled: boolean;
  onClick: () => void;
  tone?: "primary" | "danger";
}) {
  return (
    <button
      className={cn(
        "flex min-h-[3.6rem] items-center justify-between gap-3 rounded-xl border bg-background/35 px-3 py-2.5 text-left transition disabled:cursor-default disabled:opacity-70",
        enabled
          ? tone === "danger"
            ? "border-danger/25 bg-danger/[0.035]"
            : "border-primary/25 bg-primary/[0.035]"
          : "border-border/65",
      )}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <span className="min-w-0">
        <strong className="block text-xs">{label}</strong>
        <small className="mt-0.5 block text-xs leading-4 text-muted-foreground">{detail}</small>
      </span>
      <StatusLabel tone={enabled ? (tone === "danger" ? "warning" : "success") : "neutral"}>
        {enabled ? "Enabled" : "Disabled"}
      </StatusLabel>
    </button>
  );
}
