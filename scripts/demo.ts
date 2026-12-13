import { calculateFinancials, compareScenarios, createGrowthScenarios, compareActual,
  DEMO_BUSINESS, DEMO_ASSUMPTIONS } from '../src/domain/index.ts';
import type { Result } from '../src/domain/index.ts';

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return result.value;
}

const scenarios = unwrap(createGrowthScenarios(DEMO_BUSINESS, DEMO_ASSUMPTIONS));
const comparison = unwrap(compareScenarios(DEMO_BUSINESS, scenarios));
const taxedBase = { ...DEMO_BUSINESS, tax: { ...DEMO_BUSINESS.tax, base: 'revenue' as const, rateBps: 600 } };
const taxedScenarios = unwrap(createGrowthScenarios(taxedBase, DEMO_ASSUMPTIONS));
const forecast = { ...taxedBase, orders: 152, experimentCostCents: 300_000 };
const actual = { ...forecast, orders: 148 };
console.log(JSON.stringify({
  units: 'kopecks; rates in basis points; fictional planning example, not a tax preset',
  original: comparison,
  withUserDefinedSixPercentRevenueTax: unwrap(compareScenarios(taxedBase, taxedScenarios)),
  forecastVsActual: unwrap(compareActual(forecast, actual)),
  current: unwrap(calculateFinancials(taxedBase)),
}, null, 2));
