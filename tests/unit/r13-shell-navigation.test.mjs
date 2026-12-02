import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

test("employee shell bypasses operator shell data and operator controls", () => {
  const layout = read("src/app/(platform)/layout.tsx");
  const shell = read("src/components/layout/employee-shell.tsx");
  assert.ok(layout.indexOf('user.role === "employee"') < layout.indexOf("getShellData(user)"));
  assert.match(shell, /getNavigationGroupsForRole\("employee", \{ capabilities \}\)/);
  assert.doesNotMatch(shell, /CommandMenu|EnvironmentSelector|ProviderStatusPopover|ContextNavigation|<Sidebar|<Topbar/);
});

test("employee home resolves to the My workspace registry instead of Command fallback", () => {
  const registry = read("src/config/workspace-registry.ts");
  assert.match(registry, /id: "employee", label: "My workspace", href: "\/employee"/);
  assert.match(registry, /label: "Home", href: "\/employee"[\s\S]*areaId: "employee", areaLabel: "My workspace"/);
  assert.doesNotMatch(registry, /label: "Profile", href: "\/profile"/);
});

test("navigation ordering is role-aware and employee navigation is not empty", () => {
  const navigation = read("src/config/navigation.ts");
  assert.doesNotMatch(navigation, /if \(role === "employee"\) return \[\]/);
  assert.match(navigation, /soc_analyst: \["Command", "SOC", "Assets", "Operations", "Administration"\]/);
  assert.match(navigation, /it_operator: \["Command", "Operations", "Assets", "SOC", "Administration"\]/);
  assert.match(navigation, /employee: \["My workspace"\]/);
});

test("employee account menu does not expose operator settings without permission", () => {
  const userMenu = read("src/components/shared/user-menu.tsx");
  assert.match(userMenu, /effectivePermissions\.includes\("settings\.view"\)/);
});

test("workspace discovery surfaces consume server-resolved effective permissions", () => {
  const layout = read("src/app/(platform)/layout.tsx");
  const authorization = read("src/services/iam/authorization.service.ts");
  const navigation = read("src/config/navigation.ts");
  const commandMenu = read("src/components/shared/command-menu.tsx");
  assert.match(layout, /resolveEffectivePermissionsForSession\(user, session\)/);
  assert.match(authorization, /legacyPermissions\.filter\(\(permission\) => targetPermissions\.has\(permission\)\)/);
  assert.match(navigation, /availability\.capabilities\?\.has\(permission\)/);
  assert.match(commandMenu, /capabilities\.has\(item\.permission\)/);
  assert.doesNotMatch(commandMenu, /hasPermission\(user\.role/);
});
