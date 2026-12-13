import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFinancials, createGrowthScenarios, compareScenarios, compareActual,
  DEMO_BUSINESS, DEMO_ASSUMPTIONS } from '../src/domain/index.ts';
import type { BusinessInput, Result, Scenario } from '../src/domain/index.ts';

function value<T>(result: Result<T>): T {
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) throw new Error('Expected successful result');
  return result.value;
}
const base = (changes: Partial<BusinessInput> = {}): BusinessInput => ({
  ...DEMO_BUSINESS, tax: { ...DEMO_BUSINESS.tax }, ...changes,
});
const standard = () => value(createGrowthScenarios(base(), DEMO_ASSUMPTIONS));

test('три независимых сценария: +21 000 / +16 200 / +14 000 ₽', () => {
  const comparison = value(compareScenarios(base(), standard()));
  assert.deepEqual(comparison.scenarios.map(s => s.profitDeltaCents), [2_100_000, 1_620_000, 1_400_000]);
  assert.equal(comparison.largestPositiveEffectId, 'price');
  assert.equal(comparison.baseline.profitCents, 4_400_000);
  assert.equal(comparison.scenarios[1]?.input.averageCheckCents, 250_000);
  assert.equal(comparison.scenarios[2]?.input.orders, 140);
});

test('налоги пересчитываются: цена +19 740, объём +14 400, затраты +14 000 ₽', () => {
  const input = base({ tax: { base: 'revenue', rateBps: 600, minimumRevenueRateBps: 0, fixedTaxCents: 0 } });
  const scenarios = value(createGrowthScenarios(input, DEMO_ASSUMPTIONS));
  const result = value(compareScenarios(input, scenarios));
  assert.equal(result.baseline.profitCents, 2_300_000);
  assert.deepEqual(result.scenarios.map(s => s.profitDeltaCents), [1_974_000, 1_440_000, 1_400_000]);
});

test('сценарии не меняют исходные данные и не ссылаются друг на друга', () => {
  const input = base();
  const before = JSON.stringify(input);
  const scenarios = standard();
  const comparison = value(compareScenarios(input, scenarios));
  assert.equal(JSON.stringify(input), before);
  input.tax.fixedTaxCents = 999;
  comparison.scenarios[0]!.input.tax.fixedTaxCents = 888;
  assert.equal(comparison.scenarios[1]?.input.tax.fixedTaxCents, 0);
  assert.equal(scenarios[0]?.changes.orders, undefined);
});

test('нет положительного эффекта — лидер отсутствует', () => {
  const scenarios: Scenario[] = [
    { id: 'a', label: 'Без изменений', changes: {} },
    { id: 'b', label: 'Больше расходов', changes: { experimentCostCents: 1 } },
    { id: 'c', label: 'Меньше чек', changes: { averageCheckCents: 240_000 } },
  ];
  assert.equal(value(compareScenarios(base(), scenarios)).largestPositiveEffectId, null);
});

test('при равных эффектах сохраняется порядок, без выдуманной уверенности', () => {
  const scenarios = ['a', 'b', 'c'].map(id => ({ id, label: id, changes: { averageCheckCents: 260_000 } }));
  assert.equal(value(compareScenarios(base(), scenarios)).largestPositiveEffectId, 'a');
});

test('при нулевой и отрицательной базе процент роста не вычисляется', () => {
  for (const fixedCostsCents of [22_400_000, 30_000_000]) {
    const input = base({ fixedCostsCents });
    const result = value(compareScenarios(input, standard()));
    assert.ok(result.scenarios.every(s => s.profitDeltaRatio === null));
    assert.equal(result.scenarios[0]?.profitDeltaCents, 2_100_000);
  }
});

test('фабрика не скрывает превышение мощности', () => {
  const result = createGrowthScenarios(base(), { ...DEMO_ASSUMPTIONS, additionalOrders: 21 });
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.issues.some(i => i.code === 'capacity'));
});

test('неизвестная мощность допускается с предупреждением в результате', () => {
  const input = base({ capacity: null });
  const scenarios = value(createGrowthScenarios(input, { ...DEMO_ASSUMPTIONS, additionalOrders: 21 }));
  const comparison = value(compareScenarios(input, scenarios));
  assert.ok(comparison.scenarios[1]?.report.warnings.includes('unknown-capacity'));
});

test('нулевые допущения дают три сценария без эффекта', () => {
  const scenarios = value(createGrowthScenarios(base(), { priceIncreaseCents: 0, additionalOrders: 0,
    costReductionPerOrderCents: 0, campaignCostCents: 0 }));
  assert.deepEqual(value(compareScenarios(base(), scenarios)).scenarios.map(s => s.profitDeltaCents), [0, 0, 0]);
});

test('слишком большое снижение затрат отклоняется', () => {
  assert.equal(createGrowthScenarios(base(), { ...DEMO_ASSUMPTIONS, costReductionPerOrderCents: 90_001 }).ok, false);
});

test('неполные и отрицательные допущения отклоняются', () => {
  for (const assumptions of [null, {}, { ...DEMO_ASSUMPTIONS, campaignCostCents: -1 },
    { ...DEMO_ASSUMPTIONS, additionalOrders: 1.5 }, { ...DEMO_ASSUMPTIONS, extra: 1 }]) {
    assert.equal(createGrowthScenarios(base(), assumptions).ok, false);
  }
});

test('некорректная база отклоняется до генерации и сравнения', () => {
  assert.equal(createGrowthScenarios(null, DEMO_ASSUMPTIONS).ok, false);
  assert.equal(compareScenarios({}, standard()).ok, false);
});

