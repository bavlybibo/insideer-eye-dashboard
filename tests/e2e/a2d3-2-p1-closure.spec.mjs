import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const widths = [1920, 1440, 1024, 390];
const employeeRoutes = [
  ["/employee", "Your security home"],
  ["/my-device", "My device"],
  ["/my-notifications", "Notifications"],
  ["/my-support", "Support"],
  ["/privacy-access", "Privacy & access"],
  ["/my-settings", "Settings"],
];
const evidenceDir = join(process.cwd(), "test-results", "a2d3-2-p1");
const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const scope = {
  tenantId: "tenant_insideer_demo",
  organizationId: "org_finco_demo",
  environmentId: "env_production",
};

async function createQualificationSession(sql, email, label, createdSessionIds) {
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/u.test(baseUrl)) {
    throw new Error("A2D3.2 qualification sessions are restricted to a local Dashboard runtime.");
  }
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sessionId = `ses_a2d3_p1_${label}_${randomUUID()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const idleExpiresAt = new Date(now.getTime() + 30 * 60 * 1000);

  await sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id',${scope.tenantId},true)`;
    await tx`select set_config('app.organization_id',${scope.organizationId},true)`;
    await tx`select set_config('app.environment_id',${scope.environmentId},true)`;
    const [row] = await tx`
      select u.id,u.email,u.display_name,u.role,u.department,u.authz_version,
             p.id as principal_id,m.id as membership_id,m.authority_revision
      from iam_users u
      join iam_principals p on p.tenant_id=u.tenant_id and p.compatibility_user_id=u.id
      join iam_memberships m on m.tenant_id=p.tenant_id and m.principal_id=p.id
      join iam_membership_scopes ms on ms.tenant_id=m.tenant_id and ms.membership_id=m.id
      where u.tenant_id=${scope.tenantId} and u.organization_id=${scope.organizationId}
        and u.environment_id=${scope.environmentId} and lower(u.email)=lower(${email})
        and u.active=true and p.state='ACTIVE' and m.state='ACTIVE'
        and ms.scope_type='ENVIRONMENT' and ms.organization_id=${scope.organizationId}
        and ms.environment_id=${scope.environmentId}
      limit 1
    `;
    if (!row) throw new Error(`Missing active scoped qualification principal for ${email}.`);
    const user = {
      ...scope,
      id: String(row.id),
      name: String(row.display_name),
      email: String(row.email),
      role: String(row.role),
      roleLabel: row.role === "employee" ? "Employee User" : "Super Administrator",
      initials: String(row.display_name)
        .split(/\s+/u)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase(),
      department: String(row.department),
    };
    const record = {
      ...scope,
      id: sessionId,
      tokenHash,
      user,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      idleExpiresAt: idleExpiresAt.toISOString(),
      idleTimeoutSeconds: 1800,
      lastSeenAt: now.toISOString(),
      authzVersion: Number(row.authz_version),
      targetPrincipalId: String(row.principal_id),
      targetMembershipId: String(row.membership_id),
      targetAuthorityRevision: Number(row.authority_revision),
      authenticationMethod: "local",
      authenticatedAt: now.toISOString(),
      authenticationAmr: ["qualification_fixture"],
      mfaAuthenticated: false,
      authTimeVerified: false,
      rotationReason: "a2d3_2_p1_browser_qualification",
    };
    await tx`
      insert into auth_sessions (
        id,token_hash,tenant_id,organization_id,environment_id,user_id,expires_at,idle_expires_at,
        idle_timeout_seconds,last_seen_at,authz_version,principal_id,membership_id,target_authority_revision,
        authentication_method,authenticated_at,authentication_amr,mfa_authenticated,auth_time_verified,record
      ) values (
        ${sessionId},${tokenHash},${scope.tenantId},${scope.organizationId},${scope.environmentId},${row.id},
        ${expiresAt},${idleExpiresAt},1800,${now},${row.authz_version},${row.principal_id},${row.membership_id},
        ${row.authority_revision},'local',${now},${tx.json(["qualification_fixture"])},false,false,${tx.json(record)}
      )
    `;
  });
  createdSessionIds.push(sessionId);
  return token;
}

