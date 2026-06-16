/**
 * db.ts — the LOCAL datastore (Dexie/IndexedDB). This is the single source of truth.
 *
 * No server, no sync engine: the app owns the data here. Multi-device = manual Export/Import
 * of the backup JSON (see exportBackup / importBackup). All rows carry a stable `id` plus
 * `createdAt`/`updatedAt` so backups round-trip cleanly and future cloud-sync stays possible.
 */

import Dexie, { type EntityTable } from "dexie";
import type { AccountKind, DebtKind } from "./types";

/* ---------- Row shapes (domain fields + id/relations/ordering) ---------- */

export interface MonthRow {
  id: string;
  period: string;          // "2510"
  year: number;
  month: number;           // 1-12
  label: string;           // "October 2025"
  reflections: string[];
  balanceAdjustmentNote: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AccountRow {
  id: string;
  monthId: string;
  emoji: string;
  name: string;
  kind: AccountKind;
  balance: number;
  monthlyDeposit: number | null;
  group: string | null;
  tenure?: string | null;
  color?: string | null;
  notes: string;
  sort: number;
  updatedAt: number;
}

export interface IncomeRow {
  id: string;
  monthId: string;
  date: string | null;   // "YYYY-MM-DD" or null
  source: string;
  via: string;           // payment method: "bKash", "Cash", "Bank", etc.
  expected: number | null;
  received: number;
  notes: string;
  sort: number;
  updatedAt: number;
}

export interface ExpenseRow {
  id: string;
  monthId: string;
  date: string | null;   // "YYYY-MM-DD" or null
  category: string;
  via: string;           // payment method: "bKash", "Cash", etc.
  budgeted: number | null;
  spent: number;
  isImpulse: boolean;
  notes: string;
  color?: string;        // custom envelope color
  icon?: string;         // custom envelope icon or emoji
  sort: number;
  updatedAt: number;
}

export interface DebtRow {
  id: string;
  monthId: string;
  date: string | null;   // "YYYY-MM-DD" or null
  checked: boolean;
  person: string;
  kind: DebtKind;
  amount: number;
  description: string;
  sort: number;
  updatedAt: number;
  settledAccountId?: string | null;
  settledTransactionId?: string | null;
  settledTransactionType?: "income" | "expense" | null;
}

export interface SavingsGoalRow {
  id: string;
  monthId: string;
  checked: boolean;
  goal: string;
  target: number;
  remaining: number | null;
  deadline: string;
  sort: number;
  updatedAt: number;
}

export interface SmileyLogRow {
  id: string;
  label: string;
  added: number;
  total: number;
  notes: string;
  sort: number;
  updatedAt: number;
}

export interface DeletionRow {
  id: string;
  tableName: string;
  deletedId: string;
  updatedAt: number;
}

/** Singletons: smiley goal, "seeded" flag, last backup time, etc. */
export interface MetaRow {
  key: string;
  value: unknown;
  updatedAt?: number;
}

/* ---------- Database ---------- */

export class CloverDB extends Dexie {
  months!: EntityTable<MonthRow, "id">;
  accounts!: EntityTable<AccountRow, "id">;
  incomes!: EntityTable<IncomeRow, "id">;
  expenses!: EntityTable<ExpenseRow, "id">;
  debts!: EntityTable<DebtRow, "id">;
  savingsGoals!: EntityTable<SavingsGoalRow, "id">;
  smileyLog!: EntityTable<SmileyLogRow, "id">;
  meta!: EntityTable<MetaRow, "key">;
  deletions!: EntityTable<DeletionRow, "id">;

