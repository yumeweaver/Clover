/**
 * types.ts — the structured shape of a month, derived from the Obsidian files.
 *
 * These are the app's domain objects. The parser (parse-md.ts) produces them from
 * markdown; the calc layer (calc.ts) derives totals from them; the DB layer persists
 * them. Stored amounts are already-evaluated numbers (see expr.evalCell) — the raw
 * cell text is kept in `rawAmount`/notes only where useful for round-tripping.
 */

/**
 * An account. Most are simple (Wallet, bKash). DPS is special: the Obsidian cell
 * "5000+4000+5000" is actually THREE separate DPS deposit schemes, each with its own
 * balance and a fixed monthly deposit obligation. We model each as its own Account with
 * `kind: "dps"` and a `monthlyDeposit` target so the app can track on-track status.
 */
export type AccountKind = "cash" | "mobile" | "dps";

export interface Account {
  emoji: string;
  name: string;        // Wallet | bKash | DPS 1 | DPS 2 | DPS 3 | ...
  kind: AccountKind;
  balance: number;     // evaluated; for DPS this is the single scheme's balance
  /** For DPS accounts: required deposit per month (e.g. 1000 / 1000 / 2500). null otherwise. */
  monthlyDeposit: number | null;
  /** Groups the three DPS schemes under one "DPS" total in the UI. */
  group: string | null;
  /** For DPS accounts: tenure duration (e.g. 3 years, 60 months) */
  tenure?: string | null;
  color?: string | null;
  notes: string;
}

export interface Income {
  source: string;          // Stipend | Ma | Mama | Others | ...
  expected: number | null; // only present in older months; null = column absent
  received: number;
  notes: string;
}

export interface Expense {
  category: string;
  budgeted: number | null; // older months only
  spent: number;           // evaluated
  isImpulse: boolean;       // 🔴 flag
  notes: string;
}

export type DebtKind = "C" | "D"; // C = credit, D = debt (semantics confirmed at UI step)

export interface Debt {
  checked: boolean;
  person: string;
  kind: DebtKind;
  amount: number;
  description: string;
}

export interface SavingsGoal {
  checked: boolean;
  goal: string;            // often "[[Smiley]]"
  target: number;
  remaining: number | null;
  deadline: string;
}

export interface Month {
  /** Canonical period key, e.g. "2510" for October 2025. Sortable as a string. */
  period: string;
  year: number;            // full year, e.g. 2025
  month: number;           // 1-12
  label: string;           // "October 2025"
  accounts: Account[];
  incomes: Income[];
  expenses: Expense[];
  debts: Debt[];
  savingsGoals: SavingsGoal[];
  reflections: string[];
  /** True when the file's own balance/notes carried a stray adjustment like "-31+20". */
  balanceAdjustmentNote: string | null;
}

/** The special Smiley.md USD goal tracker — a single global object, not a month. */
export interface SmileyLogEntry {
  label: string;   // "November '25", "April '26", ...
  added: number;
  total: number;   // running total as recorded (we also recompute, see calc)
  notes: string;
}

export interface SmileyMicroGoal {
  amount: number;   // 100, 200, ... 1300
  achieved: boolean;
  label: string;
}

export interface Smiley {
  goal: number;            // 1300
  log: SmileyLogEntry[];
  microGoals: SmileyMicroGoal[];
}
