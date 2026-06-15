/**
 * parse-md.ts — Obsidian monthly markdown -> structured Month objects.
 *
 * Design notes:
 * - Dependency-free. The files use a narrow, predictable GFM-table dialect, so a small
 *   purpose-built parser is more robust here than a general AST walker (which would still
 *   need all the same domain-specific column mapping).
 * - Tolerant by construction: headers may be bold (`## **🏦 ...**`) or plain (`## 🏦 ...`);
 *   columns get reordered between months; the `Expected`/`Budgeted` columns appear only in
 *   older months; section titles vary ("Savings Goals" vs "Monthly Net"). We match on
 *   section EMOJI/keyword and on column HEADER text, never on position.
 * - All amounts flow through evalCell() so "30+40+50", "==23394==", "৳ 7.5" all work.
 */

import { evalCell, hasImpulseFlag, isBlank, sanitizeCell } from "./expr";
import type {
  Account,
  Debt,
  DebtKind,
  Expense,
  Income,
  Month,
  SavingsGoal,
} from "./types";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "2510 October.md" / "2510 October" -> { period:"2510", year:2025, month:10 }. */
export function parsePeriodFromFilename(filename: string): {
  period: string;
  year: number;
  month: number;
  label: string;
} | null {
  const base = filename.replace(/\.md$/i, "").trim();
  const m = base.match(/^(\d{2})(\d{2})\b/);
  if (!m) return null;
  const yy = Number(m[1]);
  const mm = Number(m[2]);
  if (mm < 1 || mm > 12) return null;
  const year = 2000 + yy;
  return {
    period: `${m[1]}${m[2]}`,
    year,
    month: mm,
    label: `${MONTH_NAMES[mm - 1]} ${year}`,
  };
}

/** A parsed GFM table: normalized header keys + raw cell rows. */
interface Table {
  headers: string[];      // lower-cased, trimmed, symbol-stripped
  rawHeaders: string[];   // original header text
  rows: string[][];       // each row already split into cells (raw text)
}

