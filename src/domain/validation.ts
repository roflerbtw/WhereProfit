import type { BusinessInput, Issue, Result } from './types.ts';

export const MAX_INPUT_MONEY_CENTS = 100_000_000_000;
export const MAX_ORDERS = 1_000_000;
export const MAX_PERIOD_DAYS = 366;
export const INPUT_KEYS = [
  'periodDays', 'orders', 'capacity', 'averageCheckCents',
  'variableCostPerOrderCents', 'fixedCostsCents', 'additionalFixedCostsCents',
  'revenueFeeBps', 'experimentCostCents', 'tax',
] as const;
export const MONEY_KEYS = [
  'averageCheckCents', 'variableCostPerOrderCents', 'fixedCostsCents',
  'additionalFixedCostsCents', 'experimentCostCents',
] as const;
const TAX_KEYS = ['base', 'rateBps', 'minimumRevenueRateBps', 'fixedTaxCents'];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

export function integerIssue(value: unknown, path: string, max: number, min = 0): Issue | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    return { path, code: 'invalid', message: 'Укажите конечное целое число в допустимых единицах.' };
  }
  if (value < min || value > max) {
    return { path, code: 'range', message: `Допустимое значение: от ${min} до ${max}.` };
  }
  return null;
}

export function unknownKeys(value: Record<string, unknown>, keys: readonly string[], prefix = ''): Issue[] {
  return Object.keys(value).filter(key => !keys.includes(key)).map(key => ({
    path: `${prefix}${key}`, code: 'unknown-field', message: 'Неизвестное поле: проверьте формат данных.',
  }));
}

export function validateBusinessInput(value: unknown): Result<BusinessInput> {
  if (!isRecord(value)) return { ok: false, issues: [{ path: '', code: 'invalid', message: 'Ожидается объект показателей бизнеса.' }] };
  const issues: Issue[] = unknownKeys(value, INPUT_KEYS);
  const check = (v: unknown, path: string, max: number, min = 0) => {
    const issue = integerIssue(v, path, max, min);
    if (issue) issues.push(issue);
  };
  check(value.periodDays, 'periodDays', MAX_PERIOD_DAYS, 1);
  check(value.orders, 'orders', MAX_ORDERS);
  if (value.capacity !== null) check(value.capacity, 'capacity', MAX_ORDERS);
  for (const key of MONEY_KEYS) check(value[key], key, MAX_INPUT_MONEY_CENTS);
  check(value.revenueFeeBps, 'revenueFeeBps', 10_000);
  if (typeof value.capacity === 'number' && typeof value.orders === 'number' && value.orders > value.capacity) {
    issues.push({ path: 'capacity', code: 'capacity', message: 'Количество заказов превышает указанную мощность.' });
  }
  const tax = value.tax;
  if (!isRecord(tax)) issues.push({ path: 'tax', code: 'invalid', message: 'Укажите модель налоговых допущений.' });
  else {
    issues.push(...unknownKeys(tax, TAX_KEYS, 'tax.'));
    if (typeof tax.base !== 'string' || !['none', 'revenue', 'positive-profit'].includes(tax.base)) {
      issues.push({ path: 'tax.base', code: 'invalid', message: 'Неизвестная база расчёта налога.' });
    }
    check(tax.rateBps, 'tax.rateBps', 10_000);
    check(tax.minimumRevenueRateBps, 'tax.minimumRevenueRateBps', 10_000);
    check(tax.fixedTaxCents, 'tax.fixedTaxCents', MAX_INPUT_MONEY_CENTS);
    if (tax.base === 'none' && (tax.rateBps !== 0 || tax.minimumRevenueRateBps !== 0)) {
      issues.push({ path: 'tax', code: 'invalid', message: 'При отключённом процентном налоге ставки должны быть нулевыми.' });
    }
    if (tax.base === 'revenue' && tax.minimumRevenueRateBps !== 0) {
      issues.push({ path: 'tax.minimumRevenueRateBps', code: 'invalid', message: 'Минимальная ставка доступна только для модели положительной прибыли.' });
    }
  }
  if (issues.length) return { ok: false, issues };
  // Fresh allowlisted copies prevent a caller from changing the validated snapshot.
  const input = value as unknown as BusinessInput;
  return { ok: true, value: {
    periodDays: input.periodDays, orders: input.orders, capacity: input.capacity,
    averageCheckCents: input.averageCheckCents, variableCostPerOrderCents: input.variableCostPerOrderCents,
    fixedCostsCents: input.fixedCostsCents, additionalFixedCostsCents: input.additionalFixedCostsCents,
    revenueFeeBps: input.revenueFeeBps, experimentCostCents: input.experimentCostCents,
    tax: { base: input.tax.base, rateBps: input.tax.rateBps,
      minimumRevenueRateBps: input.tax.minimumRevenueRateBps, fixedTaxCents: input.tax.fixedTaxCents },
  } };
}
