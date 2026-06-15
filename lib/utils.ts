import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Standard shadcn `cn` helper: merge class names with Tailwind conflict resolution. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format a Taka amount: "৳1,234" (no decimals unless present). */
export function taka(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  const hasDecimals = rounded % 1 !== 0;
  return "৳" + rounded.toLocaleString("en-US", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

/** Format a USD amount for the Smiley tracker. */
export function usd(n: number): string {
  return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** "2510" -> "October 2025". */
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
export function periodLabel(period: string): string {
  const yy = Number(period.slice(0, 2));
  const mm = Number(period.slice(2, 4));
  return `${MONTHS[mm - 1] ?? "?"} ${2000 + yy}`;
}

/** Short label "Oct '25" for compact chart axes. */
export function periodShort(period: string): string {
  const yy = period.slice(0, 2);
  const mm = Number(period.slice(2, 4));
  return `${(MONTHS[mm - 1] ?? "?").slice(0, 3)} '${yy}`;
}
