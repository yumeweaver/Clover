/**
 * repo.ts — data access over the Dexie store. UI binds to these via dexie-react-hooks
 * useLiveQuery for automatic reactivity. Mutation helpers stamp updatedAt and keep ordering.
 *
 * DB row types are structural supersets of the domain types in types.ts, so they can be passed
 * straight into the calc functions (calc.ts) without conversion.
 */

import {
  db,
  newId,
  now,
  type AccountRow,
  type DebtRow,
  type ExpenseRow,
  type IncomeRow,
  type MonthRow,
  type SavingsGoalRow,
  type SmileyLogRow,
} from "./db";
import type { Month } from "./types";
import { queueSync } from "./sync";

export type { AccountRow };

export interface MonthBundle {
  month: MonthRow;
  accounts: AccountRow[];
  incomes: IncomeRow[];
  expenses: ExpenseRow[];
  debts: DebtRow[];
  goals: SavingsGoalRow[];
}

const bySort = <T extends { sort: number }>(a: T, b: T) => a.sort - b.sort;

/* ---------- queries ---------- */

/** All months, newest first. */
export async function listMonths(): Promise<MonthRow[]> {
  const months = await db.months.toArray();
  return months.sort((a, b) => b.period.localeCompare(a.period));
}

export async function getMonthBundle(period: string): Promise<MonthBundle | null> {
  const month = await db.months.where("period").equals(period).first();
  if (!month) return null;
  const id = month.id;
  const [accounts, incomes, expenses, debts, goals] = await Promise.all([
    db.accounts.where("monthId").equals(id).toArray(),
    db.incomes.where("monthId").equals(id).toArray(),
    db.expenses.where("monthId").equals(id).toArray(),
    db.debts.where("monthId").equals(id).toArray(),
    db.savingsGoals.where("monthId").equals(id).toArray(),
  ]);
  return {
    month,
    accounts: accounts.sort(bySort),
    incomes: incomes.sort(bySort),
    expenses: expenses.sort(bySort),
    debts: debts.sort(bySort),
    goals: goals.sort(bySort),
  };
}

/** Bundles for ALL months, newest first — used by the dashboard trend charts. */
export async function getAllBundles(): Promise<MonthBundle[]> {
  const months = await listMonths();
  const bundles = await Promise.all(months.map((m) => getMonthBundle(m.period)));
  return bundles.filter((b): b is MonthBundle => b !== null);
}

/** Convert a bundle to the domain Month shape (for calc fns that take Month). */
export function bundleToMonth(b: MonthBundle): Month {
  return {
    period: b.month.period,
    year: b.month.year,
    month: b.month.month,
    label: b.month.label,
    reflections: b.month.reflections,
    balanceAdjustmentNote: b.month.balanceAdjustmentNote,
    accounts: b.accounts,
    incomes: b.incomes,
    expenses: b.expenses,
    debts: b.debts,
    savingsGoals: b.goals,
  };
}

export async function getSmileyLog(): Promise<SmileyLogRow[]> {
  const rows = await db.smileyLog.toArray();
  return rows.sort(bySort);
}

export async function addSmileyEntry(data: Partial<SmileyLogRow> = {}): Promise<string> {
  const id = newId();
  const all = await db.smileyLog.toArray();
  const sort = all.reduce((m, r) => Math.max(m, r.sort), -1) + 1;
  await db.smileyLog.put({
    id, label: "", added: 0, total: 0, notes: "", sort, updatedAt: now(), ...data,
  });
  queueSync();
  return id;
}
export async function updateSmileyEntry(id: string, patch: Partial<SmileyLogRow>): Promise<void> {
  await db.smileyLog.update(id, { ...patch, updatedAt: now() });
  queueSync();
}
export async function deleteSmileyEntry(id: string): Promise<void> {
  await db.deletions.put({ id: newId(), tableName: "smileyLog", deletedId: id, updatedAt: now() });
  await db.smileyLog.delete(id);
  queueSync();
}

/* ---------- month lifecycle ---------- */

