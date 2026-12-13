import type { FinancialReport } from "../../../src/domain/index.ts";
export interface PublicResult {
  format: "whereprofit-public";
  version: 1;
  shares: number[];
  state: "profit" | "loss" | "zero";
  change: "higher" | "lower" | "same" | null;
}
export function makePublicResult(
  r: FinancialReport,
  delta: number | null,
): PublicResult {
  const amounts = [
    r.variableCostsCents + r.revenueFeesCents,
    r.fixedCostsCents + r.additionalFixedCostsCents + r.experimentCostCents,
    r.totalTaxCents,
    Math.max(r.profitCents, 0),
  ];
  const total = amounts.reduce((a, b) => a + b, 0);
  const exact = amounts.map((n) => (total ? (n / total) * 20 : 0)),
    ticks = exact.map(Math.floor);
  let left = total ? 20 - ticks.reduce((a, b) => a + b, 0) : 0;
  for (const { i } of exact
    .map((n, i) => ({ i, f: n - ticks[i]! }))
    .sort((a, b) => b.f - a.f)) {
    if (left-- <= 0) break;
    ticks[i] = ticks[i]! + 1;
  }
  return {
    format: "whereprofit-public",
    version: 1,
    shares: ticks.map((n) => n * 5),
    state: r.profitCents < 0 ? "loss" : r.profitCents > 0 ? "profit" : "zero",
    change:
      delta === null
        ? null
        : delta > 0
          ? "higher"
          : delta < 0
            ? "lower"
            : "same",
  };
}
export function validatePublic(v: unknown): PublicResult {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error("Некорректная публичная карточка.");
  const r = v as Record<string, unknown>;
  const allowedState =
    typeof r.state === "string" && ["profit", "loss", "zero"].includes(r.state);
  const allowedChange =
    r.change === null ||
    (typeof r.change === "string" &&
      ["higher", "lower", "same"].includes(r.change));
  if (
    Object.keys(r).length !== 5 ||
    Object.keys(r).some(
      (k) => !["format", "version", "shares", "state", "change"].includes(k),
    ) ||
    r.format !== "whereprofit-public" ||
    r.version !== 1 ||
    !Array.isArray(r.shares) ||
    r.shares.length !== 4 ||
    r.shares.some(
      (v) => !Number.isInteger(v) || v < 0 || v > 100 || v % 5 !== 0,
    ) ||
    ![0, 100].includes(r.shares.reduce((a: number, b: number) => a + b, 0)) ||
    !allowedState ||
    !allowedChange
  )
    throw Error("Неизвестные или повреждённые данные публичной карточки.");
  return {
    format: "whereprofit-public",
    version: 1,
    shares: [...r.shares] as number[],
    state: r.state as PublicResult["state"],
    change: r.change as PublicResult["change"],
  };
}
export const PUBLIC_LABELS = [
  "Выполнение услуг",
  "Работа бизнеса",
  "Налоги и взносы",
  "Остаётся в бизнесе",
];
export const publicState = (r: PublicResult) =>
  ({
    profit: "Бизнес с положительной прибылью",
    loss: "Бизнес остаётся убыточным",
    zero: "Прибыль равна нулю",
  })[r.state];
export const publicChange = (r: PublicResult) =>
  r.change === null
    ? "Без сравнения с базой"
    : {
        higher: "Прибыль выше исходной",
        lower: "Прибыль ниже исходной",
        same: "Прибыль на уровне исходной",
      }[r.change];
export function shareFragment(r: PublicResult): string {
  return (
    "#share=" +
    btoa(JSON.stringify(validatePublic(r)))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "")
  );
}
export function parsePublicFragment(hash: string): PublicResult {
  if (!hash.startsWith("#share=") || hash.length > 2048)
    throw Error("Некорректная ссылка.");
  try {
    const raw = hash.slice(7).replaceAll("-", "+").replaceAll("_", "/");
    return validatePublic(
      JSON.parse(atob(raw.padEnd(Math.ceil(raw.length / 4) * 4, "="))),
    );
  } catch {
    throw Error("Ссылка повреждена или имеет неизвестный формат.");
  }
}
export function publicHtml(result: PublicResult): string {
  const r = validatePublic(result);
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Где прибыль? — обезличенный результат</title><style>body{margin:0;background:#0c1726;color:#f1f6fa;font:17px/1.8 Arial;padding:clamp(20px,7vw,80px)}main{max-width:760px;margin:auto}h1{font-size:clamp(34px,6vw,58px);letter-spacing:-2px;line-height:1.15}h2{font-size:25px}p,small{color:#b2c0cd}.row{margin:24px 0}.row strong{float:right;color:#a4dfd2}.bar{height:12px;background:#24374a;border-radius:20px;overflow:hidden}.bar i{display:block;height:100%;background:#a4dfd2}footer{margin-top:50px;border-top:1px solid #ffffff25;padding-top:20px}</style><main><p>Где прибыль?</p><h1>Путь денег.<br>Без личных цифр.</h1><h2>${publicState(r)}</h2><p>${publicChange(r)}</p>${PUBLIC_LABELS.map((label, i) => `<div class="row">${label}<strong>${r.shares[i]}%</strong><div class="bar"><i style="width:${r.shares[i]}%"></i></div></div>`).join("")}<small>Доли округлены с шагом 5%. При убытке 100% включает выручку и дефицит. Это относительная картина, без денежных сумм, имён и исходных показателей. Она не доказывает причинность и не гарантирует прибыль.</small><footer>Найди точки роста своего бизнеса.<br>От цифр к решениям. От решений к прибыли.</footer></main></html>`;
}
