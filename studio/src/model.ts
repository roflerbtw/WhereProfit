import { useMemo } from "react";
import { parseMoneyText } from "../../src/domain/index.ts";
import type { BusinessInput, Result } from "../../src/domain/index.ts";
import {
  analyzeGrowth,
  copyBusiness,
  DEMO_DRAFT,
  EMPTY_DRAFT,
} from "./application/growth.ts";
import type { GrowthId, GrowthDraft } from "./application/growth.ts";
import {
  createExperimentSnapshot,
  compareExperimentActual,
} from "./application/experiment.ts";
import type { ExperimentSnapshot } from "./application/experiment.ts";
import {
  DEMO,
  EMPTY_BUSINESS,
  freshDetails,
  hydrateRecord,
  draftFromRecord,
  upsertHistory,
} from "./application/session.ts";
import type {
  ExperimentRecord,
  PlanDetails,
  Screen,
  Theme,
  FormDraft,
} from "./application/session.ts";
import { useSavedSession } from "./useSavedSession.ts";
import type { FlowId } from "./geometry.ts";
import type { Currency } from "./currency.tsx";
export { money, deltaMoney, percentage } from "./format.ts";
export { DEMO, EMPTY_BUSINESS };
export type ScenarioId = "baseline" | GrowthId;
export const SCENARIOS = [
  {
    id: "price",
    name: "Средний чек",
    label: "Прибавка к среднему чеку",
    unit: "₽",
    max: 600,
    hint: "Учтите возможную потерю заказов и бюджет изменения цены.",
  },
  {
    id: "volume",
    name: "Заказы",
    label: "Дополнительные заказы",
    unit: "шт.",
    max: 20,
    hint: "Количество заказов ограничено указанной мощностью. Неизвестную мощность нужно подтвердить.",
  },
  {
    id: "cost",
    name: "Затраты",
    label: "Экономия на одном заказе",
    unit: "₽",
    max: 400,
    hint: "Проверьте качество, возвраты и затраты на переход.",
  },
] as const;
function value<T>(r: Result<T>): T {
  if (!r.ok) throw Error(r.issues.map((i) => i.message).join("; "));
  return r.value;
}
const runId = () =>
  globalThis.crypto?.randomUUID?.() ??
  "exp-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
