"use client";

import * as React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft, ChevronRight, TrendingUp, TrendingDown, Handshake, CalendarDays } from "lucide-react";
import { getCalendarEntries, type CalendarEntry } from "@/lib/repo";
import { useCurrency } from "@/hooks/use-currency";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const MONTHS = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];
const DAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number) {
  return new Date(year, month - 1, 1).getDay();
}

function formatDay(date: string): number {
  return parseInt(date.split("-")[2], 10);
}

function formatDateLabel(date: string): string {
  const d = new Date(date + "T00:00:00");
  return d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
}

export function CalendarView() {
  const { formatMain } = useCurrency();
  const today = new Date();
  const [viewYear, setViewYear] = React.useState(today.getFullYear());
  const [viewMonth, setViewMonth] = React.useState(today.getMonth() + 1);
  const [selectedDay, setSelectedDay] = React.useState<number | null>(null);

  const entries = useLiveQuery(
    () => getCalendarEntries(viewYear, viewMonth),
    [viewYear, viewMonth],
    undefined,
  );

  function goToPrevMonth() {
    setSelectedDay(null);
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear(viewYear - 1);
    } else {
      setViewMonth(viewMonth - 1);
    }
  }

  function goToNextMonth() {
    setSelectedDay(null);
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear(viewYear + 1);
    } else {
      setViewMonth(viewMonth + 1);
    }
  }

  function goToToday() {
    setSelectedDay(null);
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth() + 1);
  }

  // Build set of days that have entries
  const daysWithEntries = React.useMemo(() => {
    if (!entries) return new Set<number>();
    const set = new Set<number>();
    for (const e of entries) {
      if (e.date) set.add(formatDay(e.date));
    }
    return set;
  }, [entries]);

  // Filter entries based on selected day
  const filteredEntries = React.useMemo(() => {
    if (!entries) return [];
    if (selectedDay === null) return entries;
    const dayStr = `${viewYear}-${String(viewMonth).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`;
    return entries.filter(e => e.date === dayStr);
  }, [entries, selectedDay, viewYear, viewMonth]);

  // Group entries by date
  const groupedEntries = React.useMemo(() => {
    const groups = new Map<string, CalendarEntry[]>();
    for (const e of filteredEntries) {
      const key = e.date ?? "undated";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(e);
    }
    return groups;
  }, [filteredEntries]);

  // Calendar grid data
  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfWeek(viewYear, viewMonth);
  const todayDay = (viewYear === today.getFullYear() && viewMonth === today.getMonth() + 1) ? today.getDate() : null;

  // Totals for the viewed period
  const totals = React.useMemo(() => {
    let income = 0, expense = 0;
    for (const e of filteredEntries) {
      if (e.type === "income") income += e.amount;
      else if (e.type === "expense") expense += e.amount;
    }
    return { income, expense, net: income - expense };
  }, [filteredEntries]);

  if (entries === undefined) {
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <header className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
          <CalendarDays className="h-5 w-5" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Calendar</h1>
      </header>

      {/* Month Calendar Widget */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="icon" onClick={goToPrevMonth} aria-label="Previous month">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <button onClick={goToToday} className="text-base font-semibold hover:text-primary transition-colors">
              {MONTHS[viewMonth - 1]} {viewYear}
            </button>
            <Button variant="ghost" size="icon" onClick={goToNextMonth} aria-label="Next month">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {/* Day headers */}
          <div className="grid grid-cols-7 mb-1">
            {DAYS.map(d => (
              <div key={d} className="text-center text-xs font-medium text-muted-foreground py-1">
                {d}
              </div>
            ))}
          </div>
          {/* Day grid */}
          <div className="grid grid-cols-7">
            {/* Empty cells for days before the 1st */}
            {Array.from({ length: firstDay }).map((_, i) => (
              <div key={`empty-${i}`} className="p-1" />
            ))}
            {/* Day cells */}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const day = i + 1;
              const isToday = day === todayDay;
              const isSelected = day === selectedDay;
              const hasEntries = daysWithEntries.has(day);
              return (
                <button
                  key={day}
                  onClick={() => setSelectedDay(isSelected ? null : day)}
                  className={cn(
                    "relative flex flex-col items-center justify-center rounded-lg p-1.5 text-sm transition-colors",
                    isSelected
                      ? "bg-primary text-primary-foreground"
                      : isToday
                        ? "bg-accent font-semibold text-accent-foreground"
                        : "hover:bg-muted",
                  )}
                >
                  <span className="tabular-nums">{day}</span>
                  {hasEntries && (
                    <span className={cn(
                      "absolute bottom-0.5 h-1 w-1 rounded-full",
                      isSelected ? "bg-primary-foreground" : "bg-primary",
                    )} />
                  )}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Summary strip */}
      {filteredEntries.length > 0 && (
        <div className="mt-4 flex flex-wrap justify-between gap-4 border-t pt-4">
          <MiniStat label="Income" value={formatMain(totals.income)} className="text-[hsl(var(--success))]" />
          <MiniStat label="Expenses" value={formatMain(totals.expense)} className="text-[hsl(var(--warning))]" />
          <MiniStat label="Net" value={formatMain(totals.net)} className={totals.net >= 0 ? "text-[hsl(var(--success))]" : "text-destructive"} />
        </div>
      )}

      {/* Entry List */}
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {selectedDay
            ? formatDateLabel(`${viewYear}-${String(viewMonth).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`)
            : `All entries · ${MONTHS[viewMonth - 1]} ${viewYear}`}
        </h2>

        {filteredEntries.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              {selectedDay
                ? "No entries for this day."
                : "No dated entries this month. Assign dates to your incomes, expenses, and debts in the month detail page."}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {Array.from(groupedEntries.entries()).map(([date, group]) => (
              <div key={date}>
                <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">
                  {date === "undated" ? "Undated" : formatDateLabel(date)}
                </h3>
                <div className="space-y-1.5">
                  {group.map(entry => (
                    <EntryRow key={entry.id} entry={entry} formatMain={formatMain} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function EntryRow({ entry, formatMain }: { entry: CalendarEntry, formatMain: (val: number) => string }) {
  const typeConfig = {
    income: { icon: TrendingUp, badge: "Income", color: "text-[hsl(var(--success))]", badgeVariant: "success" as const },
    expense: { icon: TrendingDown, badge: "Expense", color: "text-[hsl(var(--warning))]", badgeVariant: "warning" as const },
    debt: { icon: Handshake, badge: entry.debtKind === "C" ? "I owe" : "Owed to me", color: "text-muted-foreground", badgeVariant: "secondary" as const },
  };
  const cfg = typeConfig[entry.type];
  const Icon = cfg.icon;

  return (
    <Card className="transition-colors hover:bg-accent/50">
      <CardContent className="flex items-center justify-between p-3">
        <div className="flex items-center gap-3">
          <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted", cfg.color)}>
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">{entry.label}</span>
              {entry.isImpulse && <Badge variant="destructive" className="text-[10px] px-1 py-0">🔴 Impulse</Badge>}
            </div>
            {entry.notes && (
              <p className="text-xs text-muted-foreground line-clamp-1">{entry.notes}</p>
            )}
          </div>
        </div>
        <div className="text-right">
          <div className={cn("text-sm font-semibold tabular-nums", cfg.color)}>
            {entry.type === "income" ? "+" : entry.type === "expense" ? "-" : ""}{formatMain(entry.amount)}
          </div>
          {entry.monthPeriod && (
            <Link
              href={`/months/${entry.monthPeriod}`}
              className="text-[10px] text-muted-foreground hover:text-primary hover:underline"
            >
              View month →
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function MiniStat({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <Card>
      <CardContent className="px-3 py-2 text-center">
        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
        <div className={cn("text-sm font-semibold tabular-nums", className)}>{value}</div>
      </CardContent>
    </Card>
  );
}