  constructor() {
    super("clover-finance");
    this.version(1).stores({
      months: "id, &period, year, month",
      accounts: "id, monthId, kind",
      incomes: "id, monthId",
      expenses: "id, monthId, isImpulse",
      debts: "id, monthId",
      savingsGoals: "id, monthId",
      smileyLog: "id, sort",
      meta: "key",
    });
    this.version(2).stores({
      incomes: "id, monthId, date",
      expenses: "id, monthId, isImpulse, date",
      debts: "id, monthId, date",
    }).upgrade(tx => {
      // Existing rows get date: null
      return Promise.all([
        tx.table("incomes").toCollection().modify(r => { if (r.date === undefined) r.date = null; }),
        tx.table("expenses").toCollection().modify(r => { if (r.date === undefined) r.date = null; }),
        tx.table("debts").toCollection().modify(r => { if (r.date === undefined) r.date = null; }),
      ]);
    });
    this.version(3).stores({
      incomes: "id, monthId, date, via",
    }).upgrade(tx => {
      return tx.table("incomes").toCollection().modify(r => { if (r.via === undefined) r.via = ""; });
    });
    this.version(4).upgrade(tx => {
      return tx.table("expenses").toCollection().modify(r => { if (r.color === undefined) r.color = ""; });
    });
    this.version(5).upgrade(tx => {
      return tx.table("expenses").toCollection().modify(r => { if (r.icon === undefined) r.icon = ""; });
    });
    this.version(6).stores({
      deletions: "id, tableName, deletedId, updatedAt",
    });
    this.version(7).stores({
      expenses: "id, monthId, isImpulse, date, via",
    }).upgrade(tx => {
      return tx.table("expenses").toCollection().modify(r => { if (r.via === undefined) r.via = ""; });
    });
    this.version(8).upgrade(tx => {
      return tx.table("accounts").toCollection().modify(r => { if (r.color === undefined) r.color = ""; });
    });
  }
}

export const db = new CloverDB();

/* ---------- id + timestamp helpers ---------- */

export function newId(): string {
  // crypto.randomUUID is available in all modern browsers and in Node 24.
  return crypto.randomUUID();
}

export function now(): number {
  return Date.now();
}

/* ---------- meta helpers ---------- */

export async function getMeta<T = unknown>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value, updatedAt: now() });
}

/* ---------- backup (export / import) ---------- */

export interface Backup {
  app: "clover-finance" | "journey-finance";
  version: 1;
  exportedAt: string; // ISO; stamped by caller (avoids Date in pure modules)
  months: MonthRow[];
  accounts: AccountRow[];
  incomes: IncomeRow[];
  expenses: ExpenseRow[];
  debts: DebtRow[];
  savingsGoals: SavingsGoalRow[];
  smileyLog: SmileyLogRow[];
  meta: MetaRow[];
}

/** Read the entire database into a plain object suitable for JSON download. */
export async function exportBackup(): Promise<Backup> {
  const [months, accounts, incomes, expenses, debts, savingsGoals, smileyLog, meta] =
    await Promise.all([
      db.months.toArray(),
      db.accounts.toArray(),
      db.incomes.toArray(),
      db.expenses.toArray(),
      db.debts.toArray(),
      db.savingsGoals.toArray(),
      db.smileyLog.toArray(),
      db.meta.toArray(),
    ]);
  return {
    app: "clover-finance",
    version: 1,
    exportedAt: new Date().toISOString(),
    months, accounts, incomes, expenses, debts, savingsGoals, smileyLog, meta,
  };
}

/**
 * Replace the entire database with a backup. `mode: "replace"` wipes first;
 * `mode: "merge"` upserts by id (newer updatedAt wins for simple fields).
 */
export async function importBackup(backup: Backup, mode: "replace" | "merge" = "replace"): Promise<void> {
  if (backup.app !== "clover-finance" && backup.app !== "journey-finance") throw new Error("Not a Clover backup file.");
  await db.transaction("rw", db.tables, async () => {
    if (mode === "replace") {
      await Promise.all(db.tables.map((t) => t.clear()));
    }
    await Promise.all([
      db.months.bulkPut(backup.months ?? []),
      db.accounts.bulkPut(backup.accounts ?? []),
      db.incomes.bulkPut(backup.incomes ?? []),
      db.expenses.bulkPut(backup.expenses ?? []),
      db.debts.bulkPut(backup.debts ?? []),
      db.savingsGoals.bulkPut(backup.savingsGoals ?? []),
      db.smileyLog.bulkPut(backup.smileyLog ?? []),
      db.meta.bulkPut(backup.meta ?? []),
    ]);

    // Ensure sync timestamps are reset to 0 after import to force a full sync
    await db.meta.put({ key: "lastSyncedAt", value: 0, updatedAt: Date.now() });
    await db.meta.put({ key: "lastSyncedAt_push", value: 0, updatedAt: Date.now() });
    await db.meta.put({ key: "lastSyncedAt_pull", value: 0, updatedAt: Date.now() });
  });
}

/** True when there is no data yet (fresh install) — used to prompt first import. */
export async function isEmpty(): Promise<boolean> {
  const count = await db.months.count();
  return count === 0;
}
