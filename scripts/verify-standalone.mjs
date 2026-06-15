/**
 * verify-standalone.mjs — ZERO-dependency proof that the parsing/calc algorithm is correct
 * against the REAL Obsidian vault. Runs on bare Node (no npm install, no TypeScript):
 *
 *     node scripts/verify-standalone.mjs
 *
 * The logic here is a faithful port of lib/expr.ts + lib/parse-md.ts + lib/calc.ts. Its job
 * is to validate the ALGORITHM on real data before we scaffold the app. The .ts files remain
 * the source of truth; lib's own test (scripts/verify.mjs) runs them directly once tooling is up.
 */

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const VAULT = "C:/Users/Raihan/Documents/Obsidian/Journey/🤑😻💰";

/* ---------------- expr ---------------- */
function sanitizeCell(raw) {
  if (!raw) return "";
  return raw
    .replace(/==/g, "")
    .replace(/[৳$,]/g, "")
    .replace(/🔴|🟰|👛|💸|🏦/g, "")
    .replace(/\[\[[^\]]*\]\]/g, "")
    .trim();
}
function evalCell(raw) {
  const cleaned = sanitizeCell(raw);
  if (!cleaned) return 0;
  const matches = cleaned.match(/[+-]?\d+(?:\.\d+)?/g);
  if (!matches) return 0;
  let sum = 0;
  for (const m of matches) {
    const n = Number(m);
    if (!Number.isNaN(n)) sum += n;
  }
  return Math.round(sum * 100) / 100;
}
const hasImpulseFlag = (raw) => !!raw && raw.includes("🔴");
const isBlank = (raw) => !/\d/.test(sanitizeCell(raw));

/* ---------------- table parsing ---------------- */
function normHeader(h) {
  return sanitizeCell(h).toLowerCase().replace(/[*?:]/g, "").replace(/\s+/g, " ").trim();
}
function splitRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}
const isSeparatorRow = (line) => /^\s*\|?\s*:?-{2,}/.test(line) && line.includes("-");