export function useFinancialModel() {
  const persistence = useSavedSession(),
    s = persistence.session,
    update = persistence.update;
  const analysis = value(analyzeGrowth(s.base, s.values)),
    entry = analysis.entries.find((e) => e.id === s.scenario);
  const experiment = useMemo(
    () => (s.active ? hydrateRecord(s.active) : null),
    [
      s.active?.runId,
      s.active?.baseline,
      s.active?.parameters,
      s.active?.createdAt,
      s.active?.id,
    ],
  );
  function commitActual(input: BusinessInput) {
    if (!experiment || !s.active)
      return {
        ok: false as const,
        issues: [
          {
            path: "experiment",
            code: "invalid" as const,
            message: "Сначала создайте план.",
          },
        ],
      };
    const result = compareExperimentActual(experiment, input);
    if (!result.ok) return result;
    const active = { ...s.active, actual: copyBusiness(input) };
    let history: ExperimentRecord[];
    try {
      history = upsertHistory(s.history, active);
    } catch (error) {
      return {
        ok: false as const,
        issues: [
          {
            path: "history",
            code: "invalid" as const,
            message:
              error instanceof Error ? error.message : "История заполнена.",
          },
        ],
      };
    }
    update((prev) => ({
      ...prev,
      active,
      history,
      drafts: { ...prev.drafts, actual: null },
    }));
    return result;
  }
  return {
    currency: s.currency,
    changeCurrency: (currency: Currency) => update((p) => ({
      ...p, currency, base: copyBusiness(EMPTY_BUSINESS), hasBusiness: false,
      demo: false, scenario: "baseline", values: { ...EMPTY_DRAFT }, active: null,
      drafts: { baseline: null, actual: null }, screen: "inputs",
    })),
    base: s.base,
    hasBusiness: s.hasBusiness,
    demo: s.demo,
    baseReport: analysis.baseline,
    scenario: s.scenario,
    setScenario: (scenario: ScenarioId) => update((p) => ({ ...p, scenario })),
    values: s.values,
    setValue: (key: keyof GrowthDraft, text: string) =>
      update((p) => ({ ...p, values: { ...p.values, [key]: text } })),
    selected: s.selected,
    setSelected: (selected: FlowId) => update((p) => ({ ...p, selected })),
    report: entry?.result?.report ?? analysis.baseline,
    delta: entry?.result?.profitDeltaCents ?? 0,
    error: s.scenario === "baseline" ? null : (entry?.error ?? null),
    scenarios: analysis.entries.flatMap((e) => (e.result ? [e.result] : [])),
    entries: analysis.entries,
    bestIds: analysis.bestIds,
    bestEffect: analysis.bestEffect,
    experiment,
    actual: s.active?.actual ?? null,
    planDetails: s.active?.details ?? freshDetails(),
    setPlanDetails: (fn: (old: PlanDetails) => PlanDetails) =>
      update((p) => {
        if (!p.active) return p;
        const active = { ...p.active, details: fn(p.active.details) };
        return {
          ...p,
          active,
          history: active.actual ? upsertHistory(p.history, active) : p.history,
        };
      }),
    actualComparison:
      experiment && s.active?.actual
        ? value(compareExperimentActual(experiment, s.active.actual))
        : null,
    createPlan: (id: GrowthId): Result<ExperimentSnapshot> => {
      const result = createExperimentSnapshot(
        s.base,
        analysis.entries.find((e) => e.id === id)!,
      );
      if (result.ok) {
        const active: ExperimentRecord = {
          currency: s.currency,
          runId: runId(),
          id,
          baseline: copyBusiness(s.base),
          parameters: { ...result.value.parameters },
          createdAt: result.value.createdAt,
          details: freshDetails(),
          actual: null,
          demo: s.demo,
        };
        update((p) => ({
          ...p,
          active,
          drafts: { ...p.drafts, actual: null },
        }));
      }
      return result;
    },
    submitActual: commitActual,
    demoActual: () => {
      if (experiment)
        return commitActual({
          ...copyBusiness(experiment.forecast),
          orders: Math.max(0, experiment.forecast.orders - 4),
          additionalFixedCostsCents:
            experiment.forecast.additionalFixedCostsCents + 100000,
        });
      return undefined;
    },
    apply: (input: BusinessInput) =>
      update((p) => ({
        ...p,
        base: copyBusiness(input),
        hasBusiness: true,
        demo: false,
        scenario: "baseline",
        values: { ...EMPTY_DRAFT },
        active: null,
        drafts: { baseline: null, actual: null },
      })),
    reset: () =>
      update((p) => ({
        ...p,
        base: copyBusiness(DEMO),
        hasBusiness: true,
        demo: true,
        scenario: "baseline",
        values: { ...DEMO_DRAFT },
        selected: "profit",
        active: null,
        drafts: { baseline: null, actual: null },
      })),
    startOwn: () =>
      update((p) => ({
        ...p,
        base: copyBusiness(EMPTY_BUSINESS),
        hasBusiness: false,
        demo: false,
        scenario: "baseline",
        values: { ...EMPTY_DRAFT },
        active: null,
        drafts: { baseline: null, actual: null },
      })),
    screen: s.screen,
    setScreen: (screen: Screen) => update((p) => ({ ...p, screen })),
    theme: s.theme,
    setTheme: (theme: Theme) => update((p) => ({ ...p, theme })),
    drafts: s.drafts,
    setDraft: (which: "baseline" | "actual", draft: FormDraft) =>
      update((p) => ({ ...p, drafts: { ...p.drafts, [which]: draft } })),
    history: s.history,
    session: s,
    persistence,
    openHistory: (id: string) => {
      const active = s.history.find((r) => r.runId === id);
      if (active)
        update((p) => ({
          ...p,
          base: copyBusiness(active.baseline),
          currency: active.currency,
          hasBusiness: true,
          demo: active.demo,
          scenario: "baseline",
          values: draftFromRecord(active),
          active,
          drafts: { baseline: null, actual: null },
          screen: "result",
        }));
    },
    deleteHistory: (id: string) =>
      update((p) => ({
        ...p,
        history: p.history.filter((r) => r.runId !== id),
        ...(p.active?.runId === id
          ? {
              active: null,
              drafts: { ...p.drafts, actual: null },
              screen: "history" as const,
            }
          : {}),
      })),
  };
}
export type FinancialModel = ReturnType<typeof useFinancialModel>;
export function sliderValue(id: string, text: string) {
  if (id === "volume") return /^\d+$/.test(text) ? Number(text) : 0;
  const r = parseMoneyText(text);
  return r.ok ? r.value / 100 : 0;
}
