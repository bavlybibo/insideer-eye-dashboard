import type { SavedWorkspaceView } from "@/components/shared/saved-view-bar";
import type { WorkspaceMode } from "@/components/shared/workspace-mode-switcher";
import type {
  DeviceSortDirection,
  DeviceSortKey,
} from "@/features/devices/components/device-directory-table";
import type { DeviceFilters } from "@/types/device";

export type DeviceTab = "inventory" | "attention" | "isolated" | "patches";

export type DeviceWorkspaceView = DeviceFilters & {
  sortKey: DeviceSortKey;
  sortDirection: DeviceSortDirection;
  pageSize: number;
  mode: WorkspaceMode;
};

const initialFilters: DeviceFilters = {
  query: "",
  os: "all",
  department: "all",
  risk: "all",
  status: "all",
  policy: "all",
  patch: "all",
};

export const defaultDeviceView: DeviceWorkspaceView = {
  ...initialFilters,
  sortKey: "riskScore",
  sortDirection: "desc",
  pageSize: 25,
  mode: "overview",
};

export const recommendedDeviceViews: Array<
  SavedWorkspaceView<DeviceWorkspaceView>
> = [
  {
    id: "all-devices",
    name: "All managed devices",
    state: defaultDeviceView,
    system: true,
  },
  {
    id: "critical-exposure",
    name: "Critical exposure",
    state: { ...defaultDeviceView, risk: "critical" },
    system: true,
  },
  {
    id: "offline-attention",
    name: "Offline devices",
    state: {
      ...defaultDeviceView,
      status: "offline",
      sortKey: "lastSeenMinutes",
    },
    system: true,
  },
  {
    id: "missing-critical-patches",
    name: "Missing critical patches",
    state: { ...defaultDeviceView, patch: "critical" },
    system: true,
  },
  {
    id: "finance-devices",
    name: "Finance devices",
    state: { ...defaultDeviceView, department: "Finance" },
    system: true,
  },
];
