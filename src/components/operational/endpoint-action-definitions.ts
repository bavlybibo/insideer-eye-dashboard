import {
  CircleOff,
  LockKeyhole,
  Network,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Usb,
  Wifi,
  type LucideIcon,
} from "lucide-react";

import type { AgentCommandType } from "@/types/agent-control-plane";

export type EndpointActionDefinition = {
  type: AgentCommandType;
  label: string;
  detail: string;
  icon: LucideIcon;
  impact?: "normal" | "high";
};

export const endpointActionSections: Array<{ label: string; actions: EndpointActionDefinition[] }> = [
  {
    label: "Investigate",
    actions: [
      {
        type: "run_connection_test",
        label: "Connection test",
        detail: "Verify authenticated control-plane reachability",
        icon: Wifi,
      },
      {
        type: "collect_snapshot",
        label: "Collect snapshot",
        detail: "Capture current privacy-safe endpoint state",
        icon: ShieldCheck,
      },
      {
        type: "collect_forensic_package",
        label: "Forensic package",
        detail: "Collect bounded metadata-only forensic evidence",
        icon: ShieldAlert,
      },
    ],
  },
  {
    label: "Contain",
    actions: [
      {
        type: "lock_workstation",
        label: "Lock workstation",
        detail: "Lock the interactive Windows session",
        icon: LockKeyhole,
        impact: "high",
      },
      {
        type: "restrict_usb_storage",
        label: "Restrict USB storage",
        detail: "Apply bounded USBSTOR containment",
        icon: Usb,
        impact: "high",
      },
      {
        type: "restore_usb_storage",
        label: "Restore USB storage",
        detail: "Restore captured USBSTOR policy",
        icon: Usb,
        impact: "high",
      },
      {
        type: "set_removable_read_only",
        label: "Removable read-only",
        detail: "Prevent writes to removable storage",
        icon: Usb,
        impact: "high",
      },
      {
        type: "restore_removable_write_access",
        label: "Restore removable writes",
        detail: "Restore captured removable write policy",
        icon: Usb,
        impact: "high",
      },
      {
        type: "isolate_network",
        label: "Isolate network",
        detail: "Block outbound traffic with a 5-minute fail-safe",
        icon: CircleOff,
        impact: "high",
      },
      {
        type: "release_network",
        label: "Release network",
        detail: "Restore captured outbound firewall defaults",
        icon: Network,
        impact: "high",
      },
    ],
  },
  {
    label: "Maintain",
    actions: [
      {
        type: "refresh_policy",
        label: "Refresh policy",
        detail: "Fetch and hot-apply the latest policy",
        icon: RefreshCw,
      },
      {
        type: "flush_event_queue",
        label: "Flush event queue",
        detail: "Push integrity-chained queued telemetry",
        icon: Send,
      },
      {
        type: "restart_agent",
        label: "Restart Agent",
        detail: "Controlled Agent runtime restart",
        icon: RotateCcw,
        impact: "high",
      },
    ],
  },
];
