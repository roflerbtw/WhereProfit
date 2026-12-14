import {toolEntry} from './qa-tools.mjs';
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import {
  freshSession,
  DEMO,
  STORAGE_KEY,
  serializeSession,
  parseBackup,
  freshDetails,
} from "../studio/src/application/session.ts";
import { DEMO_DRAFT, trialInput } from "../studio/src/application/growth.ts";
import { calculateFinancials } from "../src/domain/index.ts";
import {
  makePublicResult,
  shareFragment,
} from "../studio/src/application/public-result.ts";
const { chromium } = await import(
  pathToFileURL(toolEntry("playwright", "index.mjs", "WHEREPROFIT_PLAYWRIGHT_PATH")).href
);
const { preview } = await import(
  pathToFileURL(path.resolve("node_modules/vite/dist/node/index.js")).href
);
const out = process.env.WHEREPROFIT_REPORT_ROOT ?? "reports/qa/storage";
fs.mkdirSync(`${out}/screenshots`, { recursive: true });
fs.mkdirSync(`${out}/downloads`, { recursive: true });
const result = {
  startedAt: new Date().toISOString(),
  checks: [],
  matrix: [],
  accessibility: [],
  errors: [],
  externalRequests: [],
  browser: "",
  pdf: null,
};
const server = await preview({
  configFile: path.resolve("studio/vite.config.mjs"),
  preview: { host: "127.0.0.1", port: 5177, strictPort: true },
});
const url = "http://127.0.0.1:5177/";
const browser = await chromium.launch({ channel: "chrome", headless: true });
result.browser = browser.version();
function observe(page) {
  page.on("pageerror", (e) =>
    result.errors.push({ type: "pageerror", message: e.message }),
  );
  page.on("request", (req) => {
    if (
      /^https?:/.test(req.url()) &&
      new URL(req.url()).hostname !== "127.0.0.1"
    )
      result.externalRequests.push(req.url());
  });
}
async function check(name, callback) {
  try {
    await callback();
    result.checks.push({ name, passed: true });
    console.log("PASS " + name);
  } catch (error) {
    result.checks.push({ name, passed: false });
    result.errors.push({ name, message: error.stack });
    console.log("FAIL " + name + ": " + error.message);
  }
}
async function ready(page, screen) {
  await page.waitForFunction(
    (s) => document.documentElement.dataset.screen === s,
    screen,
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(260);
}
async function stored(page) {
  await page.waitForTimeout(280);
  const raw = await page.evaluate(
    (key) => localStorage.getItem(key),
    STORAGE_KEY,
  );
  assert.ok(raw);
  return parseBackup(raw);
}
const tool = (page, text) =>
  page
    .locator(".session-toolbar")
    .getByRole("button", { name: text, exact: true });
async function data(page) {
  await tool(page, "Данные и экспорт").click();
  await ready(page, "data");
}
async function download(page, name, action) {
  const pending = page.waitForEvent("download");
  await action();
  const d = await pending;
  await d.saveAs(`${out}/downloads/${name}`);
  return fs.readFileSync(`${out}/downloads/${name}`, "utf8");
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
  if (violations.length) result.errors.push({ name, violations });
}
function fixture(theme = "dark") {
  const s = freshSession(theme);
  s.base = structuredClone(DEMO);
  s.hasBusiness = true;
  s.demo = true;
  s.values = { ...DEMO_DRAFT };
  s.scenario = "price";
  s.screen = "result";
  const r = {
    runId: "fixture-record-1",
    id: "price",
    baseline: structuredClone(DEMO),
    parameters: { driver: 15000, budget: 0, lostOrders: 0 },
    createdAt: "2026-12-12T18:00:00.000Z",
    details: {
      ...freshDetails(),
      owner: "PRIVATE-OWNER-TEST",
      notes: 'PRIVATE-NOTES-<img src=x onerror="window.__privateAttack=1">',
    },
    actual: null,
    demo: true,
  };
  r.actual = trialInput(r.baseline, r.id, r.parameters);
  s.active = r;
  s.history = [structuredClone(r)];
  return s;
}
async function seed(page, session) {
  await page.goto(url);
  await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), {
    key: STORAGE_KEY,
    raw: serializeSession(session),
  });
  await page.reload();
  await ready(page, session.screen);
}
async function fresh() {
  const context = await browser.newContext({
    colorScheme: "dark",
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  observe(page);
  return { context, page };
}
try {
  await check("unfinished input survives immediate tab close", async () => {
    const { context, page } = await fresh();
    await page.goto(url);
    await ready(page, "start");
    await page.getByRole("button", { name: "Начать с моих цифр", exact: true }).click();
    await ready(page, "inputs");
    await page.locator("[name=orders]").fill("17");
    await page.locator("[name=averageCheckCents]").fill("123,");
    await page.close();
    const reopened = await context.newPage();
    observe(reopened);
    await reopened.goto(url);
    await ready(reopened, "inputs");
    assert.equal(await reopened.locator("[name=orders]").inputValue(), "17");
    assert.equal(await reopened.locator("[name=averageCheckCents]").inputValue(), "123,");
    assert.equal((await stored(reopened)).hasBusiness, false);
    await context.close();
  });
  let { context, page } = await fresh();
  await page.goto(url);
  await ready(page, "start");
  await check("fresh session has no fabricated financial values", async () =>
    assert.equal(await page.locator(".money-number").count(), 0),
  );
  await page
    .getByRole("button", { name: "Попробовать на примере", exact: true })
    .click();
  await ready(page, "flow");
  await page.locator(".header-tools .icon-button").first().click();
  await check("theme and diagnosis survive reload", async () => {
    await stored(page);
    await page.reload();
    await ready(page, "flow");
    assert.equal(
      await page.locator("html").getAttribute("data-theme"),
      "light",
    );
    assert.equal(
      await page.locator(".money-number").getAttribute("data-value"),
      "2300000",
    );
  });
  await page
    .getByRole("button", { name: "Сравнить гипотезы", exact: true })
    .click();
  await ready(page, "scenarios");
  await page.locator("#assumption").fill("300");
  await page.locator("[name=priceBudget]").fill("1000");
  await check("scenario and budget survive reload", async () => {
    await stored(page);
    await page.reload();
    await ready(page, "scenarios");
    assert.equal(await page.locator("#assumption").inputValue(), "300");
    assert.equal(await page.locator("[name=priceBudget]").inputValue(), "1000");
    assert.equal(
      await page.locator(".money-number").getAttribute("data-value"),
      "6148000",
    );
  });
  await page.locator(".create-plan-button").click();
  await ready(page, "experiment");
  await page.locator("[name=owner]").fill("PRIVATE-OWNER-TEST");
  await page.locator("[name=notes]").fill("PRIVATE-NOTES");
  await page.locator(".plan-steps input").first().check();
  await check(
    "plan, owner, checklist and frozen forecast survive reload",
    async () => {
      await stored(page);
      await page.reload();
      await ready(page, "experiment");
      assert.equal(
        await page.locator("[name=owner]").inputValue(),
        "PRIVATE-OWNER-TEST",
      );
      assert.equal(
        await page.locator(".plan-steps input").first().isChecked(),
        true,
      );
      assert.match(
        await page.locator(".experiment-summary").innerText(),
        /61.?480/,
      );
    },
  );
  await page
    .getByRole("button", { name: "Внести фактические показатели", exact: true })
    .click();
  await ready(page, "actual");
  await page.locator("[name=orders]").fill("136");
  await check(
    "unfinished actual form is restored without confirming facts",
    async () => {
      await stored(page);
      await page.reload();
      await ready(page, "actual");
      assert.equal(await page.locator("[name=orders]").inputValue(), "136");
      assert.equal(
        await page.locator(".confirmation input").isChecked(),
        false,
      );
    },
  );
  await page.locator(".input-context .quiet-button").click();
  await ready(page, "experiment");
  await page
    .getByRole("button", {
      name: "Показать вымышленные факты демо",
      exact: true,
    })
    .click();
  await ready(page, "result");
  await check(
    "completed experiment saved in history and restored",
    async () => {
      const s = await stored(page);
      assert.equal(s.history.length, 1);
      assert.ok(s.active.actual);
      await page.reload();
      await ready(page, "result");
      assert.equal((await stored(page)).history.length, 1);
    },
  );
  await data(page);
  let backup = "";
  await check("private export is valid and includes full session", async () => {
    backup = await download(page, "private-backup.json", () =>
      page
        .getByRole("button", { name: "Экспортировать все данные", exact: true })
        .click(),
    );
    const loaded = parseBackup(backup);
    assert.equal(loaded.history.length, 1);
    assert.equal(loaded.active.details.owner, "PRIVATE-OWNER-TEST");
  });
  await check(
    "public HTML excludes all private amounts, notes, names and scripts",
    async () => {
      const html = await download(page, "public-card.html", () =>
        page
          .getByRole("button", {
            name: "Скачать обезличенную карточку",
            exact: true,
          })
          .click(),
      );
      assert.doesNotMatch(
        html,
        /PRIVATE-OWNER|PRIVATE-NOTES|<script|onerror|https?:|file:/i,
      );
      assert.ok(!html.includes("61480"));
      assert.ok(html.includes("Где прибыль?"));
    },
  );
  let share = "";
  await check("share link contains only public schema", async () => {
    share = await page
      .getByRole("textbox", { name: "Обезличенная ссылка", exact: true })
      .inputValue();
    assert.ok(share.startsWith(url + "#share="));
    assert.doesNotMatch(share, /PRIVATE|61480|350000/);
  });
  await check(
    "public route does not read or change private storage",
    async () => {
      const before = await page.evaluate(
        (key) => localStorage.getItem(key),
        STORAGE_KEY,
      );
      const publicPage = await context.newPage();
      observe(publicPage);
      await publicPage.addInitScript((key) => {
        const original = Storage.prototype.getItem;
        window.__privateReads = 0;
        Storage.prototype.getItem = function (k) {
          if (k === key) window.__privateReads++;
          return original.call(this, k);
        };
      }, STORAGE_KEY);
      await publicPage.goto(share);
      await ready(publicPage, "public");
      assert.equal(await publicPage.evaluate(() => window.__privateReads), 0);
      assert.doesNotMatch(
        await publicPage.locator("body").innerText(),
        /PRIVATE-OWNER|PRIVATE-NOTES|61.?480/,
      );
      await publicPage.close();
      assert.equal(
        await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY),
        before,
      );
    },
  );
  await check("invalid import leaves current session untouched", async () => {
    const before = await stored(page);
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: "invalid.json",
        mimeType: "application/json",
        buffer: Buffer.from("{bad"),
      });
    assert.match(await page.locator(".transfer-notice").innerText(), /JSON/);
    assert.deepEqual((await stored(page)).history, before.history);
  });
  await check(
    "valid import requires confirmation and can be cancelled",
    async () => {
      const before = await stored(page);
      await page
        .locator("input[type=file]")
        .setInputFiles({
          name: "backup.json",
          mimeType: "application/json",
          buffer: Buffer.from(backup),
        });
      assert.equal(
        await page.locator(".confirmation-dialog[open]").evaluate((n) => n.open),
        true,
      );
      await page.getByRole("button", { name: "Отмена", exact: true }).click();
      assert.deepEqual((await stored(page)).history, before.history);
    },
  );
  await check("import replaces session only after confirmation", async () => {
    const imported = parseBackup(backup);
    imported.theme = "dark";
    imported.active.details.owner = "IMPORTED-OWNER";
    imported.history = [structuredClone(imported.active)];
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: "valid.json",
        mimeType: "application/json",
        buffer: Buffer.from(serializeSession(imported)),
      });
    await page
      .getByRole("button", { name: "Заменить данные", exact: true })
      .click();
    await ready(page, "data");
    assert.equal((await stored(page)).active.details.owner, "IMPORTED-OWNER");
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  });
  await check("reset cancel preserves all saved data", async () => {
    const before = await stored(page);
    await page
      .getByRole("button", {
        name: "Сбросить пользовательские данные",
        exact: true,
      })
      .click();
    assert.equal(
      await page.evaluate(() => document.activeElement?.textContent),
      "Отмена",
    );
    await page.getByRole("button", { name: "Отмена", exact: true }).click();
    assert.deepEqual((await stored(page)).history, before.history);
  });
  await check(
    "confirmed reset removes only this app key and remains empty after reload",
    async () => {
      await page.evaluate(() => localStorage.setItem("other-app-test", "keep"));
      await page
        .getByRole("button", {
          name: "Сбросить пользовательские данные",
          exact: true,
        })
        .click();
      await page
        .getByRole("button", { name: "Да, удалить данные", exact: true })
        .click();
      await ready(page, "start");
      assert.equal(
        await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY),
        null,
      );
      assert.equal(
        await page.evaluate(() => localStorage.getItem("other-app-test")),
        "keep",
      );
      await page.reload();
      await ready(page, "start");
      assert.equal(await page.locator(".money-number").count(), 0);
    },
  );
  await seed(page, fixture());
  await tool(page, "История (1)").click();
  await ready(page, "history");
  await check(
    "history notes are escaped; opening requires confirmation",
    async () => {
      assert.equal(
        await page.evaluate(() => window.__privateAttack),
        undefined,
      );
      await page
        .getByRole("button", { name: "Открыть результат", exact: true })
        .click();
      await page.getByRole("button", { name: "Отмена", exact: true }).click();
      assert.equal(
        await page.locator("html").getAttribute("data-screen"),
        "history",
      );
      await page
        .getByRole("button", { name: "Открыть результат", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Открыть эксперимент", exact: true })
        .click();
      await ready(page, "result");
      assert.equal(
        await page.locator(".money-number").getAttribute("data-value"),
        "4274000",
      );
    },
  );
  await tool(page, "История (1)").click();
  await ready(page, "history");
  await check(
    "history deletion requires confirmation and clears linked active plan",
    async () => {
      await page
        .getByRole("button", { name: "Удалить из истории", exact: true })
        .click();
      await page.getByRole("button", { name: "Отмена", exact: true }).click();
      assert.equal((await stored(page)).history.length, 1);
      await page
        .getByRole("button", { name: "Удалить из истории", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Удалить запись", exact: true })
        .click();
      await ready(page, "history");
      const s = await stored(page);
      assert.equal(s.history.length, 0);
      assert.equal(s.active, null);
    },
  );
  await seed(page, fixture());
  await data(page);
  await page
    .getByRole("button", { name: "Открыть отчёт для печати", exact: true })
    .click();
  await ready(page, "print");
  await check(
    "private print report includes actual data and creates PDF locally",
    async () => {
      assert.match(await page.locator(".print-report").innerText(), /42.?740/);
      assert.equal(
        await page.evaluate(() => window.__privateAttack),
        undefined,
      );
      const file = `${out}/downloads/WhereProfit-Demo-Report.pdf`;
      await page.pdf({
        path: file,
        format: "A4",
        printBackground: true,
        displayHeaderFooter: false,
      });
      const bytes = fs.readFileSync(file);
      assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
      assert.ok(bytes.length > 10000);
      result.pdf = {
        file,
        bytes: bytes.length,
        pages: [...bytes.toString("latin1").matchAll(/\/Type\s*\/Page\b/g)]
          .length,
      };
      await page.emulateMedia({ media: "print" });
      assert.equal(await page.locator(".app-header").isVisible(), false);
      await page.screenshot({ path: `${out}/screenshots/print-layout.png`, fullPage:true });
      await page.emulateMedia({ media: "screen" });
    },
  );
  await context.close();
  for (const raw of [
    "",
    "{broken",
    JSON.stringify({ format: "whereprofit-backup", version: 99 }),
  ]) {
    ({ context, page } = await fresh());
    await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw), {
      key: STORAGE_KEY,
      raw,
    });
    await page.goto(url);
    await ready(page, "start");
    await check(
      "damaged/future data is not overwritten automatically: " +
        raw.slice(0, 12),
      async () => {
        assert.equal(
          await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY),
          raw,
        );
        assert.match(
          await page.locator(".save-status").innerText(),
          /приостановлено/,
        );
        await data(page);
        assert.equal(
          await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY),
          raw,
        );
      },
    );
    await context.close();
  }
  ({ context, page } = await fresh());
  await page.addInitScript((key) => {
    const set = Storage.prototype.setItem;
    set.call(localStorage, key, "{broken");
  }, STORAGE_KEY);
  await page.goto(url);
  await ready(page, "start");
  await data(page);
  await check(
    "corrupt original can be downloaded and replacement is explicit",
    async () => {
      const raw = await download(page, "damaged-storage.json", () =>
        page
          .getByRole("button", {
            name: "Скачать исходное сохранение",
            exact: true,
          })
          .click(),
      );
      assert.equal(raw, "{broken");
      await page
        .getByRole("button", {
          name: "Сохранить текущую версию поверх",
          exact: true,
        })
        .click();
      await page
        .getByRole("button", { name: "Перезаписать сохранение", exact: true })
        .click();
      parseBackup(
        await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY),
      );
    },
  );
  await context.close();
  ({ context, page } = await fresh());
  const oldRaw = serializeSession(freshSession("dark"));
  await page.addInitScript(
    ({ key, raw }) => {
      Storage.prototype.setItem.call(localStorage, key, raw);
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === key)
          throw new DOMException("test quota", "QuotaExceededError");
        return original.call(this, k, v);
      };
    },
    { key: STORAGE_KEY, raw: oldRaw },
  );
  await page.goto(url);
  await ready(page, "start");
  await page
    .getByRole("button", { name: "Попробовать на примере", exact: true })
    .click();
  await ready(page, "flow");
  await check(
    "quota failure keeps live calculation and old saved copy",
    async () => {
      assert.match(
        await page.locator(".save-status").innerText(),
        /Не удалось сохранить/,
      );
      assert.equal(
        await page.locator(".money-number").getAttribute("data-value"),
        "2300000",
      );
      assert.equal(
        await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY),
        oldRaw,
      );
      await data(page);
      const raw = await download(page, "quota-backup.json", () =>
        page
          .getByRole("button", {
            name: "Экспортировать все данные",
            exact: true,
          })
          .click(),
      );
      assert.equal(parseBackup(raw).base.orders, 140);
    },
  );
  await context.close();
  ({ context, page } = await fresh());
  await page.addInitScript((key) => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k) {
      if (k === key) throw new DOMException("test access", "SecurityError");
      return original.call(this, k);
    };
  }, STORAGE_KEY);
  await page.goto(url);
  await ready(page, "start");
  await check("denied local storage does not crash app", async () => {
    assert.match(
      await page.locator(".save-status").innerText(),
      /не разрешает/,
    );
    await page
      .getByRole("button", { name: "Попробовать на примере", exact: true })
      .click();
    await ready(page, "flow");
    assert.equal(
      await page.locator(".money-number").getAttribute("data-value"),
      "2300000",
    );
  });
  await context.close();
  ({ context, page } = await fresh());
  await seed(page, fixture());
  const second = await context.newPage();
  observe(second);
  await second.goto(url);
  await ready(second, "result");
  await second.locator(".header-tools .icon-button").first().click();
  await stored(second);
  await check(
    "another tab pauses overwriting; explicit reload restores saved version",
    async () => {
      await page.waitForFunction(() =>
        document
          .querySelector(".save-status")
          ?.textContent?.includes("другой вкладке"),
      );
      await data(page);
      await page
        .getByRole("button", {
          name: "Загрузить сохранённую версию",
          exact: true,
        })
        .click();
      await page
        .getByRole("button", { name: "Загрузить сохранённую", exact: true })
        .click();
      await ready(page, "result");
      assert.equal(
        await page.locator("html").getAttribute("data-theme"),
        "light",
      );
    },
  );
  await context.close();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "whereprofit-p4-"));
  let persistent = await chromium.launchPersistentContext(profile, {
    channel: "chrome",
    headless: true,
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  let persistentPage = await persistent.newPage();
  observe(persistentPage);
  await seed(persistentPage, fixture("dark"));
  await data(persistentPage);
  await stored(persistentPage);
  await persistent.close();
  persistent = await chromium.launchPersistentContext(profile, {
    channel: "chrome",
    headless: true,
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  persistentPage = await persistent.newPage();
  observe(persistentPage);
  await persistentPage.goto(url);
  await ready(persistentPage, "data");
  await check(
    "closing and reopening the browser restores profile, history and theme",
    async () => {
      assert.equal(
        await persistentPage.locator("html").getAttribute("data-theme"),
        "dark",
      );
      assert.equal((await stored(persistentPage)).history.length, 1);
    },
  );
  await persistent.close();
  ({ context, page } = await fresh());
  await page.goto(pathToFileURL(path.resolve("WhereProfit-App.html")).href);
  await ready(page, "start");
  await page
    .getByRole("button", { name: "Попробовать на примере", exact: true })
    .click();
  await ready(page, "flow");
  await stored(page);
  await page.reload();
  await ready(page, "flow");
  await check(
    "standalone HTML retains state in tested Chrome file origin",
    async () =>
      assert.equal(
        await page.locator(".money-number").getAttribute("data-value"),
        "2300000",
      ),
  );
  await data(page);
  await check(
    "file origin does not expose a private Windows path in a share link",
    async () =>
      assert.equal(
        await page
          .getByRole("button", {
            name: "Скопировать обезличенную ссылку",
            exact: true,
          })
          .isEnabled(),
        false,
      ),
  );
  await context.close();
  for (const theme of ["dark", "light"]) {
    ({ context, page } = await fresh());
    for (const width of [320, 390, 768, 1024, 1440, 2560]) {
      await page.setViewportSize({ width, height: 1000 });
      await seed(page, fixture(theme));
      for (const screen of ["data", "history", "print", "public"]) {
        if (screen === "data") await data(page);
        else if (screen === "history") {
          await tool(page, "История (1)").click();
          await ready(page, "history");
        } else if (screen === "print") {
          await tool(page, "Печать / PDF").click();
          await ready(page, "print");
        } else {
          const r = calculateFinancials(DEMO);
          await page.goto(url + shareFragment(makePublicResult(r.value, 1)));
          await ready(page, "public");
          if (
            (await page.locator("html").getAttribute("data-theme")) !== theme
          ) {
            await page
              .getByRole("button", { name: "Сменить тему", exact: true })
              .click();
          }
        }
        const info = await page.evaluate(() => ({
          document: document.documentElement.scrollWidth,
          small: [...document.querySelectorAll("button,input,summary")]
            .filter((n) => n.getClientRects().length && !n.disabled)
            .map((n) => ({
              name: n.getAttribute("aria-label") || n.textContent,
              w: n.getBoundingClientRect().width,
              h: n.getBoundingClientRect().height,
            }))
            .filter((n) => n.w < 43.5 || n.h < 43.5),
        }));
        const passed = info.document <= width && !info.small.length;
        result.matrix.push({ theme, width, screen, passed, ...info });
        if (!passed) result.errors.push({ theme, width, screen, ...info });
        if ([390, 1440].includes(width)) {
          const name = `${theme}-${screen}-${width}`;
          await page.screenshot({
            path: `${out}/screenshots/${name}.png`,
            fullPage: true,
            animations: "disabled",
          });
          await axe(page, name);
        }
      }
    }
    await context.close();
  }
  if (result.externalRequests.length)
    result.errors.push({
      type: "external-network",
      requests: result.externalRequests,
    });
} catch (error) {
  result.errors.push({ type: "runner", message: error.stack });
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
result.finishedAt = new Date().toISOString();
result.passed = result.errors.length === 0;
fs.writeFileSync(`${out}/results.json`, JSON.stringify(result, null, 2));
console.log(
  JSON.stringify(
    {
      passed: result.passed,
      checks: result.checks.length,
      matrix: result.matrix.length,
      axe: result.accessibility.length,
      pdf: result.pdf,
      errors: result.errors,
    },
    null,
    2,
  ),
);
process.exitCode = result.passed ? 0 : 1;
