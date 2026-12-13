import type { BusinessInput, GrowthAssumptions } from './types.ts';

/** Entirely fictional. Percentage taxes are disabled explicitly for the original example. */
export const DEMO_BUSINESS: BusinessInput = {
  periodDays: 30, orders: 140, capacity: 160,
  averageCheckCents: 250_000, variableCostPerOrderCents: 90_000,
  fixedCostsCents: 18_000_000, additionalFixedCostsCents: 0,
  revenueFeeBps: 0, experimentCostCents: 0,
  tax: { base: 'none', rateBps: 0, minimumRevenueRateBps: 0, fixedTaxCents: 0 },
};

export const DEMO_ASSUMPTIONS: GrowthAssumptions = {
  priceIncreaseCents: 15_000, additionalOrders: 12,
  costReductionPerOrderCents: 10_000, campaignCostCents: 300_000,
};
