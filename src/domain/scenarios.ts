import type { ActualComparison, GrowthAssumptions, Issue, Result,
  Scenario, ScenarioComparison, ScenarioResult } from './types.ts';
import { calculateFinancials } from './finance.ts';
import { positiveBaseRatio, safeCents } from './money.ts';
import { integerIssue, isRecord, MAX_INPUT_MONEY_CENTS, MAX_ORDERS,
  unknownKeys, validateBusinessInput } from './validation.ts';

const CHANGE_KEYS = ['orders', 'capacity', 'averageCheckCents', 'variableCostPerOrderCents',
  'fixedCostsCents', 'additionalFixedCostsCents', 'revenueFeeBps', 'experimentCostCents'];

function invalid(path: string, message: string): Result<never> {
  return { ok: false, issues: [{ path, code: 'invalid', message }] };
}

export function compareScenarios(baselineValue: unknown, scenarioValues: unknown): Result<ScenarioComparison> {
  const validated = validateBusinessInput(baselineValue);
  if (!validated.ok) return validated;
  const baseline = calculateFinancials(validated.value);
  if (!baseline.ok) return baseline;
  if (!Array.isArray(scenarioValues) || scenarioValues.length < 3 || scenarioValues.length > 10) {
    return invalid('scenarios', 'Для сравнения нужно от 3 до 10 независимых сценариев.');
  }
  const ids = new Set<string>();
  const scenarios: ScenarioResult[] = [];
  for (const [index, raw] of scenarioValues.entries()) {
    const path = `scenarios.${index}`;
    if (!isRecord(raw) || typeof raw.id !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(raw.id)
      || ids.has(raw.id) || typeof raw.label !== 'string' || raw.label.trim().length === 0 || raw.label.length > 120
      || !isRecord(raw.changes)) return invalid(path, 'Проверьте уникальный идентификатор, название и изменения сценария.');
    const unknown = [...unknownKeys(raw, ['id', 'label', 'changes'], `${path}.`),
      ...unknownKeys(raw.changes, CHANGE_KEYS, `${path}.changes.`)];
    if (unknown.length) return { ok: false, issues: unknown };
    ids.add(raw.id);
    const input = validateBusinessInput({ ...validated.value, ...raw.changes });
    if (!input.ok) return { ok: false, issues: input.issues.map(issue => ({ ...issue, path: `${path}.changes.${issue.path}` })) };
    const report = calculateFinancials(input.value);
    if (!report.ok) return report;
    const delta = safeCents(BigInt(report.value.profitCents) - BigInt(baseline.value.profitCents));
    if (delta === null) return { ok: false, issues: [{ path, code: 'overflow', message: 'Разница результатов превышает предел точности.' }] };
    scenarios.push({ id: raw.id, label: raw.label.trim(), input: input.value, report: report.value,
      profitDeltaCents: delta, profitDeltaRatio: positiveBaseRatio(delta, baseline.value.profitCents) });
  }
  let largest: ScenarioResult | undefined;
  for (const scenario of scenarios) {
    if (scenario.profitDeltaCents > 0 && (!largest || scenario.profitDeltaCents > largest.profitDeltaCents)) largest = scenario;
  }
  return { ok: true, value: { baseline: baseline.value, scenarios, largestPositiveEffectId: largest?.id ?? null } };
}

export function createGrowthScenarios(baselineValue: unknown, assumptionsValue: unknown): Result<Scenario[]> {
  const validated = validateBusinessInput(baselineValue);
  if (!validated.ok) return validated;
  if (!isRecord(assumptionsValue)) return invalid('assumptions', 'Укажите допущения для трёх сценариев.');
  const keys = ['priceIncreaseCents', 'additionalOrders', 'costReductionPerOrderCents', 'campaignCostCents'];
  const issues: Issue[] = unknownKeys(assumptionsValue, keys, 'assumptions.');
  for (const key of keys) {
    const issue = integerIssue(assumptionsValue[key], `assumptions.${key}`, key === 'additionalOrders' ? MAX_ORDERS : MAX_INPUT_MONEY_CENTS);
    if (issue) issues.push(issue);
  }
  if (issues.length) return { ok: false, issues };
  const base = validated.value;
  const assumptions = assumptionsValue as unknown as GrowthAssumptions;
  if (assumptions.costReductionPerOrderCents > base.variableCostPerOrderCents) {
    return invalid('assumptions.costReductionPerOrderCents', 'Снижение затрат не может превышать текущие затраты на заказ.');
  }
  const scenarios: Scenario[] = [
    { id: 'price', label: 'Изменить средний чек', changes: { averageCheckCents: base.averageCheckCents + assumptions.priceIncreaseCents } },
    { id: 'volume', label: 'Заполнить свободные места', changes: {
      orders: base.orders + assumptions.additionalOrders,
      experimentCostCents: base.experimentCostCents + assumptions.campaignCostCents } },
    { id: 'cost', label: 'Снизить переменные затраты', changes: {
      variableCostPerOrderCents: base.variableCostPerOrderCents - assumptions.costReductionPerOrderCents } },
  ];
  // The factory fails explicitly if growth exceeds capacity or input bounds; no hidden clipping.
  const comparison = compareScenarios(base, scenarios);
  return comparison.ok ? { ok: true, value: scenarios } : comparison;
}

/** Compare complete equal-duration snapshots. This does not establish causality. */
export function compareActual(forecastValue: unknown, actualValue: unknown): Result<ActualComparison> {
  const forecastInput = validateBusinessInput(forecastValue);
  if (!forecastInput.ok) return forecastInput;
  const actualInput = validateBusinessInput(actualValue);
  if (!actualInput.ok) return actualInput;
  if (forecastInput.value.periodDays !== actualInput.value.periodDays) {
    return { ok: false, issues: [{ path: 'periodDays', code: 'period', message: 'Сравнивайте периоды одинаковой длительности.' }] };
  }
  const forecast = calculateFinancials(forecastInput.value);
  if (!forecast.ok) return forecast;
  const actual = calculateFinancials(actualInput.value);
  if (!actual.ok) return actual;
  const delta = safeCents(BigInt(actual.value.profitCents) - BigInt(forecast.value.profitCents));
  if (delta === null) return { ok: false, issues: [{ path: 'profitDeviationCents', code: 'overflow', message: 'Разница результатов превышает предел точности.' }] };
  return { ok: true, value: { forecast: forecast.value, actual: actual.value,
    profitDeviationCents: delta, profitDeviationRatio: positiveBaseRatio(delta, forecast.value.profitCents) } };
}

export const SCENARIO_CONDITIONS = {
  price: 'Объём заказов и затраты сохраняются; изменение спроса нужно проверить отдельно.',
  volume: 'Заказы дополнительные, есть свободная мощность; бюджет кампании учтён в выбранном периоде.',
  cost: 'Объём и средний чек сохраняются; влияние на качество нужно проверить отдельно.',
} as const;