/** Create a fresh empty month (period "YYMM"). Throws if it already exists. */
export async function createMonth(year: number, month: number): Promise<string> {
  const period = `${String(year % 100).padStart(2, "0")}${String(month).padStart(2, "0")}`;
  const existing = await db.months.where("period").equals(period).first();
  if (existing) throw new Error("That month already exists.");
  const ts = now();
  const MONTHS = [
    "January","February","March","April","May","June",
    "July","August","September","October","November","December"
  ];
  const id = newId();

  await db.transaction("rw", [db.months, db.expenses, db.meta], async () => {
    await db.months.put({
      id, period, year, month, label: `${MONTHS[month - 1]} ${year}`,
      reflections: [], balanceAdjustmentNote: null, createdAt: ts, updatedAt: ts,
    });

    // Determine envelopes to populate
    let envelopesToCreate: { category: string; budgeted: number; color?: string; icon?: string }[] = [];

    // Find all months to search for the latest one
    const allMonths = await db.months.toArray();
    allMonths.sort((a, b) => b.period.localeCompare(a.period));
    // Filter out the one we just created to find the previous one
    const pastMonths = allMonths.filter(m => m.id !== id);

    if (pastMonths.length > 0) {
      // Roll over from the latest existing month
      const latestMonth = pastMonths[0];
      const latestExpenses = await db.expenses.where("monthId").equals(latestMonth.id).toArray();
      const map = new Map<string, { budgeted: number; color?: string; icon?: string }>();
      for (const exp of latestExpenses) {
        if (exp.category && exp.budgeted && exp.budgeted > 0) {
          map.set(exp.category, {
            budgeted: (map.get(exp.category)?.budgeted || 0) + exp.budgeted,
            color: exp.color,
            icon: exp.icon,
          });
        }
      }
      envelopesToCreate = Array.from(map.entries()).map(([category, info]) => ({
        category,
        budgeted: info.budgeted,
        color: info.color,
        icon: info.icon,
      }));
    }

    // Fallback to onboarding defaults if no previous months exist
    if (envelopesToCreate.length === 0) {
      const defaultEnvMeta = await db.meta.get("defaultEnvelopes");
      if (defaultEnvMeta && Array.isArray(defaultEnvMeta.value)) {
        envelopesToCreate = defaultEnvMeta.value;
      }
    }

    // Bulk insert these envelopes as fresh $0 spent expense items
    if (envelopesToCreate.length > 0) {
      const expenseRows = envelopesToCreate.map((env, idx) => ({
        id: newId(),
        monthId: id,
        date: null,
        category: env.category,
        via: "",
        budgeted: env.budgeted,
        spent: 0,
        isImpulse: false,
        notes: "Rolled over Envelope",
        color: env.color || "",
        icon: env.icon || "",
        sort: idx,
        updatedAt: ts
      }));
      await db.expenses.bulkPut(expenseRows);
    }
  });

  queueSync();
  return period;
}

export async function getOrCreateMonthIdForDate(dateStr: string, fallbackId: string): Promise<string> {
  if (!dateStr) return fallbackId;
  const parts = dateStr.split("-");
  if (parts.length !== 3) return fallbackId;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  if (isNaN(year) || isNaN(month)) return fallbackId;

  const period = `${String(year % 100).padStart(2, "0")}${String(month).padStart(2, "0")}`;
  const existing = await db.months.where("period").equals(period).first();
  if (existing) return existing.id;

  await createMonth(year, month);
  const created = await db.months.where("period").equals(period).first();
  return created ? created.id : fallbackId;
}

export async function deleteMonth(period: string): Promise<void> {
  const m = await db.months.where("period").equals(period).first();
  if (!m) return;
  const id = m.id;
  await db.transaction("rw", db.tables, async () => {
    // Fetch all related rows first to write tombstones
    const [accounts, incomes, expenses, debts, goals] = await Promise.all([
      db.accounts.where("monthId").equals(id).toArray(),
      db.incomes.where("monthId").equals(id).toArray(),
      db.expenses.where("monthId").equals(id).toArray(),
      db.debts.where("monthId").equals(id).toArray(),
      db.savingsGoals.where("monthId").equals(id).toArray(),
    ]);

    const ts = now();
    const tombstones = [
      { id: newId(), tableName: "months", deletedId: id, updatedAt: ts },
      ...accounts.map(r => ({ id: newId(), tableName: "accounts", deletedId: r.id, updatedAt: ts })),
      ...incomes.map(r => ({ id: newId(), tableName: "incomes", deletedId: r.id, updatedAt: ts })),
      ...expenses.map(r => ({ id: newId(), tableName: "expenses", deletedId: r.id, updatedAt: ts })),
      ...debts.map(r => ({ id: newId(), tableName: "debts", deletedId: r.id, updatedAt: ts })),
      ...goals.map(r => ({ id: newId(), tableName: "savingsGoals", deletedId: r.id, updatedAt: ts })),
    ];

    await db.deletions.bulkPut(tombstones);

    await Promise.all([
      db.accounts.where("monthId").equals(id).delete(),
      db.incomes.where("monthId").equals(id).delete(),
      db.expenses.where("monthId").equals(id).delete(),
      db.debts.where("monthId").equals(id).delete(),
      db.savingsGoals.where("monthId").equals(id).delete(),
    ]);
    await db.months.delete(id);
  });
  queueSync();
}

