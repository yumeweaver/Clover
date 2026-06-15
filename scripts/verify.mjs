/**
 * verify.mjs — runnable verification of the parser + calc engine against the REAL vault.
 *
 * No test framework: plain assertions so it runs with `node scripts/verify.mjs` the moment
 * the toolchain is available. It reads the actual Obsidian files, parses them, computes
 * totals, and asserts they match the summaries the user already wrote by hand.
 *
 * Because the lib is authored in TS, this script is run via tsx/ts-node, or after a build.
 * Easiest: `npx tsx scripts/verify.mjs` (tsx transpiles the TS imports on the fly).
 */

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { parseMonth } from "../lib/parse-md.ts";
import { parseSmiley } from "../lib/parse-smiley.ts";
import {
  monthTotals,
  smileyComputed,
  dpsDepositStatus,
  dpsMonthlyObligation,
} from "../lib/calc.ts";

const VAULT = "C:/Users/Raihan/Documents/Obsidian/Journey/🤑😻💰";

let pass = 0;
let fail = 0;
function assert(name, cond, detail = "") {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.error(`  ✗ ${name}  ${detail}`);
  }
}
function approx(a, b, eps = 0.5) {
  return Math.abs(a - b) <= eps;
}

const files = (await readdir(VAULT)).filter((f) => f.endsWith(".md"));
const months = {};
for (const f of files) {
  if (f === "Smiley.md") continue;
  const content = await readFile(path.join(VAULT, f), "utf8");
  const m = parseMonth(f, content);
  if (m) months[m.period] = m;
}

// --- Per-month checks against the user's own hand-computed summaries ---
console.log("\n[May 2026 — 2605]");
{
  const t = monthTotals(months["2605"]);
  assert("income = 10197", approx(t.income, 10197), `got ${t.income}`);
  assert("expenses = 3138", approx(t.expenses, 3138), `got ${t.expenses}`);
}

console.log("\n[November 2025 — 2511]");
{
  const t = monthTotals(months["2511"]);
  assert("income = 6890", approx(t.income, 6890), `got ${t.income}`);
  assert("expenses = 1939", approx(t.expenses, 1939), `got ${t.expenses}`);
  assert("net = 4951", approx(t.net, 4951), `got ${t.net}`);
  assert("savings rate ≈ 71.86%", approx(t.savingsRate, 71.86, 0.2), `got ${t.savingsRate}`);
}

console.log("\n[December 2025 — 2512]  (has decimals 7.5)");
{
  const t = monthTotals(months["2512"]);
  assert("income = 4327", approx(t.income, 4327), `got ${t.income}`);
  assert("expenses = 3582.5", approx(t.expenses, 3582.5), `got ${t.expenses}`);
  assert("net = 744.5", approx(t.net, 744.5), `got ${t.net}`);
  assert("savings rate ≈ 17.21%", approx(t.savingsRate, 17.21, 0.2), `got ${t.savingsRate}`);
}

console.log("\n[January 2026 — 2601]  (==TOTAL== highlight, '100!' cell)");
{
  const t = monthTotals(months["2601"]);
  assert("income = 4390", approx(t.income, 4390), `got ${t.income}`);
  assert("expenses = 2868", approx(t.expenses, 2868), `got ${t.expenses}`);
  assert("savings rate ≈ 34.67%", approx(t.savingsRate, 34.67, 0.2), `got ${t.savingsRate}`);
}

console.log("\n[October 2025 — 2510]  (Expected/Budgeted columns present)");
{
  const t = monthTotals(months["2510"]);
  assert("income = 6200", approx(t.income, 6200), `got ${t.income}`);
  // expenses summary in-file says 4350 but the rows sum to 4530; we trust the rows.
  assert("expenses = 4530 (row-true)", approx(t.expenses, 4530), `got ${t.expenses}`);
}

// --- DPS split: three accounts with correct deposit targets ---
console.log("\n[DPS modeling]");
{
  const may = months["2605"];
  const dps = may.accounts.filter((a) => a.kind === "dps");
  assert("May has 3 DPS accounts", dps.length === 3, `got ${dps.length}`);
  assert("DPS balances = 5000/3000/2500",
    dps[0].balance === 5000 && dps[1].balance === 3000 && dps[2].balance === 2500,
    `got ${dps.map((d) => d.balance).join("/")}`);
  assert("deposit targets = 1000/1000/2500",
    dps[0].monthlyDeposit === 1000 && dps[1].monthlyDeposit === 1000 && dps[2].monthlyDeposit === 2500);
  assert("monthly DPS obligation = 4500", dpsMonthlyObligation(may.accounts) === 4500);
}

console.log("\n[DPS deposit tracking: April->May 2026]");
{
  // April: 12000+4000+2000 ; May: 5000+3000+2500 — a scheme clearly matured/withdrew.
  const status = dpsDepositStatus(months["2605"], months["2604"]);
  console.log("    " + JSON.stringify(status));
  assert("returns 3 statuses", status.length === 3, `got ${status.length}`);
  // We don't assert onTrack here (balances dropped — matured DPS); just that it computes a delta.
  assert("DPS 3 delta computed", typeof status[2].deposited === "number");
}

// --- Account total recomputation (TOTAL row excluded, recomputed) ---
console.log("\n[Account totals recomputed, not read from TOTAL row]");
{
  const t = monthTotals(months["2606"]);
  // June: Wallet 3040 + bKash 29156 + DPS(5000+4000+5000=14000) = 46196 (file TOTAL says 46236 w/ -31+20 note)
  assert("June recomputed balance = 46196", approx(t.balance, 46196), `got ${t.balance}`);
}

// --- Smiley USD tracker ---
console.log("\n[Smiley.md]");
{
  const smiley = parseSmiley(await readFile(path.join(VAULT, "Smiley.md"), "utf8"));
  const c = smileyComputed(smiley);
  assert("goal = 1300", smiley.goal === 1300);
  assert("recomputed savedTotal = 378", approx(c.savedTotal, 378), `got ${c.savedTotal}`);
  assert("micro-goals parsed (>=9)", smiley.microGoals.length >= 9, `got ${smiley.microGoals.length}`);
  assert("$100/$200/$300 achieved",
    smiley.microGoals.filter((g) => g.achieved).length === 3,
    `got ${smiley.microGoals.filter((g) => g.achieved).length}`);
}

console.log(`\n────────────\n${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
