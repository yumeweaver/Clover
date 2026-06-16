/**
 * import-files.ts — turn selected Obsidian .md files into local Dexie rows.
 *
 * Reuses the VERIFIED parser (parse-md.ts / parse-smiley.ts). Runs entirely in the browser:
 * the user picks their files, we parse on-device, nothing is uploaded. Re-runnable — importing
 * a month that already exists replaces it (dedupe by period).
 */

import { parseMonth } from "./parse-md";
import { parseSmiley } from "./parse-smiley";
import type { Month } from "./types";
import {
  db,
  newId,
  now,
  setMeta,
  type AccountRow,
  type DebtRow,
  type ExpenseRow,
  type IncomeRow,
  type MonthRow,
  type SavingsGoalRow,
  type SmileyLogRow,
} from "./db";

export interface ImportResult {
  monthsImported: string[]; // labels
  smileyImported: boolean;
  skipped: string[];        // filenames we couldn't classify
}

/** Convert a parsed Month into Dexie rows (with fresh ids + timestamps). */
function monthToRows(m: Month): {
  month: MonthRow;
  accounts: AccountRow[];
  incomes: IncomeRow[];
  expenses: ExpenseRow[];
  debts: DebtRow[];
  goals: SavingsGoalRow[];
} {
  const ts = now();
  const monthId = newId();
  return {
    month: {
      id: monthId,
      period: m.period,
      year: m.year,
      month: m.month,
      label: m.label,
      reflections: m.reflections,
      balanceAdjustmentNote: m.balanceAdjustmentNote,
      createdAt: ts,
      updatedAt: ts,
    },
    accounts: m.accounts.map((a, i) => ({
      id: newId(), monthId, emoji: a.emoji, name: a.name, kind: a.kind,
      balance: a.balance, monthlyDeposit: a.monthlyDeposit, group: a.group,
      notes: a.notes, sort: i, updatedAt: ts,
    })),
    incomes: m.incomes.map((x, i) => ({
      id: newId(), monthId, date: null, source: x.source, via: "", expected: x.expected,
      received: x.received, notes: x.notes, sort: i, updatedAt: ts,
    })),
    expenses: m.expenses.map((x, i) => ({
      id: newId(), monthId, date: null, category: x.category, via: "", budgeted: x.budgeted,
      spent: x.spent, isImpulse: x.isImpulse, notes: x.notes, sort: i, updatedAt: ts,
    })),
    debts: m.debts.map((x, i) => ({
      id: newId(), monthId, date: null, checked: x.checked, person: x.person, kind: x.kind,
      amount: x.amount, description: x.description, sort: i, updatedAt: ts,
    })),
    goals: m.savingsGoals.map((x, i) => ({
      id: newId(), monthId, checked: x.checked, goal: x.goal, target: x.target,
      remaining: x.remaining, deadline: x.deadline, sort: i, updatedAt: ts,
    })),
  };
}

/** Delete an existing month (and all its children) by period, if present. */
async function deleteMonthByPeriod(period: string): Promise<void> {
  const existing = await db.months.where("period").equals(period).first();
  if (!existing) return;
  const id = existing.id;
  await Promise.all([
    db.accounts.where("monthId").equals(id).delete(),
    db.incomes.where("monthId").equals(id).delete(),
    db.expenses.where("monthId").equals(id).delete(),
    db.debts.where("monthId").equals(id).delete(),
    db.savingsGoals.where("monthId").equals(id).delete(),
  ]);
  await db.months.delete(id);
}

/**
 * Import an array of files (already read to text). Pure of the DOM so it can be unit-tested;
 * the browser wrapper below reads File objects and calls this.
 */
export async function importFromTexts(files: { name: string; text: string }[]): Promise<ImportResult> {
  const result: ImportResult = { monthsImported: [], smileyImported: false, skipped: [] };

  for (const f of files) {
    const isSmiley = /smiley/i.test(f.name);
    if (isSmiley) {
      const s = parseSmiley(f.text);
      const ts = now();
      await db.transaction("rw", db.smileyLog, db.meta, async () => {
        await db.smileyLog.clear();
        const rows: SmileyLogRow[] = s.log.map((e, i) => ({
          id: newId(), label: e.label, added: e.added, total: e.total,
          notes: e.notes, sort: i, updatedAt: ts,
        }));
        await db.smileyLog.bulkPut(rows);
        await setMeta("smileyGoal", s.goal);
        await setMeta("smileyMicroGoals", s.microGoals);
      });
      result.smileyImported = true;
      continue;
    }

    const parsed = parseMonth(f.name, f.text);
    if (!parsed) {
      result.skipped.push(f.name);
      continue;
    }
    const rows = monthToRows(parsed);
    await db.transaction(
      "rw",
      [db.months, db.accounts, db.incomes, db.expenses, db.debts, db.savingsGoals],
      async () => {
        await deleteMonthByPeriod(parsed.period);
        await db.months.put(rows.month);
        await db.accounts.bulkPut(rows.accounts);
        await db.incomes.bulkPut(rows.incomes);
        await db.expenses.bulkPut(rows.expenses);
        await db.debts.bulkPut(rows.debts);
        await db.savingsGoals.bulkPut(rows.goals);
      },
    );
    result.monthsImported.push(parsed.label);
  }

  await setMeta("seeded", true);
  return result;
}

/** Browser entry point: read selected File objects and import them. */
export async function importFromFiles(fileList: FileList | File[]): Promise<ImportResult> {
  const files = Array.from(fileList).filter((f) => /\.md$/i.test(f.name));
  const read = await Promise.all(
    files.map(async (f) => ({ name: f.name, text: await f.text() })),
  );
  return importFromTexts(read);
}