/* ---------- generic row mutations ---------- */

async function nextSort(table: "accounts" | "incomes" | "expenses" | "debts" | "savingsGoals", monthId: string): Promise<number> {
  const rows = await (db[table] as typeof db.accounts).where("monthId").equals(monthId).toArray();
  return rows.reduce((max, r) => Math.max(max, r.sort), -1) + 1;
}

export async function addExpense(monthId: string, data: Partial<ExpenseRow> = {}): Promise<string> {
  const id = newId();
  const row = {
    id, monthId, date: null, category: "", via: "", budgeted: null, spent: 0, isImpulse: false,
    notes: "", color: "", icon: "", sort: await nextSort("expenses", monthId), updatedAt: now(), ...data,
  };
  await db.expenses.put(row);

  // Auto-debit matching account when via is set
  if (row.via && row.spent > 0) {
    const accounts = await db.accounts.where("monthId").equals(monthId).toArray();
    const match = accounts.find(a => {
      const name = a.name.toLowerCase();
      const via = row.via.toLowerCase();
      if (name === via) return true;
      if (via === "cash" && (name === "wallet" || name === "cash (wallet)")) return true;
      if (via === "wallet" && (name === "cash" || name === "cash (wallet)")) return true;
      return false;
    });
    if (match) {
      await db.accounts.update(match.id, { balance: match.balance - row.spent, updatedAt: now() });
    } else {
      // Auto-create matching account with negative balance
      await addAccount(monthId, {
        name: row.via,
        balance: -row.spent,
        kind: row.via.toLowerCase() === "cash" || row.via.toLowerCase() === "wallet" ? "cash" : "mobile",
        notes: "Automatically created from Expense entry",
      });
    }
  }

  queueSync();
  return id;
}
export async function updateExpense(id: string, patch: Partial<ExpenseRow>): Promise<void> {
  await db.expenses.update(id, { ...patch, updatedAt: now() });
  queueSync();
}
export async function deleteExpense(id: string): Promise<void> {
  await db.deletions.put({ id: newId(), tableName: "expenses", deletedId: id, updatedAt: now() });
  await db.expenses.delete(id);
  queueSync();
}

export async function addIncome(monthId: string, data: Partial<IncomeRow> = {}): Promise<string> {
  const id = newId();
  const row = {
    id, monthId, date: null, source: "", via: "", expected: null, received: 0, notes: "",
    sort: await nextSort("incomes", monthId), updatedAt: now(), ...data,
  };
  await db.incomes.put(row);

  // Auto-credit matching account when via is set
  if (row.via && row.received > 0) {
    const accounts = await db.accounts.where("monthId").equals(monthId).toArray();
    const match = accounts.find(a => {
      const name = a.name.toLowerCase();
      const via = row.via.toLowerCase();
      if (name === via) return true;
      if (via === "cash" && (name === "wallet" || name === "cash (wallet)")) return true;
      if (via === "wallet" && (name === "cash" || name === "cash (wallet)")) return true;
      return false;
    });
    if (match) {
      await db.accounts.update(match.id, { balance: match.balance + row.received, updatedAt: now() });
    } else {
      // Auto-create matching account when it does not exist
      await addAccount(monthId, {
        name: row.via,
        balance: row.received,
        kind: row.via.toLowerCase() === "cash" || row.via.toLowerCase() === "wallet" ? "cash" : "mobile",
        notes: "Automatically created from Income entry",
      });
    }
  }

  queueSync();
  return id;
}
export async function updateIncome(id: string, patch: Partial<IncomeRow>): Promise<void> {
  await db.incomes.update(id, { ...patch, updatedAt: now() });
  queueSync();
}
export async function deleteIncome(id: string): Promise<void> {
  await db.deletions.put({ id: newId(), tableName: "incomes", deletedId: id, updatedAt: now() });
  await db.incomes.delete(id);
  queueSync();
}