/** Normalize a header cell for matching: lowercase, drop ৳/punctuation/emphasis. */
function normHeader(h: string): string {
  return sanitizeCell(h)
    .toLowerCase()
    .replace(/[*?:]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Split a markdown table row "| a | b |" into trimmed cells (drops outer pipes). */
function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  // Note: cells in this vault never contain escaped pipes, so a plain split is safe.
  return s.split("|").map((c) => c.trim());
}

/** Is this the |---|---| separator row? */
function isSeparatorRow(line: string): boolean {
  return /^\s*\|?\s*:?-{2,}/.test(line) && line.includes("-");
}

/**
 * Split the document into sections keyed by a normalized header token.
 * We key on the heading TEXT (emoji + words), lowercased & emphasis-stripped, e.g.
 * "🏦 accounts overview", "💵 income", "💱 credit & debt".
 */
function splitSections(md: string): { title: string; body: string }[] {
  const lines = md.split(/\r?\n/);
  const sections: { title: string; body: string }[] = [];
  let current: { title: string; body: string } | null = null;

  for (const line of lines) {
    const h = line.match(/^#{1,6}\s+(.*)$/);
    if (h) {
      if (current) sections.push(current);
      const title = h[1].replace(/\*\*/g, "").replace(/==/g, "").trim().toLowerCase();
      current = { title, body: "" };
    } else if (current) {
      current.body += line + "\n";
    }
  }
  if (current) sections.push(current);
  return sections;
}

/** Parse the first GFM table found in a section body. */
function parseTable(body: string): Table | null {
  const lines = body.split(/\r?\n/).filter((l) => l.trim().startsWith("|"));
  if (lines.length < 2) return null;

  const rawHeaders = splitRow(lines[0]);
  const headers = rawHeaders.map(normHeader);

  // Find separator, then everything after is data.
  let dataStart = 1;
  if (lines[1] && isSeparatorRow(lines[1])) dataStart = 2;

  const rows: string[][] = [];
  for (let i = dataStart; i < lines.length; i++) {
    if (isSeparatorRow(lines[i])) continue;
    const cells = splitRow(lines[i]);
    // skip fully empty rows
    if (cells.every((c) => c === "")) continue;
    rows.push(cells);
  }
  return { headers, rawHeaders, rows };
}

/** Index of the first header whose normalized text includes any of the given needles. */
function colIndex(headers: string[], needles: string[]): number {
  for (let i = 0; i < headers.length; i++) {
    for (const n of needles) {
      if (headers[i].includes(n)) return i;
    }
  }
  return -1;
}

function cell(row: string[], idx: number): string {
  if (idx < 0 || idx >= row.length) return "";
  return row[idx] ?? "";
}

/** Find a section whose title contains any needle (emoji or keyword). */
function findSection(
  sections: { title: string; body: string }[],
  needles: string[],
): { title: string; body: string } | undefined {
  return sections.find((s) => needles.some((n) => s.title.includes(n)));
}

/** Fixed monthly deposit obligation per DPS scheme, in order (confirmed with user). */
const DPS_MONTHLY_DEPOSITS = [1000, 1000, 2500];

/** Classify an account by name into a kind for grouping/iconography. */
function accountKind(name: string): "cash" | "mobile" | "dps" {
  const n = name.toLowerCase();
  if (n.includes("dps")) return "dps";
  if (n.includes("bkash") || n.includes("nagad") || n.includes("rocket")) return "mobile";
  return "cash";
}

/** Split the raw balance cell into individual signed numeric terms (keeps the +parts). */
function balanceTerms(raw: string): number[] {
  const cleaned = sanitizeCell(raw);
  const matches = cleaned.match(/[+-]?\d+(?:\.\d+)?/g);
  if (!matches) return [];
  return matches.map(Number).filter((n) => !Number.isNaN(n));
}

function parseAccounts(body: string): Account[] {
  const t = parseTable(body);
  if (!t) return [];
  // Columns: [emoji] | Account | Balance | Notes  (emoji col may be unlabeled/blank)
  const nameIdx = colIndex(t.headers, ["account"]);
  const balIdx = colIndex(t.headers, ["balance"]);
  const notesIdx = colIndex(t.headers, ["note"]);
  // emoji column = the blank-header column before the name, if any
  const emojiIdx = nameIdx > 0 ? 0 : -1;

  const out: Account[] = [];
  for (const row of t.rows) {
    const name = sanitizeCell(cell(row, nameIdx)).trim();
    // Skip the computed TOTAL row — the app recomputes it.
    if (!name || /^total$/i.test(name)) continue;

    const kind = accountKind(name);
    const emoji = cell(row, emojiIdx).trim();
    const notes = cell(row, notesIdx).trim();

    if (kind === "dps") {
      // "5000+4000+5000" -> three DPS schemes, each its own account with a deposit target.
      const terms = balanceTerms(cell(row, balIdx));
      // If the cell is a single value, treat it as one DPS scheme.
      const balances = terms.length > 0 ? terms : [0];
      balances.forEach((bal, i) => {
        out.push({
          emoji,
          name: `DPS ${i + 1}`,
          kind: "dps",
          balance: bal,
          monthlyDeposit: DPS_MONTHLY_DEPOSITS[i] ?? null,
          group: "DPS",
          notes: i === 0 ? notes : "",
        });
      });
    } else {
      out.push({
        emoji,
        name,
        kind,
        balance: evalCell(cell(row, balIdx)),
        monthlyDeposit: null,
        group: null,
        notes,
      });
    }
  }
  return out;
}

function parseIncome(body: string): Income[] {
  const t = parseTable(body);
  if (!t) return [];
  const srcIdx = colIndex(t.headers, ["source"]);
  const expIdx = colIndex(t.headers, ["expected"]);
  const recIdx = colIndex(t.headers, ["received"]);
  const notesIdx = colIndex(t.headers, ["note"]);
  const hasExpected = expIdx >= 0;

  const out: Income[] = [];
  for (const row of t.rows) {
    const source = sanitizeCell(cell(row, srcIdx)).trim();
    const recRaw = cell(row, recIdx);
    if (!source && isBlank(recRaw)) continue;
    out.push({
      source,
      expected: hasExpected ? (isBlank(cell(row, expIdx)) ? null : evalCell(cell(row, expIdx))) : null,
      received: evalCell(recRaw),
      notes: cell(row, notesIdx).trim(),
    });
  }
  return out;
}

function parseExpenses(body: string): Expense[] {
  const t = parseTable(body);
  if (!t) return [];
  const catIdx = colIndex(t.headers, ["category"]);
  const budIdx = colIndex(t.headers, ["budgeted"]);
  const spentIdx = colIndex(t.headers, ["spent"]);
  const notesIdx = colIndex(t.headers, ["note"]);
  const hasBudget = budIdx >= 0;

  const out: Expense[] = [];
  for (const row of t.rows) {
    const catRaw = cell(row, catIdx);
    const category = sanitizeCell(catRaw).trim();
    const spentRaw = cell(row, spentIdx);
    if (!category && isBlank(spentRaw)) continue;
    out.push({
      category,
      budgeted: hasBudget ? (isBlank(cell(row, budIdx)) ? null : evalCell(cell(row, budIdx))) : null,
      spent: evalCell(spentRaw),
      // 🔴 may sit on the category cell or the notes cell — check both raw.
      isImpulse: hasImpulseFlag(catRaw) || hasImpulseFlag(cell(row, notesIdx)),
      notes: cell(row, notesIdx).trim(),
    });
  }
  return out;
}

function parseDebts(body: string): Debt[] {
  const t = parseTable(body);
  if (!t) return [];
  const checkIdx = colIndex(t.headers, ["check"]);
  const personIdx = colIndex(t.headers, ["person"]);
  const typeIdx = colIndex(t.headers, ["type"]);
  const amtIdx = colIndex(t.headers, ["amount"]);
  const forIdx = colIndex(t.headers, ["for", "description"]);

  const out: Debt[] = [];
  for (const row of t.rows) {
    const person = sanitizeCell(cell(row, personIdx)).trim();
    if (!person) continue;
    const kindRaw = cell(row, typeIdx).trim().toUpperCase();
    const kind: DebtKind = kindRaw === "C" ? "C" : "D";
    out.push({
      checked: /y/i.test(cell(row, checkIdx)),
      person,
      kind,
      amount: evalCell(cell(row, amtIdx)),
      description: cell(row, forIdx).trim(),
    });
  }
  return out;
}

function parseSavingsGoals(body: string): SavingsGoal[] {
  const t = parseTable(body);
  if (!t) return [];
  // Some months use "🎯 Monthly Net" with a different shape; only parse if it looks like goals.
  const goalIdx = colIndex(t.headers, ["goal"]);
  const targetIdx = colIndex(t.headers, ["target"]);
  if (goalIdx < 0 && targetIdx < 0) return []; // "Monthly Net" placeholder — nothing to import
  const checkIdx = colIndex(t.headers, ["check"]);
  const remIdx = colIndex(t.headers, ["remaining"]);
  const deadlineIdx = colIndex(t.headers, ["deadline"]);

  const out: SavingsGoal[] = [];
  for (const row of t.rows) {
    const goal = cell(row, goalIdx).trim();
    const targetRaw = cell(row, targetIdx);
    if (!goal && isBlank(targetRaw)) continue;
    out.push({
      checked: /y/i.test(cell(row, checkIdx)),
      goal,
      target: evalCell(targetRaw),
      remaining: isBlank(cell(row, remIdx)) ? null : evalCell(cell(row, remIdx)),
      deadline: cell(row, deadlineIdx).trim(),
    });
  }
  return out;
}

function parseReflections(body: string): string[] {
  return body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[-*]\s+/.test(l))
    .map((l) => l.replace(/^[-*]\s+/, "").replace(/^\[[ x]\]\s*/i, "").trim())
    .filter(Boolean);
}

/** Pull a stray balance-adjustment note like "-31+20" from the TOTAL row's notes. */
function parseBalanceAdjustment(body: string): string | null {
  const t = parseTable(body);
  if (!t) return null;
  const nameIdx = colIndex(t.headers, ["account"]);
  const notesIdx = colIndex(t.headers, ["note"]);
  for (const row of t.rows) {
    const name = sanitizeCell(cell(row, nameIdx)).trim();
    if (/^total$/i.test(name)) {
      const note = cell(row, notesIdx).trim();
      return note || null;
    }
  }
  return null;
}

/**
 * Parse a full month markdown file. `filename` supplies the period; `content` the body.
 * Returns null if the filename doesn't encode a YYMM period (e.g. Smiley.md).
 */
export function parseMonth(filename: string, content: string): Month | null {
  const period = parsePeriodFromFilename(filename);
  if (!period) return null;

  const sections = splitSections(content);
  const accountsSec = findSection(sections, ["🏦", "accounts"]);
  const incomeSec = findSection(sections, ["💵", "income"]);
  const expenseSec = findSection(sections, ["🛒", "expense"]);
  const debtSec = findSection(sections, ["💱", "credit", "debt"]);
  const goalsSec = findSection(sections, ["🎯", "savings goals"]);
  const reflectSec = findSection(sections, ["🔖", "reflection", "notes /"]);

  return {
    period: period.period,
    year: period.year,
    month: period.month,
    label: period.label,
    accounts: accountsSec ? parseAccounts(accountsSec.body) : [],
    incomes: incomeSec ? parseIncome(incomeSec.body) : [],
    expenses: expenseSec ? parseExpenses(expenseSec.body) : [],
    debts: debtSec ? parseDebts(debtSec.body) : [],
    savingsGoals: goalsSec ? parseSavingsGoals(goalsSec.body) : [],
    reflections: reflectSec ? parseReflections(reflectSec.body) : [],
    balanceAdjustmentNote: accountsSec ? parseBalanceAdjustment(accountsSec.body) : null,
  };
}
