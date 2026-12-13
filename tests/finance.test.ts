import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFinancials, validateBusinessInput, parseMoneyText, DEMO_BUSINESS,
  MAX_INPUT_MONEY_CENTS } from '../src/domain/index.ts';
import type { BusinessInput, Result } from '../src/domain/index.ts';

function value<T>(result: Result<T>): T {
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) throw new Error('Expected successful result');
  return result.value;
}
const base = (changes: Partial<BusinessInput> = {}): BusinessInput => ({
  ...DEMO_BUSINESS, tax: { ...DEMO_BUSINESS.tax }, ...changes,
});

test('ручной пример: 350 000 выручки, 306 000 расходов, 44 000 прибыли', () => {
  const report = value(calculateFinancials(base()));
  assert.equal(report.revenueCents, 35_000_000);
  assert.equal(report.variableCostsCents, 12_600_000);
  assert.equal(report.totalCostsCents, 30_600_000);
  assert.equal(report.profitCents, 4_400_000);
  assert.equal(report.contributionCents, 22_400_000);
  assert.equal(report.capacityUtilization, 0.875);
});

test('все дополнительные статьи учтены ровно один раз', () => {
  const report = value(calculateFinancials(base({
    additionalFixedCostsCents: 500_000, revenueFeeBps: 200, experimentCostCents: 300_000,
    tax: { base: 'revenue', rateBps: 600, minimumRevenueRateBps: 0, fixedTaxCents: 100_000 },
  })));
  assert.equal(report.revenueFeesCents, 700_000);
  assert.equal(report.preTaxProfitCents, 2_900_000);
  assert.equal(report.variableTaxCents, 2_100_000);
  assert.equal(report.totalTaxCents, 2_200_000);
  assert.equal(report.profitCents, 700_000);
  assert.equal(report.totalCostsCents, 34_300_000);
});

test('задаваемый налог с выручки действует даже при убытке', () => {
  const report = value(calculateFinancials(base({ fixedCostsCents: 30_000_000,
    tax: { base: 'revenue', rateBps: 600, minimumRevenueRateBps: 0, fixedTaxCents: 0 } })));
  assert.equal(report.profitCents, -9_700_000);
  assert.equal(report.totalTaxCents, 2_100_000);
  assert.ok(report.warnings.includes('loss'));
});

test('налог с положительной расчётной прибыли после расходов эксперимента', () => {
  const report = value(calculateFinancials(base({ experimentCostCents: 300_000,
    tax: { base: 'positive-profit', rateBps: 1500, minimumRevenueRateBps: 100, fixedTaxCents: 100_000 } })));
  assert.equal(report.preTaxProfitCents, 4_100_000);
  assert.equal(report.variableTaxCents, 615_000);
  assert.equal(report.totalTaxCents, 715_000);
  assert.equal(report.profitCents, 3_385_000);
});

test('при убытке налог с положительной прибыли равен нулю', () => {
  const report = value(calculateFinancials(base({ fixedCostsCents: 30_000_000,
    tax: { base: 'positive-profit', rateBps: 1500, minimumRevenueRateBps: 0, fixedTaxCents: 0 } })));
  assert.equal(report.variableTaxCents, 0);
  assert.equal(report.profitCents, -7_600_000);
});

test('минимальный налог с выручки применяется вместо меньшего налога с прибыли', () => {
  const report = value(calculateFinancials(base({ fixedCostsCents: 30_000_000,
    tax: { base: 'positive-profit', rateBps: 1500, minimumRevenueRateBps: 100, fixedTaxCents: 0 } })));
  assert.equal(report.variableTaxCents, 350_000);
  assert.equal(report.profitCents, -7_950_000);
});

test('фиксированный налог допускается при отключённой процентной части', () => {
  const report = value(calculateFinancials(base({ tax: { ...DEMO_BUSINESS.tax, fixedTaxCents: 12345 } })));
  assert.equal(report.totalTaxCents, 12345);
  assert.equal(report.profitCents, 4_387_655);
});

