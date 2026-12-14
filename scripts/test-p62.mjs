import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { toolEntry } from "./qa-tools.mjs";
import { serveProduction } from "./audit-server.mjs";

const { chromium } = await import(
  pathToFileURL(
    toolEntry("playwright", "index.mjs", "WHEREPROFIT_PLAYWRIGHT_PATH"),
  )
);
const out = "reports/p62";
fs.mkdirSync(`${out}/screenshots`, { recursive: true });
const server = await serveProduction(5187);
const browser = await chromium.launch({
  headless: true,
  ...(process.env.WHEREPROFIT_CHROME_PATH
    ? { executablePath: process.env.WHEREPROFIT_CHROME_PATH }
    : { channel: "chrome" }),
});
const report = {
  startedAt: new Date().toISOString(),
  browser: browser.version(),
  checks: [],
  layouts: [],
  accessibility: [],
  unexpectedErrors: [],
  requests: [],
  faultInjection: [],
  core: [],
};
async function check(name, run) {
  try {
    await run();
    report.checks.push({ name, passed: true });
    console.log("PASS", name);
  } catch (error) {
    report.checks.push({ name, passed: false, error: error.stack });
    console.log("FAIL", name, error.message);
  }
}
const ready = (page, screen) =>
  page.waitForFunction(
    (s) => document.documentElement.dataset.screen === s,
    screen,
  );
