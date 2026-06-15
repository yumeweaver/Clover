/**
 * parse-smiley.ts — the special Smiley.md USD goal tracker.
 *
 * Shape (see the file):
 *   **Goal: $1300**
 *   ## 📅 Monthly Savings Log   -> table: Month | $Added | $Total | Notes
 *   ## 🧱 Micro-Goals Checklist -> "- [x] Save $100" / "- [ ] Save $400"
 */

import { evalCell, isBlank, sanitizeCell } from "./expr";
import type { Smiley, SmileyLogEntry, SmileyMicroGoal } from "./types";

export function parseSmiley(content: string): Smiley {
  const goalMatch = content.match(/Goal:\s*\$?\s*([\d,]+)/i);
  const goal = goalMatch ? Number(goalMatch[1].replace(/,/g, "")) : 1300;

  // --- Monthly log table ---
  const log: SmileyLogEntry[] = [];
  const lines = content.split(/\r?\n/);
  const tableLines = lines.filter((l) => l.trim().startsWith("|"));
  // headers: Month | $Added | $Total | Notes
  let dataStart = 0;
  for (let i = 0; i < tableLines.length; i++) {
    if (/-{2,}/.test(tableLines[i])) {
      dataStart = i + 1;
      break;
    }
  }
  for (let i = dataStart; i < tableLines.length; i++) {
    const cells = tableLines[i]
      .replace(/^\s*\|/, "")
      .replace(/\|\s*$/, "")
      .split("|")
      .map((c) => c.trim());
    if (cells.every((c) => c === "")) continue;
    const label = sanitizeCell(cells[0]).trim();
    const added = evalCell(cells[1]);
    const total = evalCell(cells[2]);
    // A row with neither label nor added is noise; but an unlabeled row carrying numbers
    // (the most recent "| | 59 | 378 |" entry) is real — keep it.
    if (!label && isBlank(cells[1]) && isBlank(cells[2])) continue;
    log.push({ label, added, total, notes: (cells[3] ?? "").trim() });
  }

  // --- Micro-goals checklist ---
  const microGoals: SmileyMicroGoal[] = [];
  for (const l of lines) {
    const m = l.match(/^\s*[-*]\s*\[([ xX])\]\s*(.+)$/);
    if (!m) continue;
    const achieved = m[1].toLowerCase() === "x";
    const label = m[2].trim();
    const amtMatch = label.match(/\$?\s*([\d,]+)/);
    const amount = amtMatch ? Number(amtMatch[1].replace(/,/g, "")) : 0;
    microGoals.push({ amount, achieved, label });
  }

  return { goal, log, microGoals };
}