test('нулевая деятельность: прибыль 0, доли неопределены, NaN отсутствует', () => {
  const report = value(calculateFinancials(base({ orders: 0, capacity: 0, averageCheckCents: 0,
    variableCostPerOrderCents: 0, fixedCostsCents: 0 })));
  assert.equal(report.profitCents, 0);
  assert.equal(report.profitMargin, null);
  assert.equal(report.contributionMargin, null);
  assert.equal(report.capacityUtilization, null);
  assert.ok(report.warnings.includes('no-orders'));
});

test('без заказов постоянные расходы и фиксированные налоги сохраняются', () => {
  const report = value(calculateFinancials(base({ orders: 0,
    tax: { ...DEMO_BUSINESS.tax, fixedTaxCents: 10000 } })));
  assert.equal(report.profitCents, -18_010_000);
  assert.equal(report.totalCostsCents, 18_010_000);
});

test('бесплатные услуги могут приносить убыток', () => {
  const report = value(calculateFinancials(base({ averageCheckCents: 0 })));
  assert.equal(report.profitCents, -30_600_000);
  assert.equal(report.profitMargin, null);
});

test('неизвестная мощность помечена, загрузка не выдумывается', () => {
  const report = value(calculateFinancials(base({ capacity: null })));
  assert.equal(report.capacityUtilization, null);
  assert.ok(report.warnings.includes('unknown-capacity'));
});

test('отрицательная маржа не запрещается и не превращается в прибыль', () => {
  const report = value(calculateFinancials(base({ variableCostPerOrderCents: 300_000 })));
  assert.equal(report.contributionCents, -7_000_000);
  assert.equal(report.profitCents, -25_000_000);
  assert.ok(report.warnings.includes('nonpositive-contribution'));
});

test('проценты округляются по итогам периода, половина копейки вверх', () => {
  const report = value(calculateFinancials(base({ orders: 3, capacity: 3,
    averageCheckCents: 1, variableCostPerOrderCents: 0, fixedCostsCents: 0,
    revenueFeeBps: 5000,
    tax: { base: 'revenue', rateBps: 5000, minimumRevenueRateBps: 0, fixedTaxCents: 0 } })));
  assert.equal(report.revenueFeesCents, 2);
  assert.equal(report.variableTaxCents, 2);
  assert.equal(report.profitCents, -1);
});

test('допустимая ставка 100% и налоги сверх остатка не обрезаются', () => {
  const report = value(calculateFinancials(base({ revenueFeeBps: 10_000,
    tax: { base: 'revenue', rateBps: 10_000, minimumRevenueRateBps: 0, fixedTaxCents: 0 } })));
  assert.equal(report.revenueFeesCents, 35_000_000);
  assert.equal(report.totalTaxCents, 35_000_000);
  assert.equal(report.profitCents, -65_600_000);
});

for (const invalid of [-1, 0.5, NaN, Infinity, -Infinity, '140', '', null, undefined, true]) {
  test(`некорректное количество заказов: ${String(invalid)}`, () => {
    assert.equal(calculateFinancials({ ...base(), orders: invalid }).ok, false);
  });
}