async function addSessionCookie(context, token) {
  await context.addCookies([
    {
      name: "insideer_eye_session",
      value: token,
      url: baseUrl,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}

async function navigate(page, route) {
  return page.goto(route, { waitUntil: "domcontentloaded", timeout: 60_000 });
}

async function emergencyLogin(page, email, password, returnTo, reason) {
  await navigate(page, `/login?returnTo=${encodeURIComponent(returnTo)}`);
  await page.getByLabel("Emergency account email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Emergency access reason").fill(reason);
  await page.getByRole("button", { name: /Use emergency access/i }).click();
  await expect(page).toHaveURL(new RegExp(`${returnTo.replaceAll("/", "\\/")}$`), { timeout: 60_000 });
}

async function loadedHeading(page, name) {
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 60_000 });
}

async function overflow(page) {
  return page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
}

function captureErrors(page) {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`page: ${error.message}`));
  return errors;
}

test("A2D3.2 P1 Employee Companion and operator closure", async ({ browser }) => {
  test.setTimeout(20 * 60_000);
  const employeeEmail = process.env.E2E_EMPLOYEE_EMAIL;
  const employeePassword = process.env.E2E_EMPLOYEE_PASSWORD;
  const operatorEmail = process.env.E2E_BREAK_GLASS_EMAIL;
  const operatorPassword = process.env.E2E_BREAK_GLASS_PASSWORD;
  const databaseUrl = process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL;
  const useQualificationSessions = !employeePassword || !operatorPassword;
  test.skip(
    !employeeEmail || !operatorEmail || (useQualificationSessions && !databaseUrl),
    "A2D3.2 P1 closure requires scoped principals and either credentials or a local qualification database.",
  );
  mkdirSync(evidenceDir, { recursive: true });

  const sql = useQualificationSessions ? postgres(databaseUrl, { max: 1, ssl: false }) : null;
  const createdSessionIds = [];
  let employeeContext;
  let operatorContext;
  let employeePage;
  let operatorPage;

  try {
    employeeContext = await browser.newContext();
    if (useQualificationSessions) {
      await addSessionCookie(
        employeeContext,
        await createQualificationSession(sql, employeeEmail, "employee", createdSessionIds),
      );
    }
    employeePage = await employeeContext.newPage();
    const employeeErrors = captureErrors(employeePage);
    if (!useQualificationSessions) {
      await emergencyLogin(
        employeePage,
        employeeEmail,
        employeePassword,
        "/employee",
        "A2D3.2 P1 Employee Companion responsive acceptance",
      );
    }

    const employeeMeasurements = [];
    for (const width of widths) {
      await employeePage.setViewportSize({ width, height: 1000 });
      for (const [route, heading] of employeeRoutes) {
        await navigate(employeePage, route);
        await expect(employeePage).toHaveURL(new RegExp(`${route.replaceAll("/", "\\/")}(?:\\?.*)?$`));
        await loadedHeading(employeePage, heading);
        const measurement = await overflow(employeePage);
        expect(measurement.document, `${route} document overflow at ${width}px`).toBeLessThanOrEqual(width + 1);
        expect(measurement.body, `${route} body overflow at ${width}px`).toBeLessThanOrEqual(width + 1);
        employeeMeasurements.push({ width, route, ...measurement });
        if (route === "/employee" || route === "/my-support") {
          await employeePage.screenshot({
            path: join(evidenceDir, `employee-${route === "/employee" ? "home" : "support"}-${width}.png`),
            fullPage: true,
          });
        }
      }
    }

    await navigate(employeePage, "/employee");
    await loadedHeading(employeePage, "Your security home");
    expect(await employeePage.locator('nav a[href^="/soc"], nav a[href^="/admin"]').count()).toBe(0);
    await navigate(employeePage, "/my-device");
    await expect(employeePage.getByRole("heading", { level: 2, name: "FINCO-WS-002" })).toBeVisible();
    await navigate(employeePage, "/my-notifications");
    await expect(employeePage.getByText("Employee acknowledgement required")).toBeVisible();
    await navigate(employeePage, "/my-support");
    await expect(
      employeePage.getByRole("heading", { level: 2, name: "Employee acknowledgement required" }),
    ).toBeVisible();
    await expect(employeePage.getByText("Visual QA Technician").first()).toBeVisible();
    await expect(employeePage.getByText("No remote-support session")).toBeVisible();
    await expect(employeePage.getByText(/displayed/).first()).toBeVisible();

    for (const protectedRoute of ["/incidents", "/soc/detections", "/admin/identity-access"]) {
      await navigate(employeePage, protectedRoute);
      await expect(employeePage).toHaveURL(/\/unauthorized$/, { timeout: 30_000 });
    }
    await navigate(employeePage, "/employee");
    await employeePage.getByRole("button", { name: "Open user menu" }).click();
    await employeePage.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(employeePage).toHaveURL(/\/login$/, { timeout: 30_000 });

    operatorContext = await browser.newContext();
    if (useQualificationSessions) {
      await addSessionCookie(
        operatorContext,
        await createQualificationSession(sql, operatorEmail, "operator", createdSessionIds),
      );
    }
    await operatorContext.addInitScript(() => {
      if (!localStorage.getItem("theme")) localStorage.setItem("theme", "dark");
    });
    operatorPage = await operatorContext.newPage();
    const operatorErrors = captureErrors(operatorPage);
    if (!useQualificationSessions) {
      await emergencyLogin(
        operatorPage,
        operatorEmail,
        operatorPassword,
        "/support",
        "A2D3.2 P1 operator Support final visual acceptance",
      );
    }

    const supportMeasurements = [];
    for (const width of widths) {
      await operatorPage.setViewportSize({ width, height: 1000 });
      await navigate(operatorPage, "/support");
      await loadedHeading(operatorPage, "Support");
      const operatorPriorities = operatorPage.getByLabel("Operator priorities");
      for (const label of ["Urgent requests", "SLA attention", "Needs IT", "Attended sessions"]) {
        await expect(operatorPriorities.getByText(label, { exact: true }).first()).toBeVisible();
      }
      const measurement = await overflow(operatorPage);
      expect(measurement.document, `Support document overflow at ${width}px`).toBeLessThanOrEqual(width + 1);
      expect(measurement.body, `Support body overflow at ${width}px`).toBeLessThanOrEqual(width + 1);
      supportMeasurements.push({ width, ...measurement });
      await operatorPage.screenshot({
        path: join(evidenceDir, `operator-support-dark-${width}.png`),
        fullPage: false,
      });
    }

    await operatorPage.evaluate(() => localStorage.setItem("theme", "light"));
    await operatorPage.setViewportSize({ width: 1440, height: 1000 });
    await operatorPage.reload();
    await loadedHeading(operatorPage, "Support");
    await operatorPage.screenshot({
      path: join(evidenceDir, "operator-support-light-1440.png"),
      fullPage: false,
    });

    for (const route of [
      "/incidents",
      "/support",
      "/soc/detections",
      "/soc/entity-graph",
      "/team",
      "/endpoint-control",
      "/agents/agent_7566d1bd-031a-49f4-9cf2-ae471da07820",
    ]) {
      await navigate(operatorPage, route);
      await expect(operatorPage).not.toHaveURL(/\/(?:login|unauthorized)$/);
      await expect(operatorPage.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
    }
    await navigate(operatorPage, "/employee");
    await expect(operatorPage).toHaveURL(/\/unauthorized$/, { timeout: 30_000 });

    expect(employeeErrors, employeeErrors.join("\n")).toEqual([]);
    expect(operatorErrors, operatorErrors.join("\n")).toEqual([]);
    console.log(JSON.stringify({ employeeMeasurements, supportMeasurements, consoleErrors: 0 }));
  } finally {
    await Promise.allSettled([
      employeePage?.goto("about:blank", { waitUntil: "commit", timeout: 5_000 }),
      operatorPage?.goto("about:blank", { waitUntil: "commit", timeout: 5_000 }),
    ]);
    await Promise.allSettled([employeeContext?.close(), operatorContext?.close()]);
    if (sql) {
      if (createdSessionIds.length) await sql`delete from auth_sessions where id in ${sql(createdSessionIds)}`;
      await sql.end();
    }
  }
});
