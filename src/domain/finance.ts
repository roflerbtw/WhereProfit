import type { FinancialReport, Result } from './types.ts';
import { validateBusinessInput } from './validation.ts';
import { percentageCents, safeCents } from './money.ts';

export function calculateFinancials(value: unknown): Result<FinancialReport> {
  const validated = validateBusinessInput(value);
  if (!validated.ok) return validated;
  const input = validated.value;
  const revenue = BigInt(input.orders) * BigInt(input.averageCheckCents);
  const variableCosts = BigInt(input.orders) * BigInt(input.variableCostPerOrderCents);
  const fees = percentageCents(revenue, input.revenueFeeBps);
  const contribution = revenue - variableCosts - fees;
  const fixedCosts = BigInt(input.fixedCostsCents);
  const additional = BigInt(input.additionalFixedCostsCents);
  const experiment = BigInt(input.experimentCostCents);
  const preTaxProfit = contribution - fixedCosts - additional - experiment;
  let variableTax = 0n;
  if (input.tax.base === 'revenue') variableTax = percentageCents(revenue, input.tax.rateBps);
  if (input.tax.base === 'positive-profit') {
    const profitTax = percentageCents(preTaxProfit > 0n ? preTaxProfit : 0n, input.tax.rateBps);
    const minimumTax = percentageCents(revenue, input.tax.minimumRevenueRateBps);
    variableTax = profitTax > minimumTax ? profitTax : minimumTax;
  }
  const fixedTax = BigInt(input.tax.fixedTaxCents);
  const totalTax = variableTax + fixedTax;
  const totalCosts = variableCosts + fees + fixedCosts + additional + experiment + totalTax;
  const profit = revenue - totalCosts;
  const bigAmounts = {
    revenueCents: revenue, variableCostsCents: variableCosts, revenueFeesCents: fees,
    contributionCents: contribution, fixedCostsCents: fixedCosts,
    additionalFixedCostsCents: additional, experimentCostCents: experiment,
    preTaxProfitCents: preTaxProfit, variableTaxCents: variableTax, fixedTaxCents: fixedTax,
    totalTaxCents: totalTax, totalCostsCents: totalCosts, profitCents: profit,
  };
  const amounts = {} as Record<keyof typeof bigAmounts, number>;
  for (const key of Object.keys(bigAmounts) as (keyof typeof bigAmounts)[]) {
    const number = safeCents(bigAmounts[key]);
    if (number === null) return { ok: false, issues: [{ path: key, code: 'overflow',
      message: 'Результат превышает предел точного расчёта. Уменьшите значения.' }] };
    amounts[key] = number;
  }
  const warnings: FinancialReport['warnings'] = ['tax-model'];
  if (input.orders === 0) warnings.push('no-orders');
  if (input.capacity === null) warnings.push('unknown-capacity');
  if (contribution <= 0n) warnings.push('nonpositive-contribution');
  if (profit < 0n) warnings.push('loss');
  return { ok: true, value: {
    ...amounts,
    profitMargin: revenue === 0n ? null : amounts.profitCents / amounts.revenueCents,
    contributionMargin: revenue === 0n ? null : amounts.contributionCents / amounts.revenueCents,
    capacityUtilization: input.capacity === null || input.capacity === 0 ? null : input.orders / input.capacity,
    warnings,
  } };
}
