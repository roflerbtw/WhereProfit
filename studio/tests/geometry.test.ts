import { test } from "node:test";
import assert from "node:assert/strict";
import { flowGeometry, FLOW_SPAN } from "../src/geometry.ts";
import { calculateFinancials, DEMO_BUSINESS } from "../../src/domain/index.ts";
import type { BusinessInput } from "../../src/domain/types.ts";
function report(overrides: Partial<BusinessInput> = {}) {
  const result = calculateFinancials({ ...DEMO_BUSINESS, ...overrides });
  assert.ok(result.ok);
  return result.value;
}
function close(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
}
test("positive result: each band is proportional to actual cents, source and outlets balance", () => {
  const r = report(),
    g = flowGeometry(r);
  assert.equal(g.total, r.revenueCents);
  assert.equal(g.deficit, 0);
  close(g.revenueThickness, FLOW_SPAN);
  close(
    g.bands.reduce((a, b) => a + b.thickness, 0),
    FLOW_SPAN,
  );
  for (const b of g.bands) close(b.thickness / FLOW_SPAN, b.amount / g.total);
});
test("loss: deficit is a separate source, no invented positive profit", () => {
  const r = report({ fixedCostsCents: 50_000_000 }),
    g = flowGeometry(r);
  assert.equal(g.total, r.totalCostsCents);
  assert.equal(g.deficit, -r.profitCents);
  assert.equal(g.bands.find((b) => b.id === "profit")?.thickness, 0);
  close(g.revenueThickness + g.deficitThickness, FLOW_SPAN);
});
test("zero business has exactly zero flow, no NaN and no minimum-width exaggeration", () => {
  const g = flowGeometry(report({ orders: 0, fixedCostsCents: 0 }));
  assert.equal(g.total, 0);
  assert.equal(g.span, 0);
  for (const b of g.bands) {
    assert.equal(b.thickness, 0);
    assert.ok(!/NaN|Infinity/.test(b.path));
  }
});
test("expenses without sales are funded entirely by explicit deficit", () => {
  const g = flowGeometry(report({ orders: 0 }));
  assert.equal(g.revenueThickness, 0);
  close(g.deficitThickness, FLOW_SPAN);
});
test("one-cent category is not artificially widened", () => {
  const g = flowGeometry(
    report({ additionalFixedCostsCents: 1, fixedCostsCents: 0 }),
  );
  const b = g.bands.find((b) => b.id === "overhead")!;
  close(b.thickness, FLOW_SPAN / g.total);
  assert.ok(b.thickness < 0.001);
});
test("1000 deterministic valid financial inputs preserve balances and geometry", () => {
  let seed = 41;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  for (let i = 0; i < 1000; i++) {
    const r = report({
      orders: random() % 161,
      averageCheckCents: random() % 500001,
      variableCostPerOrderCents: random() % 250001,
      fixedCostsCents: random() % 40000001,
      additionalFixedCostsCents: random() % 1000001,
      revenueFeeBps: random() % 1001,
      experimentCostCents: random() % 1000001,
      tax: {
        base: "revenue",
        rateBps: random() % 2001,
        minimumRevenueRateBps: 0,
        fixedTaxCents: random() % 100001,
      },
    });
    const g = flowGeometry(r);
    assert.equal(g.total, Math.max(r.revenueCents, r.totalCostsCents));
    assert.equal(g.total, r.revenueCents + g.deficit);
    for (const b of g.bands) {
      close(b.thickness, (b.amount / g.total) * FLOW_SPAN);
      assert.ok(b.thickness >= 0 && !/NaN|Infinity/.test(b.path));
    }
    close(
      g.bands.reduce((a, b) => a + b.thickness, 0),
      FLOW_SPAN,
    );
    close(g.revenueThickness + g.deficitThickness, FLOW_SPAN);
  }
});
