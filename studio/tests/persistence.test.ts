import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateFinancials } from "../../src/domain/index.ts";
import {
  DEMO,
  freshSession,
  freshDetails,
  serializeSession,
  parseBackup,
  validateSession,
  hydrateRecord,
  upsertHistory,
  MAX_BACKUP_BYTES,
} from "../src/application/session.ts";
import type { ExperimentRecord } from "../src/application/session.ts";
import { copyBusiness, trialInput } from "../src/application/growth.ts";
import {
  makePublicResult,
  validatePublic,
  publicHtml,
  shareFragment,
  parsePublicFragment,
} from "../src/application/public-result.ts";
function sample() {
  const s = freshSession("dark");
  s.base = copyBusiness(DEMO);
  s.hasBusiness = true;
  s.demo = false;
  s.screen = "result";
  const r: ExperimentRecord = {
    currency: "RUB",
    runId: "test-record-1",
    id: "price",
    baseline: copyBusiness(DEMO),
    parameters: { driver: 15000, budget: 0, lostOrders: 0 },
    createdAt: "2026-12-12T18:00:00.000Z",
    details: {
      ...freshDetails(),
      owner: "Private Person",
      notes: "private-notes-<script>alert(1)</script>",
    },
    actual: null,
    demo: false,
  };
  r.actual = trialInput(r.baseline, r.id, r.parameters);
  s.active = r;
  s.history = [structuredClone(r)];
  return s;
}
test("empty versioned session round trips exactly", () => {
  const s = freshSession("light");
  assert.deepEqual(parseBackup(serializeSession(s)), s);
});
test("full snapshot, fact, owner and history survive backup", () => {
  const s = sample(),
    loaded = parseBackup(serializeSession(s));
  assert.deepEqual(loaded, s);
  assert.equal(
    hydrateRecord(loaded.active!).forecastReport.profitCents,
    4274000,
  );
});
test("financial report is recalculated from validated original numbers", () => {
  const s = sample();
  s.active!.parameters.driver = 30000;
  s.active!.actual = trialInput(s.base, "price", s.active!.parameters);
  s.history = [structuredClone(s.active!)];
  const loaded = parseBackup(serializeSession(s));
  assert.equal(
    hydrateRecord(loaded.active!).forecastReport.profitCents,
    6248000,
  );
});
test("forged stored profit/report is rejected instead of trusted", () => {
  const raw = JSON.parse(serializeSession(sample()));
  raw.session.active.forecastReport = { profitCents: 999999999 };
  assert.throws(() => parseBackup(JSON.stringify(raw)), /Некорректные данные/);
});
test("unknown version and unknown format are rejected", () => {
  for (const edit of [{ version: 3 }, { format: "some-other-app" }]) {
    const raw = { ...JSON.parse(serializeSession(sample())), ...edit };
    assert.throws(() => parseBackup(JSON.stringify(raw)), /Неизвестный формат/);
  }
});
test("malformed, null, arrays and missing properties are rejected", () => {
  for (const text of ["{", "null", "[]", "{}", "true"])
    assert.throws(() => parseBackup(text));
});
test("prototype pollution properties are rejected at every protected level", () => {
  for (const location of ["envelope", "session", "record"]) {
    const raw = JSON.parse(serializeSession(sample()));
    const value = JSON.parse('{"__proto__":{"polluted":true}}');
    Object.defineProperty(
      location === "envelope"
        ? raw
        : location === "session"
          ? raw.session
          : raw.session.active,
      "__proto__",
      { value: value.__proto__, enumerable: true },
    );
    assert.throws(() => parseBackup(JSON.stringify(raw)));
  }
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});
test("negative, fractional, unsafe and non-finite monetary values are rejected", () => {
  for (const n of [-1, 0.1, Number.MAX_SAFE_INTEGER + 1, Infinity]) {
    const raw = JSON.parse(serializeSession(sample()));
    raw.session.base.fixedCostsCents = n;
    assert.throws(() => parseBackup(JSON.stringify(raw)));
  }
});
test("unequal actual period and exceeding capacity rejected", () => {
  const a = sample();
  a.active!.actual!.periodDays = 29;
  a.history = [structuredClone(a.active!)];
  assert.throws(() => parseBackup(serializeSession(a)));
  const b = sample();
  b.active!.actual!.orders = 161;
  b.history = [structuredClone(b.active!)];
  assert.throws(() => parseBackup(serializeSession(b)));
});
test("edited live drafts can be incomplete without becoming trusted finance", () => {
  const s = sample();
  s.values.price = "-";
  s.values.campaign = "";
  const loaded = parseBackup(serializeSession(s));
  assert.equal(loaded.values.price, "-");
  assert.equal(
    hydrateRecord(loaded.active!).forecastReport.profitCents,
    4274000,
  );
});
test("private text is preserved verbatim as data and length is bounded", () => {
  const s = sample();
  const loaded = parseBackup(serializeSession(s));
  assert.equal(loaded.active!.details.notes, s.active!.details.notes);
  s.active!.details.notes = "x".repeat(1001);
  s.history = [structuredClone(s.active!)];
  assert.throws(() => parseBackup(serializeSession(s)));
});
test("form drafts must have known fields and bounded text", () => {
  const s = freshSession("light");
  s.drafts.baseline = { evil: "x" };
  assert.throws(() => parseBackup(serializeSession(s)));
});
test("invalid theme, screen and selection rejected", () => {
  for (const [key, val] of [
    ["theme", "neon"],
    ["screen", "run-script"],
    ["selected", "unknown"],
  ]) {
    const raw = JSON.parse(serializeSession(sample()));
    raw.session[key] = val;
    assert.throws(() => parseBackup(JSON.stringify(raw)));
  }
});
test("result without actual and active experiment without base rejected", () => {
  const a = sample();
  a.active!.actual = null;
  a.history = [];
  assert.throws(() => validateSession(a));
  const b = sample();
  b.hasBusiness = false;
  assert.throws(() => validateSession(b));
});
test("contradictory baseline or history cannot replace correct state", () => {
  const s = sample(),
    before = structuredClone(s),
    raw = JSON.parse(serializeSession(s));
  raw.session.active.baseline.orders = 139;
  assert.throws(() => parseBackup(JSON.stringify(raw)));
  assert.deepEqual(s, before);
  const mismatch = sample();
  mismatch.history[0]!.details.owner = "Other";
  assert.throws(() => parseBackup(serializeSession(mismatch)));
});
test("history unique IDs and complete actual required", () => {
  const s = sample();
  s.history.push(structuredClone(s.history[0]!));
  assert.throws(() => parseBackup(serializeSession(s)));
  const a = sample();
  a.history[0]!.actual = null;
  assert.throws(() => parseBackup(serializeSession(a)));
});
test("history updates existing result without duplication and never silently truncates", () => {
  const s = sample(),
    r = s.active!;
  assert.equal(
    upsertHistory(s.history, {
      ...r,
      details: { ...r.details, owner: "Edited" },
    }).length,
    1,
  );
  const full = Array.from({ length: 100 }, (_, i) => ({
    ...structuredClone(r),
    runId: "record-" + i,
  }));
  assert.throws(() => upsertHistory(full, r), /100/);
  assert.equal(full.length, 100);
});
test("large import rejected before parsing", () =>
  assert.throws(() => parseBackup(" ".repeat(MAX_BACKUP_BYTES + 1)), /2 МБ/));
