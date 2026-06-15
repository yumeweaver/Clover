import { useLiveQuery } from "dexie-react-hooks";
import { getMeta } from "@/lib/db";

// Predefined currencies with their symbols
export const CURRENCIES: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  BDT: "৳",
  INR: "₹",
  AUD: "A$",
  CAD: "C$",
  SGD: "S$",
  JPY: "¥",
};

export const CURRENCY_CODES = Object.keys(CURRENCIES);

export function formatCurrency(amount: number, code: string): string {
  const rounded = Math.round(amount * 100) / 100;
  const hasDecimals = rounded % 1 !== 0;
  const symbol = CURRENCIES[code] || code + " ";
  return symbol + rounded.toLocaleString("en-US", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

export function useCurrency() {
  const main = useLiveQuery(() => getMeta<string>("mainCurrency", "BDT"), [], "BDT");
  const goal = useLiveQuery(() => getMeta<string>("goalCurrency", "USD"), [], "USD");

  return {
    mainCurrency: main,
    goalCurrency: goal,
    formatMain: (n: number) => formatCurrency(n, main),
    formatGoal: (n: number) => formatCurrency(n, goal),
  };
}