async function layout(page, name) {
  const result = await page.evaluate(() => ({
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
    overflow: [
      ...document.querySelectorAll(
        "button,input,textarea,.plan-settings label",
      ),
    ]
      .filter(
        (e) =>
          e.getBoundingClientRect().right > innerWidth + 1 ||
          e.getBoundingClientRect().left < -1,
      )
      .map(
        (e) =>
          e.getAttribute("aria-label") || e.textContent.trim().slice(0, 60),
      ),
  }));
  report.layouts.push({ name, ...result });
  assert.ok(result.scroll <= result.width + 1, JSON.stringify(result));
  assert.deepEqual(result.overflow, []);
}
async function axe(page, name) {
  await page.evaluate(
    fs.readFileSync(
      toolEntry("axe-core", "axe.min.js", "WHEREPROFIT_AXE_PATH"),
      "utf8",
    ),
  );
  const violations = await page.evaluate(async () =>
    (
      await axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
      })
    ).violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  );
  report.accessibility.push({ name, violations });
  assert.deepEqual(violations, []);
}
try {
  for (const width of [320, 390, 1440])
    for (const theme of ["light", "dark"]) {
      const name = `${theme}-${width}`;
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        colorScheme: theme,
        reducedMotion: "reduce",
        ...(width < 600 ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      page.on("pageerror", (e) => report.unexpectedErrors.push(e.message));
      page.on("request", (r) => {
        if (/^https?:/.test(r.url()))
          report.requests.push({ name, url: r.url() });
      });
      await page.goto(server.url);
      await ready(page, "start");
      await check(
        `${name}: first visit guide, keyboard close and remembered preference`,
        async () => {
          assert.equal(await page.locator(".quick-guide").count(), 1);
          await layout(page, `${name}-guide`);
          await axe(page, `${name}-guide`);
          await page.screenshot({
            path: `${out}/screenshots/${name}-guide.png`,
            fullPage: true,
          });
          await page
            .getByRole("button", { name: "Понятно, продолжить", exact: true })
            .focus();
          await page.keyboard.press("Enter");
          await page.reload();
          await ready(page, "start");
          assert.equal(await page.locator(".quick-guide").count(), 0);
          await page
            .getByRole("button", { name: "Как пользоваться", exact: true })
            .click();
          assert.equal(await page.locator(".quick-guide").count(), 1);
          await page
            .getByRole("button", { name: "Понятно, продолжить", exact: true })
            .click();
        },
      );
      await check(
        `${name}: unavailable navigation guides to required input`,
        async () => {
          await page.locator(".app-header nav button").nth(1).click();
          await ready(page, "inputs");
          assert.match(
            await page.locator(".utility-hint").innerText(),
            /Сначала заполните/,
          );
          assert.equal(
            await page.locator(".app-header nav button:disabled").count(),
            0,
          );
          await layout(page, `${name}-inputs`);
        },
      );
      await page
        .getByRole("button", {
          name: "Открыть демо вместо своих цифр",
          exact: true,
        })
        .click();
      await ready(page, "flow");
      await check(`${name}: pause explains animation-only effect`, async () => {
        await page
          .getByRole("button", {
            name: "Почему анимации отключены",
            exact: true,
          })
          .click();
        assert.match(
          await page.locator(".utility-hint").innerText(),
          /Расчёты и сохранение продолжают/,
        );
        assert.equal(
          await page.locator("html").getAttribute("data-motion"),
          "off",
        );
      });
      await page.locator(".app-header nav button").nth(3).click();
      await ready(page, "scenarios");
      await check(
        `${name}: plan navigation explains prerequisites and creates plan`,
        async () => {
          assert.match(
            await page.locator(".utility-hint").innerText(),
            /Выберите гипотезу/,
          );
          await page.locator("#assumption").fill("150");
          await page.locator(".create-plan-button").click();
          await ready(page, "experiment");
          await layout(page, `${name}-plan`);
          await axe(page, `${name}-plan`);
        },
      );
      await check(
        `${name}: calendar touch target, date alignment, saved date`,
        async () => {
          const box = await page.locator(".calendar-button").boundingBox();
          const field = await page.locator("[name=startDate]").boundingBox();
          assert.ok(box.width >= 44 && box.height >= 44);
          assert.ok(Math.abs(box.y - field.y) < 1);
          assert.ok(box.x >= field.x + field.width);
          await page.locator(".calendar-button").click();
          await page.keyboard.press("Escape");
          await page.locator("[name=startDate]").fill("2026-12-14");
          await page.locator("[name=notes]").click();
          await page.reload();
          await ready(page, "experiment");
          assert.equal(
            await page.locator("[name=startDate]").inputValue(),
            "2026-12-14",
          );
          await page.screenshot({
            path: `${out}/screenshots/${name}-plan.png`,
            fullPage: true,
          });
        },
      );
      await check(
        `${name}: demo fact and comparison remain usable`,
        async () => {
          await page
            .getByRole("button", {
              name: "Показать вымышленные факты демо",
              exact: true,
            })
            .click();
          await ready(page, "result");
          assert.ok(
            await page.locator(".hero-result .money-number").isVisible(),
          );
        },
      );
      await check(
        `${name}: reset is discoverable, cancellation preserves session`,
        async () => {
          await page
            .getByRole("button", { name: "Сброс данных", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Отмена", exact: true })
            .click();
          assert.equal(
            await page.locator("html").getAttribute("data-screen"),
            "result",
          );
          await page
            .getByRole("button", { name: "Сброс данных", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Да, удалить данные", exact: true })
            .click();
          await ready(page, "start");
          assert.equal(
            await page
              .getByRole("button", { name: "История (0)", exact: true })
              .count(),
            1,
          );
        },
      );
      await context.close();
    }
  await check(
    "controlled JS/CSS request failure: standalone works, split shows recovery message",
    async () => {
      for (const variant of ["standalone", "split"]) {
        const context = await browser.newContext({ reducedMotion: "reduce" });
        const page = await context.newPage(),
          requests = [],
          aborted = [];
        page.on("request", (r) => {
          if (/^https?:/.test(r.url())) requests.push(r.url());
        });
        await page.route(/\.(js|css)(\?|$)/, (route) => {
          aborted.push(route.request().url());
          return route.abort("connectionclosed");
        });
        await page.goto(
          server.url + (variant === "split" ? "split/index.html" : ""),
        );
        if (variant === "standalone") {
          await ready(page, "start");
          await page
            .getByRole("button", { name: "Посмотреть демо", exact: true })
            .click();
          await ready(page, "flow");
          assert.equal(aborted.length, 0);
          assert.equal(requests.length, 1);
        } else {
          assert.ok(aborted.length > 0);
          assert.equal(
            await page.locator("[data-boot-state=loading]").count(),
            1,
          );
          assert.ok(
            await page
              .getByRole("link", { name: "Обновить страницу", exact: true })
              .isVisible(),
          );
        }
        report.faultInjection.push({
          variant,
          requests,
          deliberatelyAborted: aborted,
          realNetworkEvidence: false,
        });
        await context.close();
      }
    },
  );
  await check("standalone CSP hash and unchanged financial core", async () => {
    const html = fs.readFileSync("studio/dist/index.html", "utf8");
    const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
    assert.ok(scripts.length);
    for (const match of scripts)
      assert.ok(
        html.includes(
          "sha256-" + createHash("sha256").update(match[1]).digest("base64"),
        ),
      );
    assert.ok(!/<script[^>]+src=|<link[^>]+rel="stylesheet"/.test(html));
    for (const line of fs
      .readFileSync("tests/CORE-CHECKSUMS.txt", "utf8")
      .trim()
      .split(/\r?\n/)) {
      const [expected, file] = line.trim().split(/\s+/);
      const actual = createHash("sha256")
        .update(fs.readFileSync(file))
        .digest("hex");
      assert.equal(actual, expected.toLowerCase());
      report.core.push({ file, unchanged: true });
    }
  });
} finally {
  report.finishedAt = new Date().toISOString();
  report.passed =
    report.checks.every((c) => c.passed) &&
    report.unexpectedErrors.length === 0;
  fs.writeFileSync(
    `${out}/targeted-tests.json`,
    JSON.stringify(report, null, 2),
  );
  console.log(
    JSON.stringify({
      passed: report.passed,
      checks: report.checks.length,
      failures: report.checks.filter((c) => !c.passed).map((c) => c.name),
      errors: report.unexpectedErrors,
    }),
  );
  await browser.close();
  await server.close();
  if (!report.passed) process.exitCode = 1;
}
