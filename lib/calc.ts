/**
 * calc.ts — all derived totals. NOTHING here is ever hand-entered or stored; the whole
 * point of the app is that these can never drift from the underlying rows.
 *
 * Mirrors the "📊 Monthly Summary" the user used to compute by hand in Obsidian.
 */

import type { Account, Debt, Expense, Income, Month, Smiley } from "./types";

export const totalReceived = (incomes: Income[]): number =>
  round2(incomes.reduce((s, i) => s + (i.received || 0), 0));

export const totalSpent = (expenses: Expense[]): number =>
  round2(expenses.reduce((s, e) => s + (e.spent || 0), 0));

/** Sum of expenses flagged 🔴 — the "impulse / unnecessary" spend the user tracks. */
export const impulseSpent = (expenses: Expense[]): number =>
  round2(expenses.filter((e) => e.isImpulse).reduce((s, e) => s + (e.spent || 0), 0));

export const totalBalance = (accounts: Account[]): number =>
  round2(accounts.reduce((s, a) => s + (a.balance || 0), 0));

/** Total required DPS deposit across all DPS schemes this month (e.g. 1000+1000+2500). */
export const dpsMonthlyObligation = (accounts: Account[]): number =>
  round2(
    accounts
      .filter((a) => a.kind === "dps")
      .reduce((s, a) => s + (a.monthlyDeposit || 0), 0),
  );

export interface DpsDepositStatus {
  name: string;          // "DPS 1"
  required: number;      // 1000
  deposited: number;     // inferred from balance delta vs previous month
  onTrack: boolean;      // deposited >= required
}

/**
 * Infer per-scheme DPS deposit status by diffing this month's DPS balances against the
 * previous month's. We match schemes by name ("DPS 1"/"DPS 2"/"DPS 3"). When there is no
 * previous month, status is unknown and we report deposited = 0 / onTrack = false.
 * (Note: a matured/withdrawn DPS can show a negative delta — surfaced honestly, not hidden.)
 */
export function dpsDepositStatus(current: Month, previous: Month | null): DpsDepositStatus[] {
  const prevByName = new Map<string, number>();
  if (previous) {
    for (const a of previous.accounts) {
      if (a.kind === "dps") prevByName.set(a.name, a.balance);
    }
  }
  return current.accounts
    .filter((a) => a.kind === "dps")
    .map((a) => {
      const prevBal = prevByName.get(a.name);
      const deposited = prevBal == null ? 0 : round2(a.balance - prevBal);
      const required = a.monthlyDeposit || 0;
      return {
        name: a.name,
        required,
        deposited,
        onTrack: prevBal != null && deposited >= required,
      };
    });
}

export const netSavings = (incomes: Income[], expenses: Expense[]): number =>
  round2(totalReceived(incomes) - totalSpent(expenses));

/** Savings rate as a percentage of income. 0 when no income (avoid divide-by-zero). */
export function savingsRate(incomes: Income[], expenses: Expense[]): number {
  const inc = totalReceived(incomes);
  if (inc <= 0) return 0;
  return round2((netSavings(incomes, expenses) / inc) * 100);
}

/**
 * Debt net. Sign convention is confirmed with the user at the UI step; until then we
 * expose both directions and a signed net so the UI can label them correctly.
 *   credit (C) and debt (D) totals kept separate.
 */
export function debtSummary(debts: Debt[]): {
  credit: number;
  debt: number;
  net: number;
  outstanding: number;
} {
  const credit = round2(debts.filter((d) => d.kind === "C").reduce((s, d) => s + d.amount, 0));
  const debt = round2(debts.filter((d) => d.kind === "D").reduce((s, d) => s + d.amount, 0));
  const outstanding = round2(
    debts.filter((d) => !d.checked).reduce((s, d) => s + d.amount * (d.kind === "D" ? 1 : -1), 0),
  );
  return { credit, debt, net: round2(debt - credit), outstanding };
}

/** Everything the dashboard needs for one month, computed fresh. */
export interface MonthTotals {
  income: number;
  expenses: number;
  impulse: number;
  net: number;
  savingsRate: number;
  balance: number;
  debt: ReturnType<typeof debtSummary>;
}

export function monthTotals(m: Month): MonthTotals {
  return {
    income: totalReceived(m.incomes),
    expenses: totalSpent(m.expenses),
    impulse: impulseSpent(m.expenses),
    net: netSavings(m.incomes, m.expenses),
    savingsRate: savingsRate(m.incomes, m.expenses),
    balance: totalBalance(m.accounts),
    debt: debtSummary(m.debts),
  };
}

/**
 * Auto-derive the Smiley USD log from each month's end balance (BDT) and an exchange rate.
 * Each month's total = round(balanceBDT / rate); "added" = month-over-month change in USD.
 * This is the automation that replaces hand-entering the USD log — it always matches the
 * real money. Items must be passed oldest-first.
 */
export interface SmileyAutoEntry {
  label: string;
  balanceBdt: number;
  total: number; // USD, whole dollars
  added: number; // USD delta vs previous month
}

export function smileyFromBalances(
  items: { label: string; balance: number }[],
  rate: number,
): { log: SmileyAutoEntry[]; saved: number } {
  let prev = 0;
  const log: SmileyAutoEntry[] = items.map((it) => {
    const total = rate > 0 ? Math.round(it.balance / rate) : 0;
    const added = total - prev;
    prev = total;
    return { label: it.label, balanceBdt: it.balance, total, added };
  });
  const saved = log.length ? log[log.length - 1].total : 0;
  return { log, saved };
}

/** Recompute the Smiley running totals from `added` so the log can never drift. */
export function smileyComputed(s: Smiley): {
  savedTotal: number;
  remaining: number;
  pct: number;
  runningTotals: number[];
} {
  let running = 0;
  const runningTotals = s.log.map((e) => {
    running = round2(running + (e.added || 0));
    return running;
  });
  const savedTotal = running;
  const remaining = round2(Math.max(0, s.goal - savedTotal));
  const pct = s.goal > 0 ? round2((savedTotal / s.goal) * 100) : 0;
  return { savedTotal, remaining, pct, runningTotals };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
