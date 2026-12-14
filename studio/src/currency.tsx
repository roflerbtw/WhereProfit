import { createContext, useContext } from "react";
import { money as formatMoney } from "./format.ts";
export const CURRENCIES = [
  { code: "RUB", label: "российский рубль", unit: "₽" },
  { code: "USD", label: "американский доллар", unit: "$" },
  { code: "EUR", label: "евро", unit: "€" },
  { code: "KZT", label: "казахстанский тенге", unit: "₸" },
  { code: "CNY", label: "китайский юань", unit: "¥" },
  { code: "BYN", label: "белорусский рубль", unit: "BYN" },
] as const;
export type Currency = (typeof CURRENCIES)[number]["code"];
export const CurrencyContext = createContext<Currency>("RUB");
export function currencyFormat(currency: Currency) {
  const money = (cents: number, override: Currency = currency) => formatMoney(cents, override);
  return {
    currency,
    unit: CURRENCIES.find((item) => item.code === currency)!.unit,
    money,
    deltaMoney: (cents: number) => `${cents > 0 ? "+" : ""}${money(cents)}`,
  };
}
export const useCurrency = () => currencyFormat(useContext(CurrencyContext));
