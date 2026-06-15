/**
 * expr.ts — safe evaluator for the arithmetic that appears inside Obsidian cells.
 *
 * Real examples from the vault:
 *   "30+40+50+30"          -> 150   (expenses split across a day)
 *   "5000+4000+5000"       -> 14000 (DPS deposits)
 *   "500 x for data + 570" -> 1070  (prose mixed with numbers — we keep the numbers)
 *   "100!"                 -> 100   (trailing emphasis)
 *   "==23394=="            -> 23394 (Obsidian highlight syntax)
 *   "৳ 7.5"                -> 7.5
 *   ""                     -> 0
 *
 * Only + and - are supported because that is all the data ever uses, and it lets us
 * avoid a full expression parser / eval(). Anything that is not a number or +/- is
 * stripped, then the remaining signed terms are summed. This is deliberately forgiving:
 * the goal is to never throw on messy human input, just extract the intended total.
 */

/** Strip Obsidian/markdown noise so only arithmetic-relevant characters remain. */
export function sanitizeCell(raw: string | null | undefined): string {
  if (!raw) return "";
  return (
    raw
      // Obsidian highlight ==x==
      .replace(/==/g, "")
      // currency symbols / commas / common emoji flags used as annotations
      .replace(/[৳$,]/g, "")
      .replace(/🔴|🟰|👛|💸|🏦/g, "")
      // wiki-links [[Smiley]] -> drop entirely (handled elsewhere)
      .replace(/\[\[[^\]]*\]\]/g, "")
      .trim()
  );
}

/**
 * Evaluate a cell to a number by summing all signed numeric terms.
 * Non-numeric tokens (prose like "for data", "x") are ignored.
 * Returns 0 for empty/garbage input, never throws.
 */
export function evalCell(raw: string | null | undefined): number {
  const cleaned = sanitizeCell(raw);
  if (!cleaned) return 0;

  // Find signed decimal numbers, honoring a leading +/- that immediately precedes them.
  // "300 x for travel cost + 570" -> [300, +570] ; "-31+20" -> [-31, +20]
  const matches = cleaned.match(/[+-]?\d+(?:\.\d+)?/g);
  if (!matches) return 0;

  let sum = 0;
  for (const m of matches) {
    const n = Number(m);
    if (!Number.isNaN(n)) sum += n;
  }
  // Avoid floating point dust (e.g. 0.1+0.2): round to 2 decimals.
  return Math.round(sum * 100) / 100;
}

/**
 * Does this cell carry the 🔴 impulse/unnecessary-spend marker?
 * Checked on the RAW string, before sanitizeCell removes the emoji.
 */
export function hasImpulseFlag(raw: string | null | undefined): boolean {
  return !!raw && raw.includes("🔴");
}

/**
 * True when a cell is meaningfully empty (no digits at all after sanitizing).
 * Used to distinguish "not recorded" from a real 0.
 */
export function isBlank(raw: string | null | undefined): boolean {
  const cleaned = sanitizeCell(raw);
  return !/\d/.test(cleaned);
}
