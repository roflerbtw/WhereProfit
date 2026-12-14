export const money = (cents: number, currency = "RUB") =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(cents / 100);
export const deltaMoney = (cents: number) =>
  `${cents > 0 ? "+" : ""}${money(cents)}`;
export const percentage = (ratio: number) =>
  new Intl.NumberFormat("ru-RU", {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(ratio);
