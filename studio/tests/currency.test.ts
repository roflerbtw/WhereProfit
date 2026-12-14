import test from "node:test";
import assert from "node:assert/strict";
import { freshSession, freshDetails, DEMO, parseBackup, serializeSession } from "../src/application/session.ts";
import { money } from "../src/format.ts";
import { trialInput } from "../src/application/growth.ts";

function populated() {
  const s = freshSession("light");
  s.base = structuredClone(DEMO); s.hasBusiness = true; s.screen = "result";
  s.active = { currency: "RUB", runId: "currency-test", id: "price", baseline: structuredClone(DEMO), parameters: { driver: 15000, budget: 0, lostOrders: 0 }, createdAt: "2026-12-14T08:00:00.000Z", details: freshDetails(), actual: null, demo: false };
  s.active.actual = trialInput(s.base, "price", s.active.parameters);
  s.history = [structuredClone(s.active)]; return s;
}
test("v1 session and completed history migrate to RUB without losing data", () => {
  const current = populated(); const old = JSON.parse(serializeSession(current)); old.version = 1;
  delete old.session.currency; delete old.session.active.currency; delete old.session.history[0].currency;
  assert.deepEqual(parseBackup(JSON.stringify(old)), current);
});
test("six currencies round trip and keep cent amounts unchanged", () => {
  for (const currency of ["RUB", "USD", "EUR", "KZT", "CNY", "BYN"] as const) {
    const s = populated(); s.currency = currency; s.active!.currency = currency; s.history[0]!.currency = currency;
    assert.deepEqual(parseBackup(serializeSession(s)), s);
    assert.equal(s.base.averageCheckCents, DEMO.averageCheckCents);
    assert.equal(money(123456, currency), new Intl.NumberFormat("ru-RU", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(1234.56));
    assert.match(money(-1, currency), /0,01/);
  }
});
test("history may contain independent currencies; active plan cannot mix them", () => {
  const s = populated(); s.history.push({ ...structuredClone(s.active!), runId: "old-usd", currency: "USD" });
  assert.equal(parseBackup(serializeSession(s)).history[1]!.currency, "USD");
  s.currency = "EUR"; assert.throws(() => parseBackup(serializeSession(s)), /связь/);
});
test("unknown and missing v2 currency rejected; v1 cannot smuggle currency", () => {
  const raw = JSON.parse(serializeSession(populated())); raw.session.currency = "BTC";
  assert.throws(() => parseBackup(JSON.stringify(raw)));
  delete raw.session.currency; assert.throws(() => parseBackup(JSON.stringify(raw)));
  raw.version = 1; raw.session.currency = "USD"; assert.throws(() => parseBackup(JSON.stringify(raw)));
});