test('проверяется число сценариев: минимум 3, максимум 10', () => {
  for (const scenarios of [null, [], standard().slice(0, 2), Array.from({ length: 11 }, (_, i) => ({
    id: `s${i}`, label: 'x', changes: {} }))]) assert.equal(compareScenarios(base(), scenarios).ok, false);
  assert.equal(compareScenarios(base(), Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, label: 'x', changes: {} }))).ok, true);
});

test('ошибочные метаданные, дубликаты и неподдерживаемые изменения отклоняются', () => {
  for (const invalid of [null, {}, { id: '1', label: 'x', changes: {} },
    { id: 'price', label: 'x', changes: {} }, { id: 'z', label: ' ', changes: {} },
    { id: 'z', label: 'x'.repeat(121), changes: {} }, { id: 'z', label: 'x', changes: [] },
    { id: 'z', label: 'x', changes: { tax: {} } }, { id: 'z', label: 'x', changes: {}, extra: 1 },
    { id: 'z', label: 'x', changes: { orders: undefined } }]) {
    const scenarios: unknown[] = standard(); scenarios[2] = invalid;
    assert.equal(compareScenarios(base(), scenarios).ok, false, JSON.stringify(invalid));
  }
});

test('переполнение итогов базы и сценария возвращает ошибку', () => {
  const huge = base({ orders: 1_000_000, capacity: null, averageCheckCents: 100_000_000_000 });
  assert.equal(compareScenarios(huge, standard()).ok, false);
  const scenarios = standard();
  scenarios[0]!.changes = { orders: 1_000_000, capacity: null, averageCheckCents: 100_000_000_000 };
  assert.equal(compareScenarios(base(), scenarios).ok, false);
});

test('бюджет кампании добавляется к существующему, не заменяет его', () => {
  const input = base({ experimentCostCents: 100_000 });
  const scenarios = value(createGrowthScenarios(input, DEMO_ASSUMPTIONS));
  assert.equal(scenarios[1]?.changes.experimentCostCents, 400_000);
  assert.equal(value(compareScenarios(input, scenarios)).scenarios[1]?.profitDeltaCents, 1_620_000);
});

test('переполнение разницы двух точных результатов обнаруживается', () => {
  const negative = base({ orders: 90_000, capacity: null, averageCheckCents: 0,
    variableCostPerOrderCents: 100_000_000_000, fixedCostsCents: 0 });
  const positive = { ...negative, averageCheckCents: 100_000_000_000, variableCostPerOrderCents: 0 };
  assert.equal(calculateFinancials(negative).ok, true);
  assert.equal(calculateFinancials(positive).ok, true);
  const scenarios = ['a', 'b', 'c'].map(id => ({ id, label: id, changes: {
    averageCheckCents: 100_000_000_000, variableCostPerOrderCents: 0 } }));
  const comparison = compareScenarios(negative, scenarios);
  assert.equal(comparison.ok, false);
  if (!comparison.ok) assert.equal(comparison.issues[0]?.code, 'overflow');
  const actual = compareActual(negative, positive);
  assert.equal(actual.ok, false);
  if (!actual.ok) assert.equal(actual.issues[0]?.code, 'overflow');
});

test('прогноз/факт: одинаковый период, фактические расходы и налоги пересчитаны', () => {
  const forecast = base({ orders: 152, experimentCostCents: 300_000,
    tax: { base: 'revenue', rateBps: 600, minimumRevenueRateBps: 0, fixedTaxCents: 0 } });
  const actual = { ...forecast, orders: 148 };
  const result = value(compareActual(forecast, actual));
  assert.equal(result.forecast.profitCents, 3_740_000);
  assert.equal(result.actual.profitCents, 3_160_000);
  assert.equal(result.profitDeviationCents, -580_000);
  assert.equal(result.profitDeviationRatio, -580_000 / 3_740_000);
});

test('неравные периоды не сравниваются', () => {
  const result = compareActual(base(), base({ periodDays: 7 }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.issues[0]?.code, 'period');
});

test('нулевой/отрицательный прогноз не создаёт бессмысленный процент', () => {
  for (const fixedCostsCents of [22_400_000, 30_000_000]) {
    const result = value(compareActual(base({ fixedCostsCents }), base()));
    assert.equal(result.profitDeviationRatio, null);
  }
});

test('некорректный и переполненный прогноз/факт отклоняются', () => {
  const huge = base({ orders: 1_000_000, capacity: null, averageCheckCents: 100_000_000_000 });
  assert.equal(compareActual(null, base()).ok, false);
  assert.equal(compareActual(base(), null).ok, false);
  assert.equal(compareActual(huge, base()).ok, false);
  assert.equal(compareActual(base(), huge).ok, false);
});

test('200 наборов: независимость сценариев и пересчёт разницы с базой', () => {
  for (let i = 0; i < 200; i++) {
    const input = base({ orders: i, capacity: i + 20, revenueFeeBps: i,
      tax: { base: 'positive-profit', rateBps: 1500, minimumRevenueRateBps: 100, fixedTaxCents: i } });
    const original = JSON.stringify(input);
    const comparison = value(compareScenarios(input, value(createGrowthScenarios(input, DEMO_ASSUMPTIONS))));
    const baseline = value(calculateFinancials(input));
    for (const scenario of comparison.scenarios) {
      assert.equal(scenario.profitDeltaCents, scenario.report.profitCents - baseline.profitCents);
      assert.equal(scenario.input.tax.rateBps, 1500);
    }
    assert.equal(JSON.stringify(input), original);
  }
});
