import {
  CheckCircle2,
  CircleAlert,
  Info,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type OperationNoticeTone = "info" | "success" | "warning" | "danger";

const toneConfig: Record<OperationNoticeTone, { Icon: LucideIcon; className: string }> = {
  info: { Icon: Info, className: "border-info/25 bg-info/[0.045] text-info" },
  success: { Icon: CheckCircle2, className: "border-success/25 bg-success/[0.045] text-success" },
  warning: { Icon: TriangleAlert, className: "border-warning/25 bg-warning/[0.045] text-warning" },
  danger: { Icon: CircleAlert, className: "border-danger/25 bg-danger/[0.045] text-danger" },
};

export function OperationNotice({
  message,
  tone = "info",
  className,
  onDismiss,
}: {
  message: string;
  tone?: OperationNoticeTone;
  className?: string;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  const { Icon, className: toneClassName } = toneConfig[tone];

  return (
    <div
      aria-atomic="true"
      aria-live={tone === "danger" ? "assertive" : "polite"}
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-xl border px-4 py-3 text-sm text-foreground",
        toneClassName,
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 leading-5">{message}</span>
      {onDismiss ? (
        <Button
          aria-label="Dismiss notification"
          className="-mr-1 -mt-1 shrink-0"
          onClick={onDismiss}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <X />
        </Button>
      ) : null}
    </div>
  );
}
