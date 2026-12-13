import {
  calculateFinancials,
  validateBusinessInput,
  DEMO_BUSINESS,
  MAX_INPUT_MONEY_CENTS,
  MAX_ORDERS,
} from "../../../src/domain/index.ts";
import type { BusinessInput } from "../../../src/domain/index.ts";
import {
  analyzeGrowth,
  copyBusiness,
  EMPTY_DRAFT,
  trialInput,
  growthConditions,
  findExperimentBreakEven,
} from "./growth.ts";
import type { GrowthId, GrowthDraft, GrowthParameters } from "./growth.ts";
import type { ExperimentSnapshot } from "./experiment.ts";
import { compareExperimentActual } from "./experiment.ts";
export const STORAGE_KEY = "whereprofit.session.v1";
export const MAX_BACKUP_BYTES = 2_000_000;
export const MAX_HISTORY = 100;
export type Screen =
  | "start"
  | "inputs"
  | "flow"
  | "scenarios"
  | "experiment"
  | "actual"
  | "result"
  | "data"
  | "history"
  | "print";
export type Theme = "dark" | "light";
export interface PlanDetails {
  owner: string;
  startDate: string;
  checks: boolean[];
  notes: string;
}
export type FormDraft = Record<string, string>;
export interface ExperimentRecord {
  runId: string;
  id: GrowthId;
  baseline: BusinessInput;
  parameters: GrowthParameters;
  createdAt: string;
  details: PlanDetails;
  actual: BusinessInput | null;
  demo: boolean;
}
export interface Session {
  base: BusinessInput;
  hasBusiness: boolean;
  demo: boolean;
  scenario: "baseline" | GrowthId;
  values: GrowthDraft;
  selected: "variable" | "overhead" | "tax" | "profit";
  active: ExperimentRecord | null;
  history: ExperimentRecord[];
  drafts: { baseline: FormDraft | null; actual: FormDraft | null };
  screen: Screen;
  theme: Theme;
}
export const DEMO: BusinessInput = {
  ...DEMO_BUSINESS,
  tax: { ...DEMO_BUSINESS.tax, base: "revenue", rateBps: 600 },
};
export const EMPTY_BUSINESS: BusinessInput = {
  periodDays: 30,
  orders: 0,
  capacity: null,
  averageCheckCents: 0,
  variableCostPerOrderCents: 0,
  fixedCostsCents: 0,
  additionalFixedCostsCents: 0,
  revenueFeeBps: 0,
  experimentCostCents: 0,
  tax: {
    base: "revenue",
    rateBps: 0,
    minimumRevenueRateBps: 0,
    fixedTaxCents: 0,
  },
};
export const freshDetails = (): PlanDetails => ({
  owner: "",
  startDate: new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date()),
  checks: [false, false, false, false],
  notes: "",
});
export const freshSession = (theme: Theme): Session => ({
  base: copyBusiness(EMPTY_BUSINESS),
  hasBusiness: false,
  demo: false,
  scenario: "baseline",
  values: { ...EMPTY_DRAFT },
  selected: "profit",
  active: null,
  history: [],
  drafts: { baseline: null, actual: null },
  screen: "start",
  theme,
});
function bad(path: string): never {
  throw Error(`Некорректные данные: ${path}. Сессия не заменена.`);
}
function obj(
  v: unknown,
  keys: string[],
  path: string,
): Record<string, unknown> {
  if (
    !v ||
    typeof v !== "object" ||
    Array.isArray(v) ||
    Object.keys(v).some((k) => !keys.includes(k)) ||
    keys.some((k) => !Object.hasOwn(v, k))
  )
    bad(path);
  return v as Record<string, unknown>;
}
function str(v: unknown, max: number, path: string): string {
  if (typeof v !== "string" || v.length > max) bad(path);
  return v;
}
function bool(v: unknown, path: string): boolean {
  if (typeof v !== "boolean") bad(path);
  return v;
}
function choice<T extends string>(
  v: unknown,
  choices: readonly T[],
  path: string,
): T {
  if (typeof v !== "string" || !choices.includes(v as T)) bad(path);
  return v as T;
}
function count(v: unknown, max: number, path: string): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > max)
    bad(path);
  return v;
}
function business(v: unknown, path: string): BusinessInput {
  const checked = validateBusinessInput(v);
  if (!checked.ok || !calculateFinancials(checked.value).ok) bad(path);
  if (!["none", "revenue"].includes(checked.value.tax.base))
    bad(path + ".tax (модель не поддерживается интерфейсом)");
  return checked.value;
}
function iso(v: unknown, path: string): string {
  const text = str(v, 30, path);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(text) ||
    !Number.isFinite(Date.parse(text)) ||
    new Date(text).toISOString() !== text
  )
    bad(path);
  return text;
}
function details(v: unknown): PlanDetails {
  const d = obj(v, ["owner", "startDate", "checks", "notes"], "plan");
  const startDate = str(d.startDate, 10, "plan.startDate");
  if (startDate !== "") {
    const date = new Date(startDate + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
        !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== startDate ||
        startDate < "1900-01-01" || startDate > "2100-12-31") bad("plan.startDate");
  }
  if (!Array.isArray(d.checks) || d.checks.length !== 4) bad("plan.checks");
  return {
    owner: str(d.owner, 80, "plan.owner"),
    startDate,
    checks: d.checks.map((v) => bool(v, "plan.checks")),
    notes: str(d.notes, 1000, "plan.notes"),
  };
}
export function draftFromRecord(record: ExperimentRecord): GrowthDraft {
  return {
    ...EMPTY_DRAFT,
    [record.id]: String(
      record.id === "volume"
        ? record.parameters.driver
        : record.parameters.driver / 100,
    ),
    [record.id === "price"
      ? "priceBudget"
      : record.id === "volume"
        ? "campaign"
        : "costBudget"]: String(record.parameters.budget / 100),
    lostOrders: String(record.parameters.lostOrders),
  };
}
export function hydrateRecord(
  record: ExperimentRecord,
  withThreshold = true,
): ExperimentSnapshot {
  const forecast = trialInput(record.baseline, record.id, record.parameters);
  const baseline = calculateFinancials(record.baseline),
    report = calculateFinancials(forecast);
  if (!baseline.ok || !report.ok) bad("experiment");
  return {
    id: record.id,
    label: {
      price: "Повысить средний чек",
      volume: "Привлечь дополнительные заказы",
      cost: "Снизить затраты на заказ",
    }[record.id],
    baseline: copyBusiness(record.baseline),
    forecast,
    baselineReport: baseline.value,
    forecastReport: report.value,
    parameters: { ...record.parameters },
    conditions: growthConditions(record.baseline, record.id, record.parameters),
    createdAt: record.createdAt,
    breakEven: withThreshold
      ? findExperimentBreakEven(record.baseline, record.id, record.parameters)
      : {
          status: "unsupported",
          reason: "Порог рассчитывается при открытии плана.",
          evaluations: 0,
        },
  };
}
function record(v: unknown): ExperimentRecord {
  const r = obj(
    v,
    [
      "runId",
      "id",
      "baseline",
      "parameters",
      "createdAt",
      "details",
      "actual",
      "demo",
    ],
    "experiment",
  );
  const runId = str(r.runId, 80, "experiment.runId");
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(runId)) bad("experiment.runId");
  const id = choice(
      r.id,
      ["price", "volume", "cost"] as const,
      "experiment.id",
    ),
    base = business(r.baseline, "experiment.baseline");
  const p = obj(
    r.parameters,
    ["driver", "budget", "lostOrders"],
    "experiment.parameters",
  );
  const parameters = {
    driver: count(
      p.driver,
      id === "volume" ? MAX_ORDERS : MAX_INPUT_MONEY_CENTS,
      "experiment.driver",
    ),
    budget: count(p.budget, MAX_INPUT_MONEY_CENTS, "experiment.budget"),
    lostOrders: count(p.lostOrders, MAX_ORDERS, "experiment.lostOrders"),
  };
  if (id !== "price" && parameters.lostOrders !== 0)
    bad("experiment.lostOrders");
  const normalized: ExperimentRecord = {
    runId,
    id,
    baseline: base,
    parameters,
    createdAt: iso(r.createdAt, "experiment.createdAt"),
    details: details(r.details),
    actual: r.actual === null ? null : business(r.actual, "experiment.actual"),
    demo: bool(r.demo, "experiment.demo"),
  };
  const scenarios = analyzeGrowth(base, draftFromRecord(normalized));
  if (
    !scenarios.ok ||
    !scenarios.value.entries.find((e) => e.id === id)?.result
  )
    bad("experiment.parameters");
  if (
    normalized.actual &&
    !compareExperimentActual(
      hydrateRecord(normalized, false),
      normalized.actual,
    ).ok
  )
    bad("experiment.actual: период или точность");
  return normalized;
}
const FORM_KEYS = [
  "periodDays",
  "orders",
  "capacity",
  "averageCheckCents",
  "variableCostPerOrderCents",
  "fixedCostsCents",
  "additionalFixedCostsCents",
  "revenueFeeBps",
  "experimentCostCents",
  "taxRate",
  "fixedTax",
];
function formDraft(v: unknown): FormDraft | null {
  if (v === null) return null;
  const d = obj(v, FORM_KEYS, "draft");
  return Object.fromEntries(
    FORM_KEYS.map((k) => [k, str(d[k], 24, "draft." + k)]),
  );
}
export function validateSession(v: unknown): Session {
  const s = obj(
    v,
    [
      "base",
      "hasBusiness",
      "demo",
      "scenario",
      "values",
      "selected",
      "active",
      "history",
      "drafts",
      "screen",
      "theme",
    ],
    "session",
  );
  const d = obj(s.values, Object.keys(EMPTY_DRAFT), "session.values");
  const values = Object.fromEntries(
    Object.keys(EMPTY_DRAFT).map((k) => [k, str(d[k], 24, "values." + k)]),
  ) as unknown as GrowthDraft;
  const active = s.active === null ? null : record(s.active);
  if (!Array.isArray(s.history) || s.history.length > MAX_HISTORY)
    bad("history (максимум 100)");
  const history = s.history.map(record);
  if (
    history.some((r) => !r.actual) ||
    new Set(history.map((r) => r.runId)).size !== history.length
  )
    bad("history");
  if (active?.actual) {
    const saved = history.find((r) => r.runId === active.runId);
    if (!saved || JSON.stringify(saved) !== JSON.stringify(active))
      bad("связь истории и активного результата");
  }
  if (active && !active.actual && history.some((r) => r.runId === active.runId))
    bad("незавершённый эксперимент совпадает с записью истории");
  const drafts = obj(s.drafts, ["baseline", "actual"], "drafts");
  const session: Session = {
    base: business(s.base, "base"),
    hasBusiness: bool(s.hasBusiness, "hasBusiness"),
    demo: bool(s.demo, "demo"),
    scenario: choice(
      s.scenario,
      ["baseline", "price", "volume", "cost"] as const,
      "scenario",
    ),
    values,
    selected: choice(
      s.selected,
      ["variable", "overhead", "tax", "profit"] as const,
      "selected",
    ),
    active,
    history,
    drafts: {
      baseline: formDraft(drafts.baseline),
      actual: formDraft(drafts.actual),
    },
    screen: choice(
      s.screen,
      [
        "start",
        "inputs",
        "flow",
        "scenarios",
        "experiment",
        "actual",
        "result",
        "data",
        "history",
        "print",
      ] as const,
      "screen",
    ),
    theme: choice(s.theme, ["dark", "light"] as const, "theme"),
  };
  if (
    (["flow", "scenarios", "print"].includes(session.screen) &&
      !session.hasBusiness) ||
    (["experiment", "actual", "result"].includes(session.screen) && !active) ||
    (session.screen === "result" && !active?.actual) ||
    (!active && session.drafts.actual)
  )
    bad("screen");
  if (
    active &&
    (!session.hasBusiness ||
      session.demo !== active.demo ||
      JSON.stringify(session.base) !== JSON.stringify(active.baseline))
  )
    bad("связь исходной базы и эксперимента");
  return session;
}
export function serializeSession(session: Session): string {
  return JSON.stringify({
    format: "whereprofit-backup",
    version: 1,
    savedAt: new Date().toISOString(),
    session,
  });
}
export function parseBackup(text: string): Session {
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES)
    throw Error("Файл больше 2 МБ. Данные не изменены.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw Error("Файл не является корректным JSON. Данные не изменены.");
  }
  const envelope = obj(
    raw,
    ["format", "version", "savedAt", "session"],
    "файл",
  );
  if (envelope.format !== "whereprofit-backup" || envelope.version !== 1)
    throw Error(
      "Неизвестный формат или версия сохранения. Данные не изменены.",
    );
  iso(envelope.savedAt, "savedAt");
  return validateSession(envelope.session);
}
export function upsertHistory(
  history: ExperimentRecord[],
  active: ExperimentRecord,
): ExperimentRecord[] {
  if (!active.actual) return history;
  const exists = history.some((r) => r.runId === active.runId);
  if (!exists && history.length >= MAX_HISTORY)
    throw Error(
      "В истории уже 100 экспериментов. Экспортируйте копию и удалите ненужную запись.",
    );
  return exists
    ? history.map((r) => (r.runId === active.runId ? active : r))
    : [active, ...history];
}