function splitSections(md) {
  const lines = md.split(/\r?\n/);
  const sections = [];
  let current = null;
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
function parseTable(body) {
  const lines = body.split(/\r?\n/).filter((l) => l.trim().startsWith("|"));
  if (lines.length < 2) return null;
  const rawHeaders = splitRow(lines[0]);
  const headers = rawHeaders.map(normHeader);
  let dataStart = 1;
  if (lines[1] && isSeparatorRow(lines[1])) dataStart = 2;
  const rows = [];
  for (let i = dataStart; i < lines.length; i++) {
    if (isSeparatorRow(lines[i])) continue;
    const cells = splitRow(lines[i]);
    if (cells.every((c) => c === "")) continue;
    rows.push(cells);
  }
  return { headers, rawHeaders, rows };
}
function colIndex(headers, needles) {
  for (let i = 0; i < headers.length; i++)
    for (const n of needles) if (headers[i].includes(n)) return i;
  return -1;
}
const cell = (row, idx) => (idx < 0 || idx >= row.length ? "" : row[idx] ?? "");
const findSection = (sections, needles) =>
  sections.find((s) => needles.some((n) => s.title.includes(n)));

/* ---------------- domain parsing ---------------- */
const DPS_MONTHLY_DEPOSITS = [1000, 1000, 2500];
function accountKind(name) {
  const n = name.toLowerCase();
  if (n.includes("dps")) return "dps";
  if (n.includes("bkash") || n.includes("nagad") || n.includes("rocket")) return "mobile";
  return "cash";
}
function balanceTerms(raw) {
  const m = sanitizeCell(raw).match(/[+-]?\d+(?:\.\d+)?/g);
  return m ? m.map(Number).filter((n) => !Number.isNaN(n)) : [];
}
function parseAccounts(body) {
  const t = parseTable(body);
  if (!t) return [];
  const nameIdx = colIndex(t.headers, ["account"]);
  const balIdx = colIndex(t.headers, ["balance"]);
  const notesIdx = colIndex(t.headers, ["note"]);
  const emojiIdx = nameIdx > 0 ? 0 : -1;
  const out = [];
  for (const row of t.rows) {
    const name = sanitizeCell(cell(row, nameIdx)).trim();
    if (!name || /^total$/i.test(name)) continue;
    const kind = accountKind(name);
    if (kind === "dps") {
      const terms = balanceTerms(cell(row, balIdx));
      const balances = terms.length > 0 ? terms : [0];
      balances.forEach((bal, i) =>
        out.push({ name: `DPS ${i + 1}`, kind: "dps", balance: bal, monthlyDeposit: DPS_MONTHLY_DEPOSITS[i] ?? null }),
      );
    } else {
      out.push({ name, kind, balance: evalCell(cell(row, balIdx)), monthlyDeposit: null });
    }
  }
  return out;
}
function parseIncome(body) {
  const t = parseTable(body);
  if (!t) return [];
  const srcIdx = colIndex(t.headers, ["source"]);
  const recIdx = colIndex(t.headers, ["received"]);
  const out = [];
  for (const row of t.rows) {
    const source = sanitizeCell(cell(row, srcIdx)).trim();
    const recRaw = cell(row, recIdx);
    if (!source && isBlank(recRaw)) continue;
    out.push({ source, received: evalCell(recRaw) });
  }
  return out;
}
function parseExpenses(body) {
  const t = parseTable(body);
  if (!t) return [];
  const catIdx = colIndex(t.headers, ["category"]);
  const spentIdx = colIndex(t.headers, ["spent"]);
  const notesIdx = colIndex(t.headers, ["note"]);
  const out = [];
  for (const row of t.rows) {
    const catRaw = cell(row, catIdx);
    const category = sanitizeCell(catRaw).trim();
    const spentRaw = cell(row, spentIdx);
    if (!category && isBlank(spentRaw)) continue;
    out.push({
      category,
      spent: evalCell(spentRaw),
      isImpulse: hasImpulseFlag(catRaw) || hasImpulseFlag(cell(row, notesIdx)),
    });
  }
  return out;
}
function parsePeriod(filename) {
  const base = filename.replace(/\.md$/i, "").trim();
  const m = base.match(/^(\d{2})(\d{2})\b/);
  if (!m) return null;
  return { period: `${m[1]}${m[2]}` };
}
function parseMonth(filename, content) {
  const period = parsePeriod(filename);
  if (!period) return null;
  const s = splitSections(content);
  return {
    period: period.period,
    accounts: (findSection(s, ["🏦", "accounts"]) && parseAccounts(findSection(s, ["🏦", "accounts"]).body)) || [],
    incomes: (findSection(s, ["💵", "income"]) && parseIncome(findSection(s, ["💵", "income"]).body)) || [],
    expenses: (findSection(s, ["🛒", "expense"]) && parseExpenses(findSection(s, ["🛒", "expense"]).body)) || [],
  };
}

/* ---------------- calc ---------------- */
const r2 = (n) => Math.round(n * 100) / 100;
const totalReceived = (inc) => r2(inc.reduce((s, i) => s + (i.received || 0), 0));
const totalSpent = (exp) => r2(exp.reduce((s, e) => s + (e.spent || 0), 0));
const totalBalance = (acc) => r2(acc.reduce((s, a) => s + (a.balance || 0), 0));
const impulseSpent = (exp) => r2(exp.filter((e) => e.isImpulse).reduce((s, e) => s + e.spent, 0));
function monthTotals(m) {
  const income = totalReceived(m.incomes);
  const expenses = totalSpent(m.expenses);
  const net = r2(income - expenses);
  return {
    income, expenses, net, impulse: impulseSpent(m.expenses),
    savingsRate: income > 0 ? r2((net / income) * 100) : 0,
    balance: totalBalance(m.accounts),
  };
}

/* ---------------- smiley ---------------- */
function parseSmiley(content) {
  const g = content.match(/Goal:\s*\$?\s*([\d,]+)/i);
  const goal = g ? Number(g[1].replace(/,/g, "")) : 1300;
  const lines = content.split(/\r?\n/);
  const tl = lines.filter((l) => l.trim().startsWith("|"));
  let ds = 0;
  for (let i = 0; i < tl.length; i++) if (/-{2,}/.test(tl[i])) { ds = i + 1; break; }
  const log = [];
  for (let i = ds; i < tl.length; i++) {
    const c = tl[i].replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((x) => x.trim());
    if (c.every((x) => x === "")) continue;
    const label = sanitizeCell(c[0]).trim();
    if (!label && isBlank(c[1]) && isBlank(c[2])) continue;
    log.push({ label, added: evalCell(c[1]), total: evalCell(c[2]) });
  }
  const micro = [];
  for (const l of lines) {
    const m = l.match(/^\s*[-*]\s*\[([ xX])\]\s*(.+)$/);
    if (m) micro.push({ achieved: m[1].toLowerCase() === "x", label: m[2].trim() });
  }
  return { goal, log, micro };
}
function smileySaved(s) {
  return r2(s.log.reduce((a, e) => a + (e.added || 0), 0));
}

/* ---------------- run ---------------- */
let pass = 0, fail = 0;
const A = (name, cond, detail = "") => {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { fail++; console.error("  ✗ " + name + "   " + detail); }
};
const approx = (a, b, eps = 0.5) => Math.abs(a - b) <= eps;

const files = (await readdir(VAULT)).filter((f) => f.endsWith(".md"));
const months = {};
for (const f of files) {
  if (f === "Smiley.md") continue;
  const m = parseMonth(f, await readFile(path.join(VAULT, f), "utf8"));
  if (m) months[m.period] = m;
}

console.log("\n[May 2026 — 2605]");
{ const t = monthTotals(months["2605"]);
  A("income = 10197", approx(t.income, 10197), `got ${t.income}`);
  A("expenses = 3138", approx(t.expenses, 3138), `got ${t.expenses}`); }

console.log("\n[November 2025 — 2511]");
{ const t = monthTotals(months["2511"]);
  A("income = 6890", approx(t.income, 6890), `got ${t.income}`);
  A("expenses = 1939", approx(t.expenses, 1939), `got ${t.expenses}`);
  A("net = 4951", approx(t.net, 4951), `got ${t.net}`);
  A("savings rate ≈ 71.86%", approx(t.savingsRate, 71.86, 0.2), `got ${t.savingsRate}`); }

console.log("\n[December 2025 — 2512]  (decimal 7.5 cells)");
{ const t = monthTotals(months["2512"]);
  A("income = 4327", approx(t.income, 4327), `got ${t.income}`);
  A("expenses = 3582.5", approx(t.expenses, 3582.5), `got ${t.expenses}`);
  A("net = 744.5", approx(t.net, 744.5), `got ${t.net}`);
  A("savings rate ≈ 17.21%", approx(t.savingsRate, 17.21, 0.2), `got ${t.savingsRate}`); }

console.log("\n[January 2026 — 2601]  (==TOTAL== highlight, '100!' cell)");
{ const t = monthTotals(months["2601"]);
  A("income = 4390", approx(t.income, 4390), `got ${t.income}`);
  A("expenses = 2868", approx(t.expenses, 2868), `got ${t.expenses}`);
  A("savings rate ≈ 34.67%", approx(t.savingsRate, 34.67, 0.2), `got ${t.savingsRate}`); }

console.log("\n[October 2025 — 2510]  (Expected/Budgeted columns present)");
{ const t = monthTotals(months["2510"]);
  A("income = 6200", approx(t.income, 6200), `got ${t.income}`);
  A("expenses = 4530 (row-true; file note says 4350)", approx(t.expenses, 4530), `got ${t.expenses}`); }

console.log("\n[DPS modeling — May 2026]");
{ const dps = months["2605"].accounts.filter((a) => a.kind === "dps");
  A("3 DPS accounts", dps.length === 3, `got ${dps.length}`);
  A("balances 5000/3000/2500", dps[0]?.balance === 5000 && dps[1]?.balance === 3000 && dps[2]?.balance === 2500,
    `got ${dps.map((d) => d.balance).join("/")}`);
  A("deposit targets 1000/1000/2500",
    dps[0]?.monthlyDeposit === 1000 && dps[1]?.monthlyDeposit === 1000 && dps[2]?.monthlyDeposit === 2500); }

console.log("\n[Account total recomputed — June 2026]");
{ const t = monthTotals(months["2606"]);
  // Wallet 3040 + bKash 29156 + DPS(5000+4000+5000) = 46196
  A("recomputed balance = 46196", approx(t.balance, 46196), `got ${t.balance}`); }

console.log("\n[Smiley.md — USD tracker]");
{ const s = parseSmiley(await readFile(path.join(VAULT, "Smiley.md"), "utf8"));
  A("goal = 1300", s.goal === 1300);
  A("recomputed saved = 378", approx(smileySaved(s), 378), `got ${smileySaved(s)}`);
  A("3 micro-goals achieved ($100/$200/$300)", s.micro.filter((g) => g.achieved).length === 3,
    `got ${s.micro.filter((g) => g.achieved).length}`); }

console.log(`\n────────\n${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