test('отрицательные расходы и дробные копейки отклоняются с путём поля', () => {
  const result = calculateFinancials(base({ fixedCostsCents: -1, averageCheckCents: 0.1 }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.deepEqual(result.issues.map(i => i.path), ['averageCheckCents', 'fixedCostsCents']);
});

test('нулевая длительность, избыточная мощность, ставка сверх 100% отклоняются', () => {
  for (const changes of [{ periodDays: 0 }, { periodDays: 367 }, { capacity: 139 },
    { capacity: 1_000_001 }, { orders: 1_000_001, capacity: null }, { revenueFeeBps: 10001 },
    { averageCheckCents: MAX_INPUT_MONEY_CENTS + 1 }]) {
    assert.equal(calculateFinancials(base(changes)).ok, false);
  }
});

test('пустые, неполные и неожиданные структуры не принимаются', () => {
  for (const invalid of [null, [], 1, 'x', {}, new Date(), { ...base(), extra: 1 },
    { ...base(), tax: [] }, { ...base(), tax: { ...DEMO_BUSINESS.tax, extra: 1 } }]) {
    assert.equal(validateBusinessInput(invalid).ok, false);
  }
});

test('некорректные модели налога отклоняются', () => {
  for (const tax of [
    { ...DEMO_BUSINESS.tax, base: 'usn' }, { ...DEMO_BUSINESS.tax, base: { toString: null } },
    { ...DEMO_BUSINESS.tax, rateBps: 100 },
    { ...DEMO_BUSINESS.tax, minimumRevenueRateBps: 100 },
    { ...DEMO_BUSINESS.tax, base: 'revenue', minimumRevenueRateBps: 100 },
    { ...DEMO_BUSINESS.tax, rateBps: 10001 }, { ...DEMO_BUSINESS.tax, fixedTaxCents: -1 },
  ]) assert.equal(calculateFinancials({ ...base(), tax }).ok, false);
});

test('арифметическое переполнение обнаруживается до потери точности', () => {
  const result = calculateFinancials(base({ orders: 1_000_000, capacity: null,
    averageCheckCents: MAX_INPUT_MONEY_CENTS }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.issues[0]?.code, 'overflow');
});

test('крупные допустимые итоги остаются точными целыми', () => {
  const report = value(calculateFinancials(base({ orders: 10_000, capacity: null,
    averageCheckCents: MAX_INPUT_MONEY_CENTS, variableCostPerOrderCents: 0, fixedCostsCents: 0 })));
  assert.equal(report.revenueCents, 1_000_000_000_000_000);
  assert.equal(report.profitCents, report.revenueCents);
  assert.ok(Number.isSafeInteger(report.profitCents));
});

test('проверенный снимок не ссылается на изменяемый вход', () => {
  const input = base();
  const result = value(validateBusinessInput(input));
  input.tax.fixedTaxCents = 1;
  input.orders = 0;
  assert.equal(result.tax.fixedTaxCents, 0);
  assert.equal(result.orders, 140);
});

test('строковый ввод денег: точные копейки и русские разделители', () => {
  for (const [text, expected] of [['0', 0], ['0,01', 1], ['0.1', 10], ['1 234,56', 123456],
    ['1\u00a0234.56', 123456], ['1\u202f234', 123400], [' 2500 ', 250000],
    ['1000000000', 100_000_000_000]] as const) assert.equal(value(parseMoneyText(text)), expected);
});

test('ошибочный строковый ввод не приводится к нулю или округлённой сумме', () => {
  for (const text of ['', ' ', '-1', '+1', '1e3', 'NaN', 'Infinity', '12 34', '1,234.56',
    '0.001', '1.', '.1', '1000000000.01', '1'.repeat(1000), '001000000000', 123, null]) {
    assert.equal(parseMoneyText(text).ok, false, String(text));
  }
});

test('1000 детерминированных наборов: независимый баланс и налог с выручки', () => {
  let state = 123456789;
  const next = (max: number) => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state % max; };
  for (let i = 0; i < 1000; i++) {
    const orders = next(500);
    const input = base({ orders, capacity: orders + next(100), averageCheckCents: next(1_000_000),
      variableCostPerOrderCents: next(500_000), fixedCostsCents: next(50_000_000),
      additionalFixedCostsCents: next(1_000_000), experimentCostCents: next(1_000_000),
      revenueFeeBps: next(1000),
      tax: { base: 'revenue', rateBps: next(3000), minimumRevenueRateBps: 0, fixedTaxCents: next(100_000) } });
    const report = value(calculateFinancials(input));
    const revenue = orders * input.averageCheckCents;
    const expectedFees = Math.floor((revenue * input.revenueFeeBps + 5000) / 10000);
    const expectedTax = Math.floor((revenue * input.tax.rateBps + 5000) / 10000) + input.tax.fixedTaxCents;
    const expectedCosts = orders * input.variableCostPerOrderCents + input.fixedCostsCents
      + input.additionalFixedCostsCents + input.experimentCostCents + expectedFees + expectedTax;
    assert.equal(report.revenueCents, revenue);
    assert.equal(report.totalCostsCents, expectedCosts);
    assert.equal(report.profitCents, revenue - expectedCosts);
    assert.equal(report.revenueCents, report.totalCostsCents + report.profitCents);
    assert.ok(Object.values(report).every(v => typeof v !== 'number' || Number.isFinite(v)));
  }
});
