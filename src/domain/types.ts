/** Money is an integer number of kopecks, rates are basis points: 100 = 1%. */
export type TaxBase = 'none' | 'revenue' | 'positive-profit';

/** A configurable planning model, not an implementation of a legal tax regime. */
export interface TaxModel {
  base: TaxBase;
  rateBps: number;
  minimumRevenueRateBps: number;
  fixedTaxCents: number;
}

export interface BusinessInput {
  periodDays: number;
  orders: number;
  /** null explicitly means unknown, not unlimited confirmed capacity. */
  capacity: number | null;
  averageCheckCents: number;
  variableCostPerOrderCents: number;
  fixedCostsCents: number;
  additionalFixedCostsCents: number;
  revenueFeeBps: number;
  experimentCostCents: number;
  tax: TaxModel;
}

export interface Issue {
  path: string;
  code: 'invalid' | 'range' | 'unknown-field' | 'capacity' | 'overflow' | 'period';
  message: string;
}

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; issues: Issue[] };

export interface FinancialReport {
  revenueCents: number;
  variableCostsCents: number;
  revenueFeesCents: number;
  contributionCents: number;
  fixedCostsCents: number;
  additionalFixedCostsCents: number;
  experimentCostCents: number;
  preTaxProfitCents: number;
  variableTaxCents: number;
  fixedTaxCents: number;
  totalTaxCents: number;
  totalCostsCents: number;
  profitCents: number;
  /** Dimensionless ratios, null when the denominator is zero. */
  profitMargin: number | null;
  contributionMargin: number | null;
  capacityUtilization: number | null;
  warnings: Array<'no-orders' | 'unknown-capacity' | 'nonpositive-contribution' | 'loss' | 'tax-model'>;
}

export type ScenarioChanges = Partial<Pick<BusinessInput,
  'orders' | 'capacity' | 'averageCheckCents' | 'variableCostPerOrderCents' |
  'fixedCostsCents' | 'additionalFixedCostsCents' | 'revenueFeeBps' | 'experimentCostCents'>>;

export interface Scenario {
  id: string;
  label: string;
  changes: ScenarioChanges;
}

export interface ScenarioResult {
  id: string;
  label: string;
  input: BusinessInput;
  report: FinancialReport;
  profitDeltaCents: number;
  profitDeltaRatio: number | null;
}

export interface ScenarioComparison {
  baseline: FinancialReport;
  /** Original order; no invented confidence or automatic business recommendation. */
  scenarios: ScenarioResult[];
  /** Maximum strictly positive financial effect, not a recommended action. */
  largestPositiveEffectId: string | null;
}

export interface GrowthAssumptions {
  priceIncreaseCents: number;
  additionalOrders: number;
  costReductionPerOrderCents: number;
  campaignCostCents: number;
}

export interface ActualComparison {
  forecast: FinancialReport;
  actual: FinancialReport;
  profitDeviationCents: number;
  profitDeviationRatio: number | null;
}
