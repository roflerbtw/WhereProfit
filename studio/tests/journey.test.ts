import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calculateFinancials,
  DEMO_BUSINESS,
  compareActual,
} from "../../src/domain/index.ts";
import type { BusinessInput } from "../../src/domain/index.ts";
import {
  analyzeGrowth,
  DEMO_DRAFT,
  EMPTY_DRAFT,
  findExperimentBreakEven,
  trialInput,
  parseGrowthParameters,
} from "../src/application/growth.ts";
import type { GrowthId, GrowthParameters } from "../src/application/growth.ts";
import {
  createExperimentSnapshot,
  compareExperimentActual,
  experimentEndDate,
} from "../src/application/experiment.ts";
import { diagnoseBusiness } from "../src/application/diagnosis.ts";
const base: BusinessInput = {
  ...DEMO_BUSINESS,
  tax: { ...DEMO_BUSINESS.tax, base: "revenue", rateBps: 600 },
};
function growth(input = base, draft = DEMO_DRAFT) {
  const r = analyzeGrowth(input, draft);
  assert.ok(r.ok);
  return r.value;
}
function snapshot(id: GrowthId = "price", input = base, draft = DEMO_DRAFT) {
  const entry = growth(input, draft).entries.find((e) => e.id === id)!;
  const r = createExperimentSnapshot(input, entry);
  assert.ok(r.ok);
  return r.value;
}
function report(input: BusinessInput) {
  const r = calculateFinancials(input);
  assert.ok(r.ok);
  return r.value;
}
test("three demo scenarios: correct profits, independent budgets and leader", () => {
  const r = growth();
  assert.deepEqual(
    r.entries.map((e) => e.result?.report.profitCents),
    [4274000, 3740000, 3700000],
  );
  assert.deepEqual(r.bestIds, ["price"]);
  assert.equal(r.baseline.profitCents, 2300000);
});
test("invalid scenario does not prevent other valid hypotheses", () => {
  const r = growth(base, { ...DEMO_DRAFT, price: "-1" });
  assert.equal(r.entries[0]?.result, null);
  assert.equal(r.entries[1]?.result?.profitDeltaCents, 1440000);
  assert.deepEqual(r.bestIds, ["volume"]);
});
test("demand loss and individual budget are included once", () => {
  const r = growth(base, {
    ...DEMO_DRAFT,
    lostOrders: "5",
    priceBudget: "2000",
  });
  const p = report({
    ...base,
    orders: 135,
    averageCheckCents: 265000,
    experimentCostCents: 200000,
  });
  assert.equal(r.entries[0]?.result?.report.profitCents, p.profitCents);
  assert.equal(r.entries[1]?.result?.report.profitCents, 3740000);
});
test("capacity exceeded only invalidates volume; unknown capacity is explicit", () => {
  const r = growth({ ...base, capacity: 140 });
  assert.equal(r.entries[1]?.result, null);
  assert.ok(r.entries[0]?.result);
  const unknown = growth({ ...base, capacity: null });
  assert.match(unknown.entries[1]!.conditions.join(" "), /Мощность неизвестна/);
});
test("negative, empty, exponential, fractional counts and enormous values rejected", () => {
  for (const text of ["", "-1", "1e3", "1.1", "9007199254740992"])
    assert.equal(
      parseGrowthParameters("volume", { ...DEMO_DRAFT, volume: text }).ok,
      false,
    );
  for (const text of ["-1", "NaN", "Infinity", "1e4", "0,001", "1000000001"])
    assert.equal(
      parseGrowthParameters("price", { ...DEMO_DRAFT, price: text }).ok,
      false,
    );
});
test("all zero effects have no financial leader; ties are explicit", () => {
  assert.deepEqual(growth(base, EMPTY_DRAFT).bestIds, []);
  const r = growth(
    { ...base, tax: { ...base.tax, rateBps: 0 } },
    { ...EMPTY_DRAFT, price: "100", cost: "100" },
  );
  assert.deepEqual(r.bestIds, ["price", "cost"]);
});
test("no mutation of inputs or scenario draft", () => {
  const b = structuredClone(base),
    draft = { ...DEMO_DRAFT };
  analyzeGrowth(b, draft);
  assert.deepEqual(b, base);
  assert.deepEqual(draft, DEMO_DRAFT);
});
test("spending cap and excessive savings are rejected", () => {
  const r = growth(base, {
    ...DEMO_DRAFT,
    cost: "901",
    costBudget: "1000000000",
  });
  assert.equal(r.entries[2]?.result, null);
  assert.ok(r.entries[0]?.result);
});
test("break-even volume is 3 extra orders for 3000 ₽ budget, not the business profit threshold", () => {
  const e = snapshot("volume");
  assert.equal(e.breakEven.status, "reachable");
  if (e.breakEven.status === "reachable") {
    assert.equal(e.breakEven.driver, 3);
    assert.equal(e.breakEven.effectCents, 135000);
    assert.ok(
      report(trialInput(base, "volume", e.parameters, 2)).profitCents <
        e.baselineReport.profitCents,
    );
  }
});
test("price and cost thresholds at kopeck accuracy", () => {
  for (const id of ["price", "cost"] as GrowthId[]) {
    const e = snapshot(id, base, {
      ...DEMO_DRAFT,
      priceBudget: "3000",
      costBudget: "3000",
    });
    assert.equal(e.breakEven.status, "reachable");
    if (e.breakEven.status === "reachable") {
      const expected = id === "price" ? 2280 : 2143;
      assert.equal(e.breakEven.driver, expected);
      assert.ok(
        report(trialInput(base, id, e.parameters, expected - 1)).profitCents <
          e.baselineReport.profitCents,
      );
      assert.ok(
        report(trialInput(base, id, e.parameters, expected)).profitCents >=
          e.baselineReport.profitCents,
      );
    }
  }
});
test("loss-making base: reaching original loss is distinct from overall profitability", () => {
  const b = { ...base, fixedCostsCents: 40000000 };
  const e = snapshot("volume", b);
  assert.ok(e.forecastReport.profitCents < 0);
  assert.equal(e.breakEven.status, "reachable");
  if (e.breakEven.status === "reachable") assert.equal(e.breakEven.driver, 3);
});
test("zero orders, zero budgets and impossible thresholds", () => {
  const b = { ...base, orders: 0, fixedCostsCents: 0 };
  assert.equal(
    findExperimentBreakEven(b, "price", {
      driver: 100,
      budget: 100,
      lostOrders: 0,
    }).status,
    "unreachable",
  );
  const free = findExperimentBreakEven(b, "price", {
    driver: 100,
    budget: 0,
    lostOrders: 0,
  });
  assert.equal(free.status, "reachable");
  if (free.status === "reachable") assert.equal(free.driver, 0);
  assert.equal(
    findExperimentBreakEven({ ...base, capacity: 141 }, "volume", {
      driver: 1,
      budget: 300000,
      lostOrders: 0,
    }).status,
    "unreachable",
  );
});
test("zero/negative unit margin never creates a fictitious volume payback", () => {
  for (const check of [90000, 50000]) {
    const b = {
      ...base,
      averageCheckCents: check,
      tax: { ...base.tax, rateBps: 0 },
      capacity: null,
    };
    assert.equal(
      findExperimentBreakEven(b, "volume", {
        driver: 1,
        budget: 1,
        lostOrders: 0,
      }).status,
      "unreachable",
    );
  }
});
test("rounding makes adjacent profit non-monotone; exact solver handles the residues", () => {
  const b = {
    ...base,
    orders: 0,
    capacity: 20,
    averageCheckCents: 1,
    variableCostPerOrderCents: 0,
    fixedCostsCents: 0,
    revenueFeeBps: 5000,
    tax: { ...base.tax, rateBps: 5000 },
  };
  const p = { driver: 2, budget: 1, lostOrders: 0 };
  assert.ok(
    report(trialInput(b, "volume", p, 1)).profitCents <
      report(trialInput(b, "volume", p, 2)).profitCents,
  );
  assert.ok(
    report(trialInput(b, "volume", p, 3)).profitCents <
      report(trialInput(b, "volume", p, 2)).profitCents,
  );
  assert.equal(findExperimentBreakEven(b, "volume", p).status, "unreachable");
});
test("200 deterministic cases: solver agrees with brute-force on bounded intervals", () => {
  let seed = 33;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  for (let i = 0; i < 200; i++) {
    const b = {
      ...base,
      orders: 1 + (rnd() % 20),
      capacity: 40,
      averageCheckCents: 1 + (rnd() % 1000),
      variableCostPerOrderCents: rnd() % 501,
      fixedCostsCents: rnd() % 10000,
      revenueFeeBps: rnd() % 10001,
      tax: { ...base.tax, rateBps: rnd() % 10001 },
    };
    const id = (["price", "volume", "cost"] as GrowthId[])[i % 3]!;
    const p: GrowthParameters = {
      driver: 0,
      budget: rnd() % 501,
      lostOrders: id === "price" ? rnd() % (b.orders + 1) : 0,
    };
    const bound =
      id === "volume"
        ? 40 - b.orders
        : id === "cost"
          ? b.variableCostPerOrderCents
          : 400;
    let brute: number | null = null;
    const before = report(b).profitCents;
    for (let x = 0; x <= bound; x++) {
      if (report(trialInput(b, id, p, x)).profitCents >= before) {
        brute = x;
        break;
      }
    }
    const exact = findExperimentBreakEven(b, id, p);
    if (brute !== null) {
      assert.equal(exact.status, "reachable");
      if (exact.status === "reachable") assert.equal(exact.driver, brute);
    } else if (exact.status === "reachable") assert.ok(exact.driver > bound);
  }
});
test("non-revenue tax model is explicitly unsupported by the new threshold solver", () => {
  assert.equal(
    findExperimentBreakEven(
      { ...base, tax: { ...base.tax, base: "positive-profit" } },
      "price",
      { driver: 0, budget: 0, lostOrders: 0 },
    ).status,
    "unsupported",
  );
});
test("snapshot copies baseline, forecast, parameters and conditions", () => {
  const b = structuredClone(base),
    entry = growth(b).entries[0]!;
  const r = createExperimentSnapshot(b, entry);
  assert.ok(r.ok);
  b.tax.rateBps = 10000;
  b.orders = 0;
  entry.parameters!.driver = 0;
  entry.conditions[0] = "changed";
  entry.result!.input.orders = 0;
  assert.equal(r.value.baseline.orders, 140);
  assert.equal(r.value.baseline.tax.rateBps, 600);
  assert.equal(r.value.forecast.orders, 140);
  assert.equal(r.value.parameters.driver, 15000);
  assert.notEqual(r.value.conditions[0], "changed");
});
test("actual result compares both baseline and frozen forecast", () => {
  const e = snapshot();
  const a = { ...e.forecast, orders: 136, additionalFixedCostsCents: 100000 };
  const r = compareExperimentActual(e, a);
  assert.ok(r.ok);
  assert.equal(r.value.actual.profitCents, 3537600);
  assert.equal(r.value.profitDeviationCents, -736400);
  assert.equal(r.value.baselineProfitDeltaCents, 1237600);
  assert.equal(r.value.metBaseline, true);
  assert.equal(r.value.metForecast, false);
});
test("mismatched periods and bad actual values rejected by existing core", () => {
  const e = snapshot();
  assert.equal(
    compareExperimentActual(e, { ...e.forecast, periodDays: 29 }).ok,
    false,
  );
  assert.equal(
    compareExperimentActual(e, { ...e.forecast, orders: -1 }).ok,
    false,
  );
  assert.equal(
    compareActual(e.forecast, { ...e.forecast, averageCheckCents: NaN }).ok,
    false,
  );
});
test("zero/negative baseline does not produce invented relative percentages", () => {
  const b = { ...base, orders: 0, fixedCostsCents: 0 };
  const e = snapshot("volume", b, { ...DEMO_DRAFT, campaign: "0" });
  const r = compareExperimentActual(e, e.forecast);
  assert.ok(r.ok);
  assert.equal(r.value.baselineProfitDeltaRatio, null);
});
test("diagnosis distinguishes profitable, loss, zero and nonpositive contribution", () => {
  assert.match(diagnoseBusiness(base, report(base)).title, /прибыль/);
  const loss = { ...base, fixedCostsCents: 50000000 };
  assert.match(diagnoseBusiness(loss, report(loss)).title, /превышают/);
  const zero = { ...base, orders: 0, fixedCostsCents: 0 };
  assert.equal(diagnoseBusiness(zero, report(zero)).noActivity, true);
  const weak = { ...base, variableCostPerOrderCents: 300000 };
  assert.match(
    diagnoseBusiness(weak, report(weak)).priority,
    /увеличивать убыток/,
  );
});
test("calendar is inclusive, leap-safe and rejects malformed dates", () => {
  assert.equal(experimentEndDate("2026-12-12", 30), "2027-01-10");
  assert.equal(experimentEndDate("2028-02-28", 2), "2028-02-29");
  assert.equal(experimentEndDate("2026-02-30", 10), null);
  assert.equal(experimentEndDate("", 1), null);
  assert.equal(experimentEndDate("2026-12-12", 0), null);
});
test("diagnosis catches a negative contribution after revenue tax", () => {
  const b = {
    ...base,
    averageCheckCents: 10000,
    variableCostPerOrderCents: 9500,
    tax: { ...base.tax, rateBps: 1000 },
  };
  const r = report(b);
  assert.ok(r.contributionCents > 0);
  assert.match(diagnoseBusiness(b, r).priority, /увеличивать убыток/);
});
test("new snapshot recalculates from current baseline instead of a stale entry report", () => {
  const entry = growth().entries[0]!;
  const updated = { ...base, orders: 100 };
  const s = createExperimentSnapshot(updated, entry);
  assert.ok(s.ok);
  assert.equal(s.value.forecast.orders, 100);
  assert.equal(
    s.value.forecastReport.profitCents,
    report({ ...updated, averageCheckCents: 265000 }).profitCents,
  );
});
test("overflow of the combined experiment budget is rejected independently", () => {
  const b = { ...base, experimentCostCents: 100000000000 };
  const r = growth(b);
  assert.equal(r.entries[1]?.result, null);
  assert.ok(r.entries[0]?.result);
});
