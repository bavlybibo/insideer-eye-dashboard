import { isCurrentProductRelease } from "../deployment/release-contract.mjs";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const checks = [];
const check = (name, condition) => checks.push({ name, ok: Boolean(condition) });

const platformLayout = read("src/app/(platform)/layout.tsx");
const employeeShell = read("src/components/layout/employee-shell.tsx");
const appShell = read("src/components/layout/app-shell.tsx");
const registry = read("src/config/workspace-registry.ts");
const navigation = read("src/config/navigation.ts");
const topbar = read("src/components/layout/topbar.tsx");
const sidebar = read("src/components/layout/sidebar.tsx");
const shellStore = read("src/store/shell.store.ts");
const userMenu = read("src/components/shared/user-menu.tsx");
const profile = read("src/app/(platform)/profile/page.tsx");
const pkg = JSON.parse(read("package.json"));

const employeeBranch = platformLayout.indexOf('user.role === "employee"');
const shellLoad = platformLayout.indexOf("getShellData(user)");
check("Employee branches before operator shell data is loaded", employeeBranch >= 0 && shellLoad > employeeBranch);
check("Platform layout renders dedicated EmployeeShell", platformLayout.includes("<EmployeeShell effectivePermissions={effectivePermissions} user={user}>{children}</EmployeeShell>"));
check("EmployeeShell is independent from operator shell components", !/Sidebar|Topbar|ContextNavigation|CommandMenu|EnvironmentSelector|ProviderStatusPopover/.test(employeeShell));
check("EmployeeShell identifies employee role surface", employeeShell.includes('data-shell-role="employee"'));
check("EmployeeShell derives only capability-filtered employee navigation", employeeShell.includes('getNavigationGroupsForRole("employee", { capabilities })'));
check("Operator AppShell remains separate", !appShell.includes("EmployeeShell") && appShell.includes("<Sidebar effectivePermissions={effectivePermissions} shell={shell} user={user} />"));

check("Workspace registry defines employee area", registry.includes('id: "employee"') && registry.includes('label: "My workspace"'));
check("Home is canonical employee workspace", registry.includes('label: "Home", href: "/employee"') && registry.includes('areaId: "employee"'));
check("Employee workspaces are permission-scoped", (registry.match(/permissions: \["employee\.portal"\], areaId: "employee"/g) ?? []).length === 6);
check("Employee navigation is not intentionally emptied", !navigation.includes('if (role === "employee") return []'));
check("Employee role has My workspace navigation order", navigation.includes('employee: ["My workspace"]'));
check("IT roles prioritize Operations", navigation.includes('it_admin: ["Command", "Operations", "Assets", "SOC", "Administration"]') && navigation.includes('it_operator: ["Command", "Operations", "Assets", "SOC", "Administration"]'));
check("SOC role prioritizes SOC", navigation.includes('soc_analyst: ["Command", "SOC", "Assets", "Operations", "Administration"]'));
check("Topbar search copy is role-aware", topbar.includes("getOperatorSearchCopy") && navigation.includes("export function getOperatorSearchCopy"));

check("Sidebar removed Recent Focus duplication", !sidebar.includes("Recent focus") && !sidebar.includes("recentNavigation"));
check("Recent navigation state was removed from shell persistence", !shellStore.includes("recentNavigation") && !shellStore.includes("recordRecentNavigation"));
check("Sidebar removed duplicate Command-K footer hint", !sidebar.includes("<Command") && !sidebar.includes("Command K"));
check("Pinned workspace support remains", sidebar.includes("Pinned") && sidebar.includes("toggleFavorite"));
check("User menu hides Settings without effective permission", userMenu.includes('effectivePermissions.includes("settings.view")'));
check("Employee profile copy is role-aware", profile.includes('const employee = user.role === "employee"') && profile.includes("Access level for your employee portal"));
check("Employee profile omits raw tenant/org/environment rows", profile.includes("const operatorScopeRows = employee ? []"));
check("R13.1 package version is set", isCurrentProductRelease(pkg.version));

for (const result of checks) console.log(`${result.ok ? "PASS" : "FAIL"}  ${result.name}`);
const failed = checks.filter((item) => !item.ok);
console.log(`\nR13.1 Shell & Navigation Audit: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) process.exit(1);
