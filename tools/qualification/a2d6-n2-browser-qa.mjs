import { chromium, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const [base, evidence, mode] = process.argv.slice(2);
const url = new URL(base);
assert.equal(url.hostname, "127.0.0.1"); assert.ok(path.isAbsolute(evidence) && !path.resolve(evidence).startsWith(process.cwd()+path.sep));
mkdirSync(evidence, { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: "reduce" });
const page = await context.newPage(), errors = [], requests = [], checks = [], timings = [];
page.on("pageerror", (error) => errors.push(String(error)));
page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
page.on("request", (request) => requests.push(request.url()));
const record = (name) => { checks.push({ name, state: "PASS" }); console.log(JSON.stringify(checks.at(-1))); };
const overflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Horizontal page overflow");
async function goto(route = "/network") {
  const started = Date.now(); await page.goto(base+route, { waitUntil: "networkidle", timeout: 90000 });
  await expect(page.getByRole("heading", { name: "Network", exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  timings.push({ route, navigationMsIncludingDevelopmentCompilation: Date.now()-started });
}
try {
  await goto();
  for (const width of mode === "probe" ? [1920,390] : [1920,1440,1280,1024,390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1080 }); await overflow();
    await page.screenshot({ path: path.join(evidence, `overview-${width}-dark.png`), fullPage: true }); record(`overview-${width}-no-page-overflow`);
  }
  if (mode !== "probe") {
    for (const width of [1920,1440,1280,1024,390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1080 });
      await page.getByLabel("Source", { exact: true }).selectOption("NETWORK_SENSOR");
      await expect(page.locator("tbody tr")).toHaveCount(11);
      await page.getByLabel("Source", { exact: true }).selectOption("CORRELATED"); await expect(page.locator("tbody tr")).toHaveCount(1);
      await page.getByRole("button", { name: /View Correlations details:/ }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(page.getByRole("dialog").getByText("Potential endpoint association", { exact: true })).toBeVisible();
      await expect(page.getByRole("dialog").getByText("45%", { exact: true })).toBeVisible();
      assert.equal(await page.getByRole("dialog").getByRole("link").count(),0);
      await page.screenshot({ path: path.join(evidence, `correlation-${width}-dark.png`), fullPage: true });
      await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).not.toBeVisible();
      await expect(page.getByRole("button", { name: /View Correlations details:/ })).toBeFocused();
      await page.getByLabel("Source", { exact: true }).selectOption("NETWORK_SENSOR");
      for (const [kind,label] of [["flow","Flows"],["dns","DNS"],["tls","TLS"],["asset","Observed assets"],["sensor_health","Sensor health"],["detection","Detections"]]) {
        await page.getByLabel("Category", { exact: true }).selectOption(kind);
        const button = page.getByRole("button", { name: new RegExp(`View ${label} details:`) }).first();
        await button.click(); await expect(page.getByRole("dialog")).toBeVisible();
        await expect(page.getByRole("dialog").getByText("Source observation ID", { exact:true })).toBeVisible();
        assert.equal(await page.getByRole("dialog").getByRole("link",{name:"Open Agent Detail"}).count(),0);
        if(kind==="tls") await expect(page.getByRole("dialog").getByText(/No TLS decryption/)).toBeVisible();
        if(kind==="asset") await expect(page.getByRole("dialog").getByText(/not a managed endpoint/)).toBeVisible();
        await page.getByRole("button", {name:"Close observation details"}).click(); await expect(button).toBeFocused();
        await overflow();
      }
      await page.getByLabel("Category", { exact: true }).selectOption("ALL"); await page.getByLabel("Source", { exact: true }).selectOption("ALL");
      record(`all-record-kinds-and-keyboard-details-${width}`);
    }
    await page.setViewportSize({width:1440,height:1080});
    await page.getByRole("button",{name:"Switch theme"}).click(); await page.screenshot({path:path.join(evidence,"overview-1440-light.png"),fullPage:true});
    await page.getByRole("button",{name:/View TLS details:/}).click(); await page.screenshot({path:path.join(evidence,"tls-1440-light.png"),fullPage:true});
    await page.keyboard.press("Tab"); assert.equal(await page.getByRole("dialog").evaluate((dialog)=>dialog.contains(document.activeElement)),true);
    await page.keyboard.press("Shift+Tab"); assert.equal(await page.getByRole("dialog").evaluate((dialog)=>dialog.contains(document.activeElement)),true);
    await page.keyboard.press("Escape"); record("light-theme-and-modal-tab-containment");
    await page.getByLabel("Source",{exact:true}).selectOption("NETWORK_SENSOR");
    await page.getByLabel("Category",{exact:true}).selectOption("flow");
    await page.getByRole("button",{name:/View Flows details:/}).click();
    await page.getByRole("dialog").getByRole("button",{name:/Detections · Rare outbound destination/}).click();
    await expect(page.getByRole("dialog").getByRole("heading",{name:"Rare outbound destination",exact:true})).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByLabel("Source",{exact:true}).selectOption("AGENT_DERIVED");
    await page.getByLabel("Category",{exact:true}).selectOption("ALL");
    await page.getByRole("button",{name:/View Endpoint sockets details:/}).first().click();
    await expect(page.getByRole("dialog").getByRole("link",{name:"Open Agent Detail"})).toHaveAttribute("href",/\/agents\/agent_(?:windows|linux)_fixture$/);
    await page.keyboard.press("Escape"); record("truthful-related-detection-and-authoritative-agent-pivots");
    for (const view of ["connections","domains","events","assets","sensors","investigations"]) {
      await goto(`/network/${view}`); await overflow(); await page.screenshot({path:path.join(evidence,`view-${view}-1440.png`),fullPage:true}); record(`route-${view}`);
    }
    for (const scene of ["disabled","not-configured","no-data","stale","degraded","loading","network-failure","agent-failure","correlation-failure","empty","server-error","malformed","adapter-rejected"]) {
      await goto(`/network?scene=${scene}`); await overflow();
      const body = await page.locator("body").innerText(); assert.doesNotMatch(body,/private_.*do_not_render|must_not_render/);
      if(scene==="disabled") { assert.match(body,/Endpoint Agent visibility only/); assert.match(body,/Endpoint socket observations/); }
      if(scene==="empty"||scene==="server-error") assert.match(body,/No network visibility established/);
      if(scene==="agent-failure") await expect(page.locator('tbody tr:has([data-source-class="NETWORK_SENSOR"])')).not.toHaveCount(0);
      if(scene==="adapter-rejected") { await page.getByRole("button",{name:"View Detections details: Rare outbound destination",exact:true}).click(); await expect(page.getByRole("dialog").getByText("Evidence adapter",{exact:true})).toBeVisible(); await page.keyboard.press("Escape"); }
      await page.screenshot({path:path.join(evidence,`state-${scene}-1440.png`),fullPage:true}); record(`state-${scene}`);
    }
    await goto("/network?scene=paged"); await expect(page.locator("tbody tr")).toHaveCount(25);
    await page.getByRole("button",{name:"Next",exact:true}).click(); await expect(page.getByText("Page 2 of 3",{exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Next",exact:true}).click(); await expect(page.locator("tbody tr")).toHaveCount(9);
    await page.getByLabel("Source",{exact:true}).selectOption("CORRELATED"); await expect(page.getByText("Page 1 of 1",{exact:true})).toBeVisible();
    await page.getByLabel("Source",{exact:true}).selectOption("ALL"); await page.getByRole("searchbox").fill("no-matching-fixture.invalid");
    await expect(page.getByText("No matching observations",{exact:true})).toBeVisible();
    await page.getByRole("searchbox").fill("linux_procfs_fixture"); await expect(page.locator("tbody tr")).toHaveCount(1); record("stable-pagination-filter-reset-and-search");
  }
  assert.equal(errors.length,0,errors.join("\n"));
  assert.equal(requests.some((request)=>request.includes("/api/network-sensor/")||request.includes("/api/agent/")),false);
  assert.equal(requests.some((request)=>!request.startsWith(base)&&!request.startsWith("data:")),false);
  writeFileSync(path.join(evidence,"BROWSER_QA.json"),JSON.stringify({state:"PASS_ISOLATED_DETERMINISTIC_BROWSER",mode:mode??"full",authenticatedProductRuntime:false,actualComponents:true,database:"NONE",networkLive:"NOT_RUN",spanTap:"NOT_RUN",consoleErrors:errors,requests:requests.length,providerApiRequests:0,checks,timings},null,2)+"\n");
} catch(error) {
  await page.screenshot({path:path.join(evidence,"failure.png"),fullPage:true}).catch(()=>{});
  writeFileSync(path.join(evidence,"BROWSER_QA.json"),JSON.stringify({state:"FAIL",mode:mode??"full",checks,consoleErrors:errors,error:String(error)},null,2)+"\n");
  throw error;
} finally { await browser.close(); }
