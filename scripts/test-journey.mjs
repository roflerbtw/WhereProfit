import {toolEntry} from './qa-tools.mjs';
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
const { chromium } = await import(
  pathToFileURL(toolEntry("playwright", "index.mjs", "WHEREPROFIT_PLAYWRIGHT_PATH")).href
);
const out = process.env.WHEREPROFIT_REPORT_ROOT ?? "reports/qa/journey";
fs.mkdirSync(`${out}/screenshots`, { recursive: true });
const url = pathToFileURL(path.resolve("WhereProfit-App.html")).href;
const result = {
  startedAt: new Date().toISOString(),
  browser: "",
  matrix: [],
  checks: [],
  accessibility: [],
  errors: [],
  externalRequests: [],
  performance: [],
  preservation: [],
};
const browser = await chromium.launch({ channel: "chrome", headless: true });
result.browser = browser.version();
const observe = (page) => {
  page.on("pageerror", (e) =>
    result.errors.push({ type: "pageerror", message: e.message }),
  );
  page.on("request", (req) => {
    if (/^https?:/.test(req.url())) result.externalRequests.push(req.url());
  });
};
async function settled(page, screen) {
  await page.waitForFunction(
    (s) => document.documentElement.dataset.screen === s,
    screen,
  );
  await page.evaluate(() => document.fonts.ready);
  if ((await page.locator("html").getAttribute("data-motion")) === "on")
    await page.waitForTimeout(740);
}
async function nav(page, i, screen) {
  await page.locator(".app-header nav button").nth(i).click();
  await settled(page, screen);
}
async function check(name, callback) {
  try {
    await callback();
    result.checks.push({ name, passed: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    result.checks.push({ name, passed: false });
    result.errors.push({ name, message: error.stack });
    console.log(`FAIL ${name}: ${error.message}`);
  }
}
async function profit(page, expected) {
  assert.equal(
    await page.locator(".hero-result .money-number").getAttribute("data-value"),
    String(expected),
  );
}
const FIELDS = {
  periodDays: "30",
  orders: "140",
  capacity: "160",
  averageCheckCents: "2500",
  variableCostPerOrderCents: "900",
  fixedCostsCents: "180000",
  additionalFixedCostsCents: "0",
  revenueFeeBps: "0",
  experimentCostCents: "0",
  taxRate: "6",
  fixedTax: "0",
};
async function fill(page, fields, actual = false) {
  for (const [name, value] of Object.entries(fields))
    if (!actual || name !== "periodDays")
      await page.locator(`[name=${name}]`).fill(value);
}
async function submit(page, screen) {
  await page.locator("button[type=submit]").click();
  const confirmation=page.getByRole("button", {name:"Заменить",exact:true});
  if(await confirmation.isVisible())await confirmation.click();
  await settled(page, screen);
}
async function demo(page) {
  await page
    .getByRole("button", { name: "Попробовать на примере", exact: true })
    .click();
  await settled(page, "flow");
}
async function scenarios(page) {
  await page
    .getByRole("button", { name: "Сравнить гипотезы", exact: true })
    .click();
  await settled(page, "scenarios");
}
async function plan(page) {
  await page.locator(".create-plan-button").click();
  const confirmation=page.getByRole("button", {name:"Заменить",exact:true});
  if(await confirmation.isVisible())await confirmation.click();
  await settled(page, "experiment");
}
async function actual(page) {
  await page
    .getByRole("button", { name: "Внести фактические показатели", exact: true })
    .click();
  await settled(page, "actual");
}
async function shot(page, name) {
  await page.screenshot({
    path: `${out}/screenshots/${name}.png`,
    fullPage: true,
    animations: "disabled",
  });
}
async function axe(page, name) {
  await page.evaluate(fs.readFileSync(toolEntry("axe-core", "axe.min.js", "WHEREPROFIT_AXE_PATH"), "utf8"));
  const violations = await page.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
      },
    });
    return r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => ({
        target: n.target,
        summary: n.failureSummary,
      })),
    }));
  });
  result.accessibility.push({ name, violations });
  if (violations.length) result.errors.push({ type: "axe", name, violations });
}
async function layout(page, theme, motion, width, screen) {
  const info = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    smallControls: [...document.querySelectorAll("button,input,textarea")]
      .filter((n) => n.getClientRects().length && !n.disabled)
      .map((n) => ({
        name:
          n.getAttribute("aria-label") ||
          n.getAttribute("name") ||
          n.textContent,
        w: n.getBoundingClientRect().width,
        h: n.getBoundingClientRect().height,
      }))
      .filter((n) => n.w < 43.5 || n.h < 43.5),
  }));
  const passed =
    info.document <= width && info.body <= width && !info.smallControls.length;
  result.matrix.push({ theme, motion, width, screen, passed, ...info });
  if (!passed)
    result.errors.push({
      type: "layout",
      theme,
      motion,
      width,
      screen,
      ...info,
    });
  if (motion === "reduce" && [390, 1440].includes(width)) {
    const name = `${theme}-${screen}-${width}`;
    await shot(page, name);
    await axe(page, name);
  }
}
try {
  if (!process.env.WHEREPROFIT_SKIP_MATRIX)
    for (const theme of ["dark", "light"])
      for (const motion of ["reduce", "no-preference"]) {
        const context = await browser.newContext({
          colorScheme: theme,
          reducedMotion: motion,
        });
        await context.addInitScript(() =>
          localStorage.removeItem("whereprofit.session.v1"),
        );
        const page = await context.newPage();
        observe(page);
        for (const width of [
          320, 360, 375, 390, 414, 640, 768, 1024, 1280, 1440, 1600, 1920, 2560,
        ]) {
          await page.setViewportSize({ width, height: 1000 });
          await page.goto(url);
          await settled(page, "start");
          await layout(page, theme, motion, width, "start");
          await page
            .getByRole("button", { name: "Начать с моих цифр", exact: true })
            .click();
          await settled(page, "inputs");
          await layout(page, theme, motion, width, "inputs");
          await page.locator(".input-context .quiet-button").click();
          await settled(page, "flow");
          await layout(page, theme, motion, width, "flow");
          await scenarios(page);
          await layout(page, theme, motion, width, "scenarios");
          await plan(page);
          await layout(page, theme, motion, width, "experiment");
          await actual(page);
          await layout(page, theme, motion, width, "actual");
          await fill(
            page,
            {
              ...FIELDS,
              averageCheckCents: "2650",
              orders: "136",
              additionalFixedCostsCents: "1000",
            },
            true,
          );
          await page.locator(".confirmation input").check();
          await submit(page, "result");
          await layout(page, theme, motion, width, "result");
          if (motion === "reduce" && [390, 1440].includes(width)) {
            await page
              .locator(width < 900 ? ".app-footer button" : ".method-trigger")
              .click();
            await shot(page, `${theme}-method-${width}`);
            await axe(page, `${theme}-method-${width}`);
            await page.keyboard.press("Escape");
          }
        }
        await context.close();
        console.log(`MATRIX ${theme}/${motion}`);
      }
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  await context.addInitScript(() =>
    localStorage.removeItem("whereprofit.session.v1"),
  );
  const page = await context.newPage();
  observe(page);
  for (const kind of ["profitable", "loss", "zero"]) {
    await page.goto(url);
    await settled(page, "start");
    await check(`${kind}: start has no invented business data`, async () =>
      assert.equal(await page.locator(".money-number").count(), 0),
    );
    await page
      .getByRole("button", { name: "Начать с моих цифр", exact: true })
      .click();
    await settled(page, "inputs");
    const zero = kind === "zero";
    const fields = {
      ...FIELDS,
      fixedCostsCents: kind === "loss" ? "400000" : "180000",
    };
    if (zero)
      for (const key of Object.keys(fields))
        if (key !== "periodDays") fields[key] = "0";
    await fill(page, fields);
    await submit(page, "flow");
    await check(`${kind}: complete baseline diagnosis`, async () => {
      await profit(page, zero ? 0 : kind === "loss" ? -19700000 : 2300000);
      assert.ok(await page.locator("#diagnosis-title").isVisible());
      if (zero) assert.ok(await page.locator(".empty-flow").isVisible());
      if (kind === "loss")
        assert.ok(await page.locator(".deficit-source").isVisible());
    });
    await scenarios(page);
    await page.locator("#assumption").fill(zero ? "100" : "150");
    await check(`${kind}: separate scenario comparison available`, async () =>
      assert.equal(await page.locator("[data-candidate]").count(), 3),
    );
    await plan(page);
    await check(`${kind}: actionable plan and explicit payback`, async () => {
      assert.equal(await page.locator(".plan-steps li").count(), 4);
      assert.ok(await page.locator("#break-title").isVisible());
      assert.match(
        await page.locator(".break-even").innerText(),
        /не ниже исходной/,
      );
    });
    await page.locator("[name=owner]").fill("Анна");
    await page.locator(".plan-steps input").first().check();
    await page
      .locator("[name=notes]")
      .fill("Проверить спрос, качество и затраты.");
    await actual(page);
    await check(`${kind}: fact starts empty and period is locked`, async () => {
      assert.equal(await page.locator("[name=orders]").inputValue(), "");
      assert.equal(
        await page.locator("[name=periodDays]").getAttribute("readonly"),
        "",
      );
    });
    await fill(
      page,
      zero
        ? fields
        : {
            ...fields,
            orders: "136",
            averageCheckCents: "2650",
            additionalFixedCostsCents: "1000",
          },
      true,
    );
    await check(`${kind}: fact confirmation required`, async () => {
      await page.locator("button[type=submit]").click();
      assert.ok(await page.locator(".form-errors").isVisible());
      assert.equal(
        await page.locator("html").getAttribute("data-screen"),
        "actual",
      );
    });
    await page.locator(".confirmation input").check();
    await submit(page, "result");
    await check(
      `${kind}: full path reaches correct actual comparison`,
      async () => {
        await profit(page, zero ? 0 : kind === "loss" ? -18462400 : 3537600);
        const expected = zero ? 0 : -736400;
        assert.equal(
          await page.locator("[data-deviation]").getAttribute("data-deviation"),
          String(expected),
        );
        if (kind === "zero")
          assert.match(
            await page.locator(".actual-details").innerText(),
            /Процент не определён/,
          );
      },
    );
    await shot(page, `journey-${kind}-result-1440`);
    await axe(page, `${kind}-actual-result`);
  }
  await page.goto(url);
  await settled(page, "start");
  await demo(page);
  await scenarios(page);
  await check("invalid price does not block volume and ranking", async () => {
    await page.locator("#assumption").fill("-1");
    assert.ok(await page.locator(".error-message").isVisible());
    assert.match(
      await page.locator("[data-candidate=volume]").innerText(),
      /14.?400/,
    );
    await page.locator(".scenario-buttons button").nth(1).click();
    await profit(page, 3740000);
  });
  await page.locator(".scenario-buttons button").first().click();
  await page.locator("#assumption").fill("300");
  await check(
    "demand loss and price budget immediately affect profit",
    async () => {
      await page.locator("[name=lostOrders]").fill("5");
      await page.locator("[name=priceBudget]").fill("2000");
      await profit(page, 5182000);
      await page.locator("[name=lostOrders]").fill("0");
      await page.locator("[name=priceBudget]").fill("0");
    },
  );
  await plan(page);
  await check(
    "snapshot remains unchanged after live hypothesis edits",
    async () => {
      assert.match(
        await page.locator(".experiment-summary").innerText(),
        /62.?480/,
      );
      await nav(page, 2, "scenarios");
      await page.locator("#assumption").fill("600");
      await profit(page, 10196000);
      await nav(page, 3, "experiment");
      assert.match(
        await page.locator(".experiment-summary").innerText(),
        /62.?480/,
      );
      assert.doesNotMatch(
        await page.locator(".experiment-summary").innerText(),
        /101.?960/,
      );
    },
  );
  await check("invalid date blocks next step and focuses date", async () => {
    await page.locator("[name=startDate]").fill("");
    await page
      .getByRole("button", {
        name: "Внести фактические показатели",
        exact: true,
      })
      .click();
    assert.equal(
      await page.locator("[name=startDate]").getAttribute("aria-invalid"),
      "true",
    );
    assert.equal(
      await page.evaluate(() => document.activeElement?.getAttribute("name")),
      "startDate",
    );
    await page.locator("[name=startDate]").fill("2026-12-12");
  });
  await check("demo includes explicitly fictional actual data", async () => {
    await page
      .getByRole("button", {
        name: "Показать вымышленные факты демо",
        exact: true,
      })
      .click();
    await settled(page, "result");
    await profit(page, 5455200);
    assert.match(await page.locator(".demo-banner").innerText(), /Демо/);
  });
  await nav(page, 3, "experiment");
  await check("owner, notes and checks stay in session", async () => {
    await page.locator("[name=owner]").fill("Данил");
    await page.locator("[name=notes]").fill("Сравнить долю отказов.");
    await page.locator(".plan-steps input").first().check();
    await nav(page, 2, "scenarios");
    await nav(page, 3, "experiment");
    assert.equal(await page.locator("[name=owner]").inputValue(), "Данил");
    assert.equal(
      await page.locator(".plan-steps input").first().isChecked(),
      true,
    );
  });
  await nav(page, 0, "inputs");
  await check(
    "base editor explains invalidation of dependent plan and fact",
    async () =>
      assert.match(
        await page.locator(".form-introduction").innerText(),
        /сбросит текущий план/,
      ),
  );
  await page.locator("[name=orders]").fill("0");
  await page.locator("[name=capacity]").fill("0");
  await submit(page, "flow");
  await check(
    "applying changed baseline clears dependent experiment and actual",
    async () =>
      assert.equal(
        await page.locator(".app-header nav button").nth(3).isDisabled(),
        true,
      ),
  );
  await nav(page, 0, "inputs");
  await check(
    "baseline errors retain inputs and focus error summary",
    async () => {
      await page.locator("[name=orders]").fill("-1");
      await page.locator("button[type=submit]").click();
      assert.equal(await page.locator("[name=orders]").inputValue(), "-1");
      assert.equal(
        await page.evaluate(() => document.activeElement?.className),
        "form-errors",
      );
    },
  );
  await page.goto(url);
  await settled(page, "start");
  await demo(page);
  await scenarios(page);
  await page.locator(".scenario-buttons button").nth(1).click();
  await check("capacity and campaign costs validated", async () => {
    await page.locator("#assumption").fill("21");
    assert.ok(await page.locator(".error-message").isVisible());
    await page.locator("#assumption").fill("12");
    await page.locator("[name=campaign]").fill("5000");
    await profit(page, 3540000);
  });
  await plan(page);
  await actual(page);
  await check("tampered unequal period is rejected", async () => {
    await fill(
      page,
      { ...FIELDS, orders: "152", experimentCostCents: "5000" },
      true,
    );
    await page.locator(".confirmation input").check();
    await page
      .locator("[name=periodDays]")
      .evaluate((n) => (n.readOnly = false));
    await page.locator("[name=periodDays]").fill("29");
    await page.locator("button[type=submit]").click();
    assert.equal(
      await page.locator("html").getAttribute("data-screen"),
      "actual",
    );
    assert.equal(
      await page.locator("[name=periodDays]").getAttribute("aria-invalid"),
      "true",
    );
  });
  await page.locator("[name=periodDays]").fill("30");
  await submit(page, "result");
  await check(
    "actual correction is possible without rewriting forecast",
    async () => {
      await page
        .getByRole("button", {
          name: "Исправить фактические данные",
          exact: true,
        })
        .click();
      await settled(page, "actual");
      await page.locator("[name=additionalFixedCostsCents]").fill("1000");
      await page.locator(".confirmation input").check();
      await submit(page, "result");
      await profit(page, 3440000);
    },
  );
  await check("dialog supports keyboard focus loop and Escape", async () => {
    await page.locator(".method-trigger").click();
    await page.keyboard.press("Tab");
    assert.equal(
      await page.evaluate(() =>
        Boolean(document.activeElement?.closest("dialog")),
      ),
      true,
    );
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".method-dialog").first().evaluate((n) => n.open), false);
  });
  await check("theme switches on result screen", async () => {
    await page.locator(".header-tools .icon-button").first().click();
    assert.equal(
      await page.locator("html").getAttribute("data-theme"),
      "light",
    );
  });
  await check("legacy path isolated from P4 saved sessions", async () => {
    assert.ok(await page.evaluate(() => localStorage.length <= 1));
    assert.equal(await page.evaluate(() => sessionStorage.length), 0);
    await page.reload();
    await settled(page, "start");
    assert.equal(await page.locator(".money-number").count(), 0);
  });
  await demo(page);
  await scenarios(page);
  await check("reduced motion is respected after all new screens", async () => {
    await page.locator("#assumption").fill("300");
    assert.equal(
      await page.evaluate(
        () =>
          document.getAnimations().filter((a) => a.playState === "running")
            .length,
      ),
      0,
    );
  });
  const timings = await page.evaluate(async () => {
    const input = document.querySelector("#assumption");
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set;
    const times = [];
    for (let i = 0; i < 25; i++) {
      const start = performance.now();
      set.call(input, String(i + 100));
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
      times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b);
  });
  result.performance.push({
    method:
      "input to two RAF callbacks, 25 samples, reduced motion; includes frame scheduling",
    p95Ms: timings[23],
    maxMs: timings[24],
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForTimeout(800);
  await check("SVG morph and numeric counter still animate", async () => {
    const before = await page
      .locator("[data-flow=profit] .ribbon-main")
      .evaluate((n) => getComputedStyle(n).d);
    await page.locator("#assumption").fill("600");
    await page.waitForTimeout(100);
    assert.ok(
      await page.evaluate(() =>
        document.getAnimations().some((a) => a.transitionProperty === "d"),
      ),
    );
    const during = await page
      .locator("[data-flow=profit] .ribbon-main")
      .evaluate((n) => getComputedStyle(n).d);
    assert.notEqual(before, during);
    await page.waitForTimeout(750);
    const after = await page
      .locator("[data-flow=profit] .ribbon-main")
      .evaluate((n) => getComputedStyle(n).d);
    assert.notEqual(during, after);
    await profit(page, 10196000);
  });
  await check("reduced motion preference and idle are finite", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("#assumption").fill("150");
    assert.equal(
      await page.evaluate(
        () =>
          document.getAnimations().filter((a) => a.playState === "running")
            .length,
      ),
      0,
    );
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForTimeout(900);
    assert.equal(
      await page.evaluate(
        () =>
          document.getAnimations().filter((a) => a.playState === "running")
            .length,
      ),
      0,
    );
  });
  await context.close();
  const hash = (f) =>
    createHash("sha256").update(fs.readFileSync(f)).digest("hex");
  for (const line of fs
    .readFileSync("tests/CORE-CHECKSUMS.txt", "utf8")
    .trim()
    .split("\n")) {
    const [expected, file] = line.trim().split("  ");
    if (!file.startsWith("src/domain/")) continue;
    const unchanged = hash(file) === expected;
    result.preservation.push({ file, unchanged });
    if (!unchanged) result.errors.push({ type: "core-changed", file });
  }
  if (result.externalRequests.length)
    result.errors.push({ type: "network", requests: result.externalRequests });
} catch (error) {
  result.errors.push({ type: "runner", message: error.stack });
} finally {
  await browser.close();
}
result.finishedAt = new Date().toISOString();
result.passed = result.errors.length === 0;
result.bundle = fs
  .readdirSync("studio/dist/assets")
  .filter((n) => n.endsWith(".js"))
  .map((name) => ({
    name,
    bytes: fs.statSync(`studio/dist/assets/${name}`).size,
    gzipBytes: gzipSync(fs.readFileSync(`studio/dist/assets/${name}`)).length,
  }));
fs.writeFileSync(
  `${out}/results${process.env.WHEREPROFIT_SKIP_MATRIX ? "-smoke" : ""}.json`,
  JSON.stringify(result, null, 2),
);
console.log(
  JSON.stringify(
    {
      passed: result.passed,
      matrix: result.matrix.length,
      checks: result.checks.length,
      accessibility: result.accessibility.length,
      performance: result.performance,
      errors: result.errors,
    },
    null,
    2,
  ),
);
process.exitCode = result.passed ? 0 : 1;