export async function addAccount(monthId: string, data: Partial<AccountRow> = {}): Promise<string> {
  const id = newId();
  await db.accounts.put({
    id, monthId, emoji: "", name: "", kind: "cash", balance: 0, monthlyDeposit: null,
    group: null, tenure: null, notes: "", sort: await nextSort("accounts", monthId), updatedAt: now(), ...data,
  });
  queueSync();
  return id;
}
export async function updateAccount(id: string, patch: Partial<AccountRow>): Promise<void> {
  await db.accounts.update(id, { ...patch, updatedAt: now() });
  queueSync();
}
export async function deleteAccount(id: string): Promise<void> {
  await db.deletions.put({ id: newId(), tableName: "accounts", deletedId: id, updatedAt: now() });
  await db.accounts.delete(id);
  queueSync();
}

export async function addDebt(monthId: string, data: Partial<DebtRow> = {}): Promise<string> {
  const id = newId();
  await db.debts.put({
    id, monthId, date: null, checked: false, person: "", kind: "D", amount: 0, description: "",
    sort: await nextSort("debts", monthId), updatedAt: now(), ...data,
  });
  queueSync();
  return id;
}
export async function updateDebt(id: string, patch: Partial<DebtRow>): Promise<void> {
  await db.debts.update(id, { ...patch, updatedAt: now() });
  queueSync();
}
export async function deleteDebt(id: string): Promise<void> {
  await db.deletions.put({ id: newId(), tableName: "debts", deletedId: id, updatedAt: now() });
  await db.debts.delete(id);
  queueSync();
}

export async function addGoal(monthId: string, data: Partial<SavingsGoalRow> = {}): Promise<string> {
  const id = newId();
  await db.savingsGoals.put({
    id, monthId, checked: false, goal: "", target: 0, remaining: null, deadline: "",
    sort: await nextSort("savingsGoals", monthId), updatedAt: now(), ...data,
  });
  queueSync();
  return id;
}
export async function updateGoal(id: string, patch: Partial<SavingsGoalRow>): Promise<void> {
  await db.savingsGoals.update(id, { ...patch, updatedAt: now() });
  queueSync();
}
export async function deleteGoal(id: string): Promise<void> {
  await db.deletions.put({ id: newId(), tableName: "savingsGoals", deletedId: id, updatedAt: now() });
  await db.savingsGoals.delete(id);
  queueSync();
}

export async function updateReflections(monthId: string, reflections: string[]): Promise<void> {
  await db.months.update(monthId, { reflections, updatedAt: now() });
  queueSync();
}

/* ---------- calendar queries ---------- */

export type CalendarEntryType = "income" | "expense" | "debt";

export interface CalendarEntry {
  id: string;
  type: CalendarEntryType;
  date: string | null;  // "YYYY-MM-DD" or null
  label: string;        // source / category / person
  amount: number;
  notes: string;
  monthPeriod: string;  // parent month period for linking back
  isImpulse?: boolean;  // only for expenses
  debtKind?: "C" | "D"; // only for debts
}

/** All incomes, expenses, and debts for a given calendar month, sorted by date. */
export async function getCalendarEntries(year: number, month: number): Promise<CalendarEntry[]> {
  const prefix = `${year}-${String(month).padStart(2, "0")}`;

  const allMonths = await db.months.toArray();
  const monthMap = new Map<string, string>();
  for (const m of allMonths) monthMap.set(m.id, m.period);

  const [incomes, expenses, debts] = await Promise.all([
    db.incomes.toArray(),
    db.expenses.toArray(),
    db.debts.toArray(),
  ]);

  const entries: CalendarEntry[] = [];

  for (const r of incomes) {
    if (r.date && r.date.startsWith(prefix)) {
      entries.push({
        id: r.id, type: "income", date: r.date,
        label: r.source || "Income", amount: r.received,
        notes: r.notes, monthPeriod: monthMap.get(r.monthId) ?? "",
      });
    }
  }

  for (const r of expenses) {
    if (r.date && r.date.startsWith(prefix)) {
      entries.push({
        id: r.id, type: "expense", date: r.date,
        label: r.category || "Expense", amount: r.spent,
        notes: r.notes, monthPeriod: monthMap.get(r.monthId) ?? "",
        isImpulse: r.isImpulse,
      });
    }
  }

  for (const r of debts) {
    if (r.date && r.date.startsWith(prefix)) {
      entries.push({
        id: r.id, type: "debt", date: r.date,
        label: r.person || "Debt", amount: r.amount,
        notes: r.description, monthPeriod: monthMap.get(r.monthId) ?? "",
        debtKind: r.kind,
      });
    }
  }

  entries.sort((a, b) => {
    if (a.date && b.date) return a.date.localeCompare(b.date);
    if (a.date) return -1;
    if (b.date) return 1;
    return 0;
  });

  return entries;
}
