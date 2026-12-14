import {
  calculateFinancials,
  compareScenarios,
  parseMoneyText,
  MAX_INPUT_MONEY_CENTS,
  MAX_ORDERS,
} from "../../../src/domain/index.ts";
import type {
  BusinessInput,
  Result,
  Scenario,
  ScenarioResult,
} from "../../../src/domain/index.ts";
import { safeCents } from "../../../src/domain/money.ts";

export type GrowthId = "price" | "volume" | "cost";
export interface GrowthDraft {
  price: string;
  volume: string;
  cost: string;
  campaign: string;
  priceBudget: string;
  costBudget: string;
  lostOrders: string;
}
export interface GrowthParameters {
  driver: number;
  budget: number;
  lostOrders: number;
}
export interface GrowthEntry {
  id: GrowthId;
  label: string;
  parameters: GrowthParameters | null;
  result: ScenarioResult | null;
  error: string | null;
  conditions: string[];
}
export const GROWTH_IDS: GrowthId[] = ["price", "volume", "cost"];
export const LABELS = {
  price: "Повысить средний чек",
  volume: "Привлечь дополнительные заказы",
  cost: "Снизить затраты на заказ",
};
export const EMPTY_DRAFT: GrowthDraft = {
  price: "0",
  volume: "0",
  cost: "0",
  campaign: "0",
  priceBudget: "0",
  costBudget: "0",
  lostOrders: "0",
};
export const DEMO_DRAFT: GrowthDraft = {
  ...EMPTY_DRAFT,
  price: "150",
  volume: "12",
  cost: "100",
  campaign: "3000",
};
export function copyBusiness(input: BusinessInput): BusinessInput {
  return { ...input, tax: { ...input.tax } };
}
function whole(text: string, max: number): number | null {
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) && n <= max ? n : null;
}
export function parseGrowthParameters(
  id: GrowthId,
  draft: GrowthDraft,
): Result<GrowthParameters> {
  const driver =
    id === "volume"
      ? whole(draft.volume, MAX_ORDERS)
      : parseMoneyText(draft[id]);
  const parsedDriver =
    typeof driver === "number" ? driver : driver?.ok ? driver.value : null;
  const budget = parseMoneyText(
    draft[
      id === "price"
        ? "priceBudget"
        : id === "volume"
          ? "campaign"
          : "costBudget"
    ],
  );
  const lost = id === "price" ? whole(draft.lostOrders, MAX_ORDERS) : 0;
  if (parsedDriver === null || !budget.ok || lost === null)
    return {
      ok: false,
      issues: [
        {
          path: id,
          code: "invalid",
          message:
            "Заполните допущения: суммы от 0 до 1 млрд единиц выбранной валюты с точностью до сотой доли, заказы — целое число от 0 до 1 000 000.",
        },
      ],
    };
  return {
    ok: true,
    value: { driver: parsedDriver, budget: budget.value, lostOrders: lost },
  };
}
export function trialInput(
  base: BusinessInput,
  id: GrowthId,
  p: GrowthParameters,
  driver = p.driver,
): BusinessInput {
  return {
    ...copyBusiness(base),
    experimentCostCents: base.experimentCostCents + p.budget,
    ...(id === "price"
      ? {
          averageCheckCents: base.averageCheckCents + driver,
          orders: base.orders - p.lostOrders,
        }
      : id === "volume"
        ? { orders: base.orders + driver }
        : {
            variableCostPerOrderCents: base.variableCostPerOrderCents - driver,
          }),
  };
}
export function growthConditions(
  base: BusinessInput,
  id: GrowthId,
  p: GrowthParameters,
): string[] {
  const common = [
    `Период сравнения — ${base.periodDays} дней; остальные статьи затрат и ставки сохраняются.`,
    `Дополнительные затраты эксперимента учитываются один раз за период.`,
  ];
  return id === "price"
    ? [
        `После изменения цены потеряно не более ${p.lostOrders} заказов.`,
        `Переменные затраты на заказ и качество услуги сохраняются.`,
        ...common,
      ]
    : id === "volume"
      ? [
          `Заказы действительно дополнительные, не перенесённые из другого периода.`,
          base.capacity === null
            ? "Мощность неизвестна: подтвердите, что сможете выполнить новые заказы."
            : `Мощность — ${base.capacity} заказов за период; расширение штата не заложено.`,
          `Стоимость привлечения и выполнения заказов не превышает введённую.`,
          ...common,
        ]
      : [
          `Количество заказов и средний чек сохраняются.`,
          `Экономия не ухудшает качество и не увеличивает возвраты.`,
          ...common,
        ];
}
/** Invalid candidates use neutral placeholders only inside the legacy batch API.
 * They are returned as result:null and excluded from every displayed ranking. */