test("history threshold remains explicit and is computed when requested", () => {
  const r = sample().active!;
  r.id = "volume";
  r.parameters = { driver: 12, budget: 300000, lostOrders: 0 };
  r.actual = trialInput(r.baseline, "volume", r.parameters);
  assert.equal(hydrateRecord(r, false).breakEven.status, "unsupported");
  const full = hydrateRecord(r);
  assert.equal(full.breakEven.status, "reachable");
  if (full.breakEven.status === "reachable")
    assert.equal(full.breakEven.driver, 3);
});
test("public card keeps only rounded shares and direction", () => {
  const r = calculateFinancials(DEMO);
  assert.ok(r.ok);
  const publicResult = makePublicResult(r.value, 1000);
  assert.deepEqual(Object.keys(publicResult), [
    "format",
    "version",
    "shares",
    "state",
    "change",
  ]);
  assert.equal(
    publicResult.shares.reduce((a, b) => a + b, 0),
    100,
  );
  assert.ok(publicResult.shares.every((v) => v % 5 === 0));
  assert.equal(publicResult.change, "higher");
});
test("public card zero/loss do not fabricate positive profit", () => {
  const zero = calculateFinancials({ ...DEMO, orders: 0, fixedCostsCents: 0 });
  assert.ok(zero.ok);
  assert.deepEqual(makePublicResult(zero.value, null).shares, [0, 0, 0, 0]);
  const loss = calculateFinancials({ ...DEMO, fixedCostsCents: 50000000 });
  assert.ok(loss.ok);
  const card = makePublicResult(loss.value, -1);
  assert.equal(card.state, "loss");
  assert.equal(card.shares[3], 0);
  assert.equal(card.change, "lower");
});
test("public link round trip and strict unknown fields", () => {
  const r = calculateFinancials(DEMO);
  assert.ok(r.ok);
  const card = makePublicResult(r.value, 1);
  assert.deepEqual(parsePublicFragment(shareFragment(card)), card);
  assert.throws(() => validatePublic({ ...card, owner: "Private Person" }));
  assert.throws(() => validatePublic({ ...card, state: ["profit"] }));
  assert.throws(() => validatePublic({ ...card, change: ["higher"] }));
});
test("malformed, oversized and future share rejected", () => {
  for (const hash of ["#share=%%%", "#share=" + "a".repeat(3000), "#other"])
    assert.throws(() => parsePublicFragment(hash));
  const r = calculateFinancials(DEMO);
  assert.ok(r.ok);
  assert.throws(() =>
    validatePublic({ ...makePublicResult(r.value, null), version: 2 }),
  );
});
test("public HTML has no script, request URL or private metadata", () => {
  const s = sample(),
    r = calculateFinancials(s.base);
  assert.ok(r.ok);
  const card = makePublicResult(r.value, 1);
  const html = publicHtml(card);
  for (const privateValue of [
    "Private Person",
    "private-notes",
    "350000",
    "23000",
    "2026-12-12",
  ])
    assert.ok(!html.includes(privateValue));
  assert.doesNotMatch(html, /<script|<iframe|onerror|https?:|file:/i);
  assert.ok(html.includes("Где прибыль?"));
});
test("1000 deterministic public proportions stay bounded and balanced", () => {
  for (let i = 0; i < 1000; i++) {
    const r = calculateFinancials({
      ...DEMO,
      orders: i % 161,
      fixedCostsCents: i * 100000,
    });
    assert.ok(r.ok);
    const p = validatePublic(makePublicResult(r.value, null));
    assert.ok([0, 100].includes(p.shares.reduce((a, b) => a + b, 0)));
    assert.ok(p.shares.every((v) => v >= 0 && v <= 100 && v % 5 === 0));
  }
});
