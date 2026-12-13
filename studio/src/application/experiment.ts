import {
  calculateFinancials,
  compareActual,
  validateBusinessInput,
} from "../../../src/domain/index.ts";
import type {
  BusinessInput,
  FinancialReport,
  Result,
} from "../../../src/domain/index.ts";
import { safeCents, positiveBaseRatio } from "../../../src/domain/money.ts";
import {
  copyBusiness,
  findExperimentBreakEven,
  trialInput,
  growthConditions,
} from "./growth.ts";
import type {
  GrowthEntry,
  GrowthId,
  GrowthParameters,
  BreakEven,
} from "./growth.ts";
export interface ExperimentSnapshot {
  id: GrowthId;
  label: string;
  baseline: BusinessInput;
  forecast: BusinessInput;
  baselineReport: FinancialReport;
  forecastReport: FinancialReport;
  parameters: GrowthParameters;
  conditions: string[];
  breakEven: BreakEven;
  createdAt: string;
}
export function createExperimentSnapshot(
  base: BusinessInput,
  entry: GrowthEntry,
): Result<ExperimentSnapshot> {
  const baseline = calculateFinancials(base);
  if (!baseline.ok) return baseline;
  if (!entry.result || entry.error || !entry.parameters)
    return {
      ok: false,
      issues: [
        {
          path: "scenario",
          code: "invalid",
          message: "Исправьте выбранную гипотезу перед созданием плана.",
        },
      ],
    };
  const forecast = validateBusinessInput(
    trialInput(base, entry.id, entry.parameters),
  );
  if (!forecast.ok) return forecast;
  const forecastReport = calculateFinancials(forecast.value);
  if (!forecastReport.ok) return forecastReport;
  return {
    ok: true,
    value: {
      id: entry.id,
      label: entry.label,
      baseline: copyBusiness(base),
      forecast: forecast.value,
      baselineReport: {
        ...baseline.value,
        warnings: [...baseline.value.warnings],
      },
      forecastReport: {
        ...forecastReport.value,
        warnings: [...forecastReport.value.warnings],
      },
      parameters: { ...entry.parameters },
      conditions: growthConditions(base, entry.id, entry.parameters),
      breakEven: findExperimentBreakEven(base, entry.id, entry.parameters),
      createdAt: new Date().toISOString(),
    },
  };
}
export function compareExperimentActual(
  experiment: ExperimentSnapshot,
  actual: unknown,
) {
  const comparison = compareActual(experiment.forecast, actual);
  if (!comparison.ok) return comparison;
  const delta = safeCents(
    BigInt(comparison.value.actual.profitCents) -
      BigInt(experiment.baselineReport.profitCents),
  );
  if (delta === null)
    return {
      ok: false as const,
      issues: [
        {
          path: "profitDelta",
          code: "overflow" as const,
          message: "Разница с исходной прибылью превышает точность расчёта.",
        },
      ],
    };
  return {
    ok: true as const,
    value: {
      ...comparison.value,
      baselineProfitDeltaCents: delta,
      baselineProfitDeltaRatio: positiveBaseRatio(
        delta,
        experiment.baselineReport.profitCents,
      ),
      metBaseline: delta >= 0,
      metForecast: comparison.value.profitDeviationCents >= 0,
    },
  };
}
export const PLAN_STEPS = {
  price: [
    [
      "Зафиксируйте предложение",
      "Выберите одну услугу или сегмент. Запишите прежнюю и новую цену.",
    ],
    [
      "Проверьте реакцию клиентов",
      "Отслеживайте число заказов, отказы и скидки; сравните с допущением о потере заказов.",
    ],
    [
      "Учтите все затраты",
      "Запишите расходы на запуск предложения, комиссии и налоги за весь период.",
    ],
    [
      "Сверьте полный результат",
      "Внесите фактические показатели за такой же период и сравните прибыль.",
    ],
  ],
  volume: [
    [
      "Подтвердите возможность выполнить заказы",
      "Проверьте свободные часы, расходники и нагрузку команды.",
    ],
    [
      "Запустите один канал привлечения",
      "Ограничьте расходы согласованным бюджетом; помечайте новые обращения.",
    ],
    [
      "Отделите прирост от переноса",
      "Считайте только дополнительные выполненные заказы, учитывайте затраты на каждый.",
    ],
    [
      "Сверьте полный результат",
      "Внесите все показатели периода, включая бюджет, налоги и дополнительные расходы.",
    ],
  ],
  cost: [
    [
      "Выберите конкретную статью экономии",
      "Запишите текущую и тестовую себестоимость одной услуги.",
    ],
    [
      "Проверьте качество на небольшой партии",
      "Отслеживайте возвраты, жалобы, время выполнения и повторные заказы.",
    ],
    [
      "Учтите цену изменения",
      "Включите обучение, настройку, доставку и расходники в бюджет теста.",
    ],
    [
      "Сверьте полный результат",
      "Проверьте, сохранились ли число заказов и средний чек; внесите полные фактические цифры.",
    ],
  ],
} as const;
export function experimentEndDate(
  start: string,
  periodDays: number,
): string | null {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(start) ||
    !Number.isInteger(periodDays) ||
    periodDays < 1 ||
    periodDays > 366
  )
    return null;
  const date = new Date(start + "T00:00:00Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== start
  )
    return null;
  date.setUTCDate(date.getUTCDate() + periodDays - 1);
  return date.toISOString().slice(0, 10);
}
