/**
 * fx.ts — Dynamic exchange rate fetcher.
 * Retrieves the rate from open.er-api.com for the user's preferred currencies.
 */

import { getMeta, setMeta } from "./db";

export async function getRate(): Promise<number> {
  const r = await getMeta<number>("exchangeRate", 1);
  return r > 0 ? r : 1;
}

/** Fetch live exchange rate. base is the main currency, target is the goal currency. */
export async function fetchExchangeRate(base: string, target: string): Promise<number> {
  if (base === target) return 1;
  const res = await fetch(`https://open.er-api.com/v6/latest/${target}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Rate service returned ${res.status}`);
  const data = (await res.json()) as { result?: string; rates?: Record<string, number> };
  const rate = data?.rates?.[base];
  if (!rate || typeof rate !== "number") throw new Error(`${base} rate not available`);
  return Math.round(rate * 100) / 100;
}

/** Fetch + persist. Returns the new rate. Caller handles errors (e.g. offline). */
export async function refreshRate(base: string, target: string): Promise<number> {
  if (base === target) {
    await setMeta("exchangeRate", 1);
    return 1;
  }
  const rate = await fetchExchangeRate(base, target);
  await setMeta("exchangeRate", rate);
  await setMeta("exchangeRateUpdatedAt", new Date().toISOString());
  return rate;
}