export function analyzeGrowth(base: BusinessInput, draft: GrowthDraft) {
  const baseline = calculateFinancials(base);
  if (!baseline.ok) return baseline;
  const entries: GrowthEntry[] = GROWTH_IDS.map((id) => {
    const parsed = parseGrowthParameters(id, draft);
    if (!parsed.ok)
      return {
        id,
        label: LABELS[id],
        parameters: null,
        result: null,
        error: parsed.issues[0]?.message ?? "Проверьте допущения.",
        conditions: [],
      };
    const p = parsed.value;
    if (id === "price" && p.lostOrders > base.orders)
      return {
        id,
        label: LABELS[id],
        parameters: p,
        result: null,
        error: "Потеря заказов не может превышать их исходное количество.",
        conditions: [],
      };
    const report = calculateFinancials(trialInput(base, id, p));
    let error = report.ok
      ? null
      : (report.issues[0]?.message ?? "Проверьте допущения.");
    if (id === "cost" && p.driver > base.variableCostPerOrderCents)
      error = "Экономия не может превышать текущие затраты на заказ.";
    if (
      report.ok &&
      safeCents(
        BigInt(report.value.profitCents) - BigInt(baseline.value.profitCents),
      ) === null
    )
      error =
        "Разница результатов превышает точность расчёта. Уменьшите значения.";
    return {
      id,
      label: LABELS[id],
      parameters: p,
      result: null,
      error,
      conditions: growthConditions(base, id, p),
    };
  });
  const scenarios: Scenario[] = entries.map((e) => ({
    id: e.id,
    label: e.label,
    changes:
      e.error || !e.parameters
        ? {}
        : (() => {
            const {
              tax: _,
              periodDays: __,
              ...input
            } = trialInput(base, e.id, e.parameters);
            return input;
          })(),
  }));
  const comparison = compareScenarios(base, scenarios);
  if (!comparison.ok) return comparison;
  entries.forEach((entry, index) => {
    if (!entry.error) entry.result = comparison.value.scenarios[index] ?? null;
  });
  const bestEffect = Math.max(
    0,
    ...entries.map((e) => e.result?.profitDeltaCents ?? 0),
  );
  return {
    ok: true as const,
    value: {
      baseline: baseline.value,
      entries,
      bestIds: entries
        .filter(
          (e) => bestEffect > 0 && e.result?.profitDeltaCents === bestEffect,
        )
        .map((e) => e.id),
      bestEffect,
    },
  };
}

export type BreakEven =
  | {
      status: "reachable";
      driver: number;
      unit: "orders" | "cents";
      effectCents: number;
      evaluations: number;
    }
  | {
      status: "unreachable" | "unsupported";
      reason: string;
      evaluations: number;
    };
/** Exact minimum at the SAME baseline profit, including separate tax/fee rounding.
 * For revenue taxes, profit(x+10000)-profit(x) is a constant integer. Enumerate
 * residues and solve whole periods algebraically; never assume monotonicity of
 * adjacent rounded kopecks. All candidate profits still come from domain. */
export function findExperimentBreakEven(
  base: BusinessInput,
  id: GrowthId,
  p: GrowthParameters,
): BreakEven {
  if (!["none", "revenue"].includes(base.tax.base))
    return {
      status: "unsupported",
      reason: "Точный порог для этой налоговой модели пока не поддерживается.",
      evaluations: 0,
    };
  const baseline = calculateFinancials(base);
  if (!baseline.ok)
    return {
      status: "unreachable",
      reason: "Проверьте исходные данные.",
      evaluations: 0,
    };
  const budgetCheck = calculateFinancials(trialInput(base, id, p, 0));
  if (!budgetCheck.ok)
    return {
      status: "unreachable",
      reason: "Исходные допущения эксперимента некорректны.",
      evaluations: 1,
    };
  const orders = base.orders - p.lostOrders;
  const max =
    id === "price"
      ? Math.max(
          0,
          Math.min(
            MAX_INPUT_MONEY_CENTS - base.averageCheckCents,
            orders > 0
              ? Math.floor(Number.MAX_SAFE_INTEGER / orders) -
                  base.averageCheckCents
              : MAX_INPUT_MONEY_CENTS,
          ),
        )
      : id === "volume"
        ? Math.max(0, (base.capacity ?? MAX_ORDERS) - base.orders)
        : base.variableCostPerOrderCents;
  const rate = BigInt(
    10000 -
      base.revenueFeeBps -
      (base.tax.base === "revenue" ? base.tax.rateBps : 0),
  );
  const gain =
    id === "price"
      ? BigInt(orders) * rate
      : id === "volume"
        ? BigInt(base.averageCheckCents) * rate -
          BigInt(base.variableCostPerOrderCents) * 10000n
        : BigInt(base.orders) * 10000n;
  let best: number | null = null,
    effect = 0,
    evaluations = 0;
  const evaluate = (x: number) => {
    evaluations++;
    const r = calculateFinancials(trialInput(base, id, p, x));
    return r.ok
      ? BigInt(r.value.profitCents) - BigInt(baseline.value.profitCents)
      : null;
  };
  for (
    let residue = 0;
    residue <= Math.min(9999, max) && (best === null || residue < best);
    residue++
  ) {
    const delta = evaluate(residue);
    if (delta === null) break;
    let x = BigInt(residue);
    if (delta < 0n) {
      if (gain <= 0n) continue;
      const periods = (-delta + gain - 1n) / gain;
      x += periods * 10000n;
    }
    if (x > BigInt(max) || (best !== null && x >= BigInt(best))) continue;
    const candidate = Number(x),
      actual = candidate === residue ? delta : evaluate(candidate);
    if (actual !== null && actual >= 0n) {
      best = candidate;
      effect = Number(actual);
    }
  }
  if (best === null)
    return {
      status: "unreachable",
      reason:
        id === "volume" && base.capacity !== null
          ? "При этой марже, бюджете и доступной мощности исходная прибыль не достигается."
          : "При этих затратах и допущениях исходная прибыль в допустимых пределах не достигается.",
      evaluations,
    };
  return {
    status: "reachable",
    driver: best,
    unit: id === "volume" ? "orders" : "cents",
    effectCents: effect,
    evaluations,
  };
}
