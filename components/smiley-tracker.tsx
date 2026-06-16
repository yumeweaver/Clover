"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, Plus, RefreshCw, Trash2, Loader2, Pencil, Target } from "lucide-react";
import { toast } from "sonner";
import {
  getSmileyLog,
  addSmileyEntry,
  updateSmileyEntry,
  deleteSmileyEntry,
  getAllBundles,
  bundleToMonth,
} from "@/lib/repo";
import { monthTotals, smileyFromBalances } from "@/lib/calc";
import { getMeta, setMeta } from "@/lib/db";
import { refreshRate } from "@/lib/fx";
import { queueSync } from "@/lib/sync";
import { cn } from "@/lib/utils";
import { useCurrency, formatCurrency } from "@/hooks/use-currency";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { EditableText, EditableAmount } from "@/components/editable";

interface MicroGoal {
  amount: number;
  label: string;
}

export function SmileyTracker() {
  const { formatMain, formatGoal, mainCurrency, goalCurrency } = useCurrency();
  const bundles = useLiveQuery(() => getAllBundles(), [], undefined);
  const manualLog = useLiveQuery(() => getSmileyLog(), [], undefined);
  const goal = useLiveQuery(() => getMeta<number | null>("smileyGoal", null), [], undefined);
  const rate = useLiveQuery(() => getMeta<number>("exchangeRate", 1), [], 1);
  const micro = useLiveQuery(() => getMeta<MicroGoal[]>("smileyMicroGoals", []), [], []);
  const auto = useLiveQuery(() => getMeta<boolean>("smileyAuto", true), [], true);

  const main = useLiveQuery(() => getMeta<string>("mainCurrency", "BDT"), [], undefined);
  const goalCurr = useLiveQuery(() => getMeta<string>("goalCurrency", "USD"), [], undefined);
  const [fetching, setFetching] = React.useState(false);

  const updateRate = React.useCallback(async () => {
    if (!main || !goalCurr) return;
    setFetching(true);
    try {
      const r = await refreshRate(main, goalCurr);
      toast.success(`Rate updated: ${formatCurrency(r, main)} / 1 ${goalCurr}`);
      queueSync();
    } catch {
      toast.error("Couldn't fetch live rate", { description: "Using your saved rate. Check your connection." });
    } finally {
      setFetching(false);
    }
  }, [main, goalCurr]);

  React.useEffect(() => {
    updateRate();
  }, [updateRate]);

  if (bundles === undefined || manualLog === undefined || goal === undefined || main === undefined || goalCurr === undefined) {
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  }

  const handleGoalCommit = async (n: number | null) => {
    const newGoal = n || 1300;
    
    // Divide main savings goal by 10 to create 10 dynamic micro goals
    const steps = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0];
    const generatedMicro = steps.map(pct => ({
      amount: Math.round(newGoal * pct),
      achieved: false,
      label: `Save ${Math.round(newGoal * pct)}`
    }));
    
    await setMeta("smileyMicroGoals", generatedMicro);
    await setMeta("smileyGoal", newGoal);
    queueSync();
  };

  if (goal === null) {
    return (
      <div className="mx-auto max-w-md p-6 text-center space-y-6 mt-12">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Target className="h-8 w-8" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Set your Savings Goal</h1>
          <p className="mt-2 text-sm text-muted-foreground">How much are you aiming to save?</p>
        </div>
        <form onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const v = parseFloat(fd.get("goal") as string);
          if (v > 0) {
            await handleGoalCommit(v);
          }
        }} className="space-y-4">
          <Input name="goal" type="number" placeholder="e.g., 1300" required autoFocus className="text-center text-lg h-12" />
          <button type="submit" className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-primary py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
            Start tracking
          </button>
        </form>
      </div>
    );
  }

  // Auto: derive from each month's balance (oldest-first) ÷ rate.
  const chrono = [...bundles].reverse().map((b) => ({
    label: b.month.label,
    balance: monthTotals(bundleToMonth(b)).balance,
  }));
  const derived = smileyFromBalances(chrono, rate);

  // Manual: recompute running totals from `added`.
  let running = 0;
  const manualRows = manualLog.map((r) => {
    running = Math.round((running + (r.added || 0)) * 100) / 100;
    return { ...r, computedTotal: running };
  });

  const saved = auto ? derived.saved : running;
  const remaining = Math.max(0, goal - saved);
  const pct = goal > 0 ? Math.min(100, (saved / goal) * 100) : 0;



  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <header className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
          <Target className="h-5 w-5" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Goal</h1>
      </header>

      {/* Goal progress */}
      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex items-end justify-between">
            <div>
              <div className="text-3xl font-bold tabular-nums">{formatGoal(saved)}</div>
              <div className="text-sm text-muted-foreground">saved of {formatGoal(goal)} goal</div>
            </div>
            <div className="text-right">
              <div className="text-lg font-semibold tabular-nums text-[hsl(var(--success))]">{pct.toFixed(1)}%</div>
              <div className="text-sm text-muted-foreground">{formatGoal(remaining)} to go</div>
            </div>
          </div>
          <Progress value={pct} className="h-3" />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm pt-2">
            <span className="flex items-center gap-2">
              <span className="text-muted-foreground font-medium">Goal</span>
              <div className="relative flex items-center border-b border-dashed border-muted-foreground/50 hover:border-primary transition-colors pb-0.5">
                <EditableAmount className="w-20 text-left p-0 pr-5 h-6 text-primary font-semibold border-none focus:ring-0 focus:bg-transparent" value={goal} onCommit={handleGoalCommit} />
                <Pencil className="absolute right-0 h-3.5 w-3.5 text-muted-foreground/50 pointer-events-none" />
              </div>
            </span>
            <span className="flex items-center gap-2">
              <span className="text-muted-foreground font-medium">Rate</span>
              <div className="relative flex items-center border-b border-dashed border-muted-foreground/50 hover:border-primary transition-colors pb-0.5">
                <EditableAmount className="w-16 text-left p-0 pr-5 h-6 text-primary font-semibold border-none focus:ring-0 focus:bg-transparent" value={rate} onCommit={(n) => { setMeta("exchangeRate", n || 1); queueSync(); }} />
                <Pencil className="absolute right-0 h-3.5 w-3.5 text-muted-foreground/50 pointer-events-none" />
              </div>
            </span>
            <button
              onClick={updateRate}
              disabled={fetching}
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium hover:bg-accent disabled:opacity-50 transition-all ml-auto"
            >
              {fetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Update live rate
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Auto-sync toggle */}
      <Card>
        <CardContent className="flex items-center justify-between p-4">
          <div>
            <Label className="text-sm">Auto-sync from monthly balances</Label>
            <p className="text-xs text-muted-foreground">
              {auto
                ? "Each month = total balance ÷ rate, computed automatically."
                : "Manual log — you enter each month's $ amount."}
            </p>
          </div>
          <Switch checked={auto} onCheckedChange={(v) => { setMeta("smileyAuto", v); queueSync(); }} />
        </CardContent>
      </Card>

      {/* Micro goals */}
      {micro.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Micro-Goals</CardTitle></CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {micro.map((g) => {
                const done = saved >= g.amount;
                return (
                  <span
                    key={g.amount}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm",
                      done ? "border-transparent bg-[hsl(var(--success))] text-white" : "text-muted-foreground",
                    )}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : null}
                    {formatGoal(g.amount)}
                  </span>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Monthly log */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Monthly Log {auto && <span className="ml-1 text-xs font-normal text-muted-foreground">(auto)</span>}</CardTitle>
        </CardHeader>
        <CardContent className="p-2">
          {auto ? (
            <>
              <div className="mb-1 flex items-center gap-2 px-2 text-[11px] uppercase tracking-wide text-muted-foreground">
                <span className="flex-1">Month</span>
                <span className="w-24 text-right">Balance</span>
                <span className="w-20 text-right">Added</span>
                <span className="w-20 text-right">Total</span>
              </div>
              <div className="divide-y">
                {derived.log.map((r, i) => (
                  <div key={i} className="flex items-center gap-2 px-2 py-2 text-sm">
                    <span className="flex-1">{r.label}</span>
                    <span className="w-24 text-right tabular-nums text-muted-foreground">{formatMain(r.balanceBdt)}</span>
                    <span className={cn("w-20 text-right tabular-nums", r.added >= 0 ? "text-[hsl(var(--success))]" : "text-destructive")}>
                      {r.added >= 0 ? "+" : ""}{formatGoal(r.added)}
                    </span>
                    <span className="w-20 text-right font-medium tabular-nums">{formatGoal(r.total)}</span>
                  </div>
                ))}
                {derived.log.length === 0 && (
                  <p className="px-2 py-4 text-center text-sm text-muted-foreground">
                    No months yet — import or add a month and it appears here automatically.
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="mb-1 flex items-center gap-2 px-2 text-[11px] uppercase tracking-wide text-muted-foreground">
                <span className="flex-1">Month</span>
                <span className="w-24 text-right">Added</span>
                <span className="w-24 text-right">Total</span>
                <span className="w-8" />
              </div>
              <div className="divide-y">
                {manualRows.map((r) => (
                  <div key={r.id} className="flex items-center gap-2 py-1">
                    <EditableText className="flex-1" value={r.label} placeholder="Month" onCommit={(v) => updateSmileyEntry(r.id, { label: v })} />
                    <EditableAmount className="w-24" value={r.added} onCommit={(n) => updateSmileyEntry(r.id, { added: n })} />
                    <span className="w-24 px-2 text-right text-sm font-medium tabular-nums">{formatGoal(r.computedTotal)}</span>
                    <button onClick={() => deleteSmileyEntry(r.id)} className="w-8 rounded-md p-1.5 text-muted-foreground opacity-60 hover:text-destructive hover:opacity-100">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
              <button onClick={() => addSmileyEntry()} className="mt-1 flex w-full items-center gap-2 px-2 py-2.5 text-sm font-medium text-primary hover:bg-accent/50">
                <Plus className="h-4 w-4" /> Add month
              </button>
            </>
          )}
        </CardContent>
      </Card>

      {bundles.length === 0 && auto && (
        <p className="text-center text-sm text-muted-foreground">
          No months yet. Add a month to get started.
        </p>
      )}
    </div>
  );
}

