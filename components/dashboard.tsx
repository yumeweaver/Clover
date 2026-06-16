"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowRight, PiggyBank, TrendingDown, TrendingUp, Wallet, Plus, CalendarPlus, Banknote, ShoppingCart, Handshake, Target, LayoutDashboard, Layers } from "lucide-react";
import { getAllBundles, getSmileyLog, bundleToMonth, createMonth, type MonthBundle } from "@/lib/repo";
import { getMeta, setMeta } from "@/lib/db";
import {
  monthTotals,
  dpsDepositStatus,
  dpsMonthlyObligation,
  debtSummary,
} from "@/lib/calc";
import { periodShort } from "@/lib/utils";
import { useCurrency } from "@/hooks/use-currency";
import { Onboarding } from "@/components/onboarding";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { KpiCard } from "@/components/kpi-card";
import { ImportControl } from "@/components/import-control";
import {
  NetSavingsChart,
  IncomeExpenseChart,
  ImpulseChart,
  BalanceChart,
} from "@/components/charts";

export function Dashboard() {
  const bundles = useLiveQuery(() => getAllBundles(), [], undefined);
  const smileyLog = useLiveQuery(() => getSmileyLog(), [], undefined);
  const smileyGoal = useLiveQuery(() => getMeta<number | null>("smileyGoal", null), [], undefined);
  const exchangeRate = useLiveQuery(() => getMeta<number>("exchangeRate", 1), [], 1);
  const smileyAuto = useLiveQuery(() => getMeta<boolean>("smileyAuto", true), [], true);
  const onboardingComplete = useLiveQuery(() => getMeta<boolean>("onboardingComplete", false), [], undefined);
  const userName = useLiveQuery(() => getMeta<string>("userName", ""), [], "");
  const monthlyBudget = useLiveQuery(() => getMeta<number | null>("monthlyBudget", null), [], undefined);
  const { formatMain, formatGoal } = useCurrency();
  const [entryPickerOpen, setEntryPickerOpen] = React.useState(false);

  // Extract unique via methods
  const methods = React.useMemo(() => {
    if (!bundles) return [];
    const viaSet = new Set<string>();
    bundles.forEach(b => {
      b.incomes.forEach(i => i.via && viaSet.add(i.via));
      b.expenses.forEach(e => e.via && viaSet.add(e.via));
    });
    return Array.from(viaSet).sort();
  }, [bundles]);

  // Auto-complete onboarding if database is not empty (e.g. data has been synced)
  // Also require userName to be set — prevents re-triggering during a wipe sync
  React.useEffect(() => {
    if (bundles && bundles.length > 0 && userName && onboardingComplete === false) {
      setMeta("onboardingComplete", true);
    }
  }, [bundles, onboardingComplete, userName]);

  // Loading
  if (bundles === undefined || smileyGoal === undefined || onboardingComplete === undefined || monthlyBudget === undefined) {
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  }

  // Onboarding
  if (!onboardingComplete) {
    return <Onboarding onComplete={() => {}} />;
  }

  // First run
  if (bundles.length === 0) {
    return <EmptyState />;
  }

  // bundles are newest-first; charts want oldest-first.
  const chrono = [...bundles].reverse();
  const latest = bundles[0];
  const previous = bundles[1] ?? null;
  const t = monthTotals(bundleToMonth(latest));
  const dps = dpsDepositStatus(
    bundleToMonth(latest),
    previous ? bundleToMonth(previous) : null,
  );
  const dpsTarget = dpsMonthlyObligation(latest.accounts);
  const debt = debtSummary(latest.debts);

  const chartData = chrono.map((b) => {
    const mt = monthTotals(bundleToMonth(b));
    return {
      label: periodShort(b.month.period),
      period: b.month.period,
      net: mt.net,
      income: mt.income,
      expenses: mt.expenses,
      impulse: mt.impulse,
      balance: mt.balance,
    };
  });

  function goToMonth(period: string, tab?: string, filter?: string) {
    const params = new URLSearchParams();
    if (tab) params.set("tab", tab);
    if (filter) params.set("filter", filter);
    const qs = params.toString();
    window.location.href = `/months/${period}${qs ? `?${qs}` : ""}`;
  }

  // Auto mode: current total balance ÷ rate. Manual: sum of logged "added".
  const smileySaved = smileyAuto
    ? (exchangeRate > 0 ? Math.round(t.balance / exchangeRate) : 0)
    : (smileyLog ?? []).reduce((s, r) => s + (r.added || 0), 0);
  const smileyPct = (smileyGoal !== null && smileyGoal > 0) ? Math.min(100, (smileySaved / smileyGoal) * 100) : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <header className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
          <LayoutDashboard className="h-5 w-5" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{userName ? `Welcome, ${userName}` : "Dashboard"}</h1>
      </header>

      {/* KPIs */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="Total Balance"
          value={formatMain(t.balance)}
          icon={<Wallet className="h-4 w-4" />}
          onClick={() => goToMonth(latest.month.period, "accounts")}
        />
        <KpiCard
          label="Income"
          value={formatMain(t.income)}
          tone="positive"
          icon={<TrendingUp className="h-4 w-4" />}
          onClick={() => goToMonth(latest.month.period, "income")}
        />
        <KpiCard
          label="Expenses"
          value={formatMain(t.expenses)}
          tone="warning"
          icon={<TrendingDown className="h-4 w-4" />}
          onClick={() => goToMonth(latest.month.period, "expenses")}
        />
        <KpiCard
          label="Net Savings"
          value={formatMain(t.net)}
          sub={`${t.savingsRate}% savings rate`}
          tone={t.net >= 0 ? "positive" : "negative"}
          icon={<PiggyBank className="h-4 w-4" />}
        />
      </section>

      {/* Wide Add Entry button */}
      <button
        onClick={() => setEntryPickerOpen(true)}
        className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary/30 bg-primary/5 py-3.5 text-sm font-semibold text-primary transition-colors hover:border-primary/50 hover:bg-primary/10"
      >
        <Plus className="h-4 w-4" />
        Add entry
      </button>

      <Dialog open={entryPickerOpen} onOpenChange={setEntryPickerOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>What are you adding?</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            {[
              { tab: "income",   label: "Income",   icon: <Banknote className="h-6 w-6" />,      color: "text-[hsl(var(--success))]" },
              { tab: "expenses", label: "Expense",  icon: <ShoppingCart className="h-6 w-6" />,   color: "text-[hsl(var(--warning))]" },
              { tab: "debt",     label: "Debt",     icon: <Handshake className="h-6 w-6" />,      color: "text-destructive" },
              { tab: "goals",    label: "Goal",     icon: <Target className="h-6 w-6" />,         color: "text-primary" },
            ].map(({ tab, label, icon, color }) => (
              <button
                key={tab}
                onClick={() => {
                  setEntryPickerOpen(false);
                  window.location.href = `/months/${latest.month.period}?tab=${tab}&add=true`;
                }}
                className="flex flex-col items-center gap-2 rounded-xl border border-border p-5 transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <span className={color}>{icon}</span>
                <span className="text-sm font-medium">{label}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Charts */}
      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Net Savings</CardTitle></CardHeader>
          <CardContent><NetSavingsChart data={chartData} onPointClick={(p) => goToMonth(p)} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Income vs Expenses</CardTitle></CardHeader>
          <CardContent><IncomeExpenseChart data={chartData} onPointClick={(p) => goToMonth(p, "expenses")} /></CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Impulse Spending 🔴</CardTitle>
          </CardHeader>
          <CardContent><ImpulseChart data={chartData} onPointClick={(p) => goToMonth(p, "expenses", "impulse")} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Total Balance Growth</CardTitle></CardHeader>
          <CardContent><BalanceChart data={chartData} onPointClick={(p) => goToMonth(p, "accounts")} /></CardContent>
        </Card>
      </section>

      {/* DPS + Debt + Smiley + Budget */}
      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              DPS Deposits
              <span className="text-xs font-normal text-muted-foreground">{formatMain(dpsTarget)}/mo</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {dps.length === 0 ? (
              <p className="text-sm text-muted-foreground">No DPS accounts this month.</p>
            ) : (
              dps.map((d) => (
                <div key={d.name} className="flex items-center justify-between text-sm">
                  <span>{d.name}</span>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums text-muted-foreground">
                      {formatMain(d.deposited)} / {formatMain(d.required)}
                    </span>
                    <Badge variant={d.onTrack ? "success" : "warning"}>
                      {d.onTrack ? "On track" : previous ? "Behind" : "—"}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Credit & Debt</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-sm">
            <Row label="They owe me (D)" value={formatMain(debt.debt)} />
            <Row label="I owe (C)" value={formatMain(debt.credit)} />
            <div className="border-t pt-1.5">
              <Row label="Net" value={formatMain(debt.net)} bold />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Smiley Goal</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-end justify-between">
              <span className="text-2xl font-bold tabular-nums">{formatGoal(smileySaved)}</span>
              <span className="text-sm text-muted-foreground">{smileyGoal === null ? "Goal not set" : `of ${formatGoal(smileyGoal)}`}</span>
            </div>
            <Progress value={smileyPct} />
            <Link href="/smiley" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
              View tracker <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardContent>
        </Card>

        {/* Monthly Budget Card */}
        {(() => {
          const envBudget = latest.expenses.reduce((sum, exp) => sum + (exp.budgeted || 0), 0);
          const activeBudget = envBudget > 0 ? envBudget : monthlyBudget;
          const hasBudget = activeBudget !== null;
          const isOver = hasBudget && t.expenses > activeBudget;

          return (
            <Card className={isOver ? "border-destructive bg-destructive/5" : ""}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-base">
                  Monthly Budget
                  <span className="text-xs font-normal text-muted-foreground">
                    {!hasBudget ? "—" : `${formatMain(activeBudget)}/mo`}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {!hasBudget ? (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">No budget configured.</p>
                    <Link href="/budget" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                      Configure budget <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-end justify-between">
                      <span className="text-2xl font-bold tabular-nums">{formatMain(t.expenses)}</span>
                      <span className="text-sm text-muted-foreground">spent of {formatMain(activeBudget)}</span>
                    </div>
                    <Progress 
                      value={Math.min(100, (t.expenses / activeBudget) * 100)} 
                      className="h-2"
                    />
                    <Link href="/budget" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                      View budget limit <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })()}
      </section>

      {/* Methods list */}
      {methods.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Payment Methods</h2>
          <div className="flex flex-wrap gap-2">
            {methods.map(m => (
              <Link key={m} href={`/methods/${encodeURIComponent(m)}`}>
                <Badge variant="outline" className="px-3 py-1.5 text-sm hover:bg-accent transition-colors">
                  <Layers className="h-3.5 w-3.5 mr-1.5 text-primary" /> {m}
                </Badge>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Month list */}
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">All Months</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {bundles.map((b) => {
            const mt = monthTotals(bundleToMonth(b));
            return (
              <Link key={b.month.id} href={`/months/${b.month.period}`}>
                <Card className="transition-colors hover:bg-accent">
                  <CardContent className="flex items-center justify-between p-4">
                    <div>
                      <div className="font-medium">{b.month.label}</div>
                      <div className="text-xs text-muted-foreground">{formatMain(mt.balance)} balance</div>
                    </div>
                    <div className="text-right">
                      <div className={`text-sm font-semibold tabular-nums ${mt.net >= 0 ? "text-[hsl(var(--success))]" : "text-destructive"}`}>
                        {mt.net >= 0 ? "+" : ""}{formatMain(mt.net)}
                      </div>
                      <div className="text-xs text-muted-foreground">{mt.savingsRate}%</div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={`tabular-nums ${bold ? "font-semibold" : ""}`}>{value}</span>
    </div>
  );
}

function EmptyState() {
  const router = useRouter();
  const today = new Date();
  const [selectedMonth, setSelectedMonth] = React.useState(today.getMonth() + 1);
  const [selectedYear, setSelectedYear] = React.useState(today.getFullYear());
  const [creating, setCreating] = React.useState(false);

  const MONTHS = [
    "January","February","March","April","May","June",
    "July","August","September","October","November","December",
  ];

  // Offer current year ± 1
  const years = [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1];

  async function handleCreate() {
    setCreating(true);
    try {
      const period = await createMonth(selectedYear, selectedMonth);
      router.push(`/months/${period}`);
    } catch (err) {
      const { toast } = await import("sonner");
      toast.error("Could not create month", {
        description: String(err instanceof Error ? err.message : err),
      });
      setCreating(false);
    }
  }

  return (
    <div className="flex min-h-[80vh] items-center justify-center p-4">
      <Card className="w-full max-w-xl border-none shadow-2xl bg-card/80 backdrop-blur-xl animate-in fade-in slide-in-from-bottom-4">
        <CardHeader className="text-center space-y-2 pb-6">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-4xl">
            🎉
          </div>
          <CardTitle className="text-3xl font-bold tracking-tight">You're all set!</CardTitle>
          <CardDescription className="text-base">
            How would you like to start your Clover experience?
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid w-full gap-4 sm:grid-cols-2">
        {/* Create New Month */}
        <Card className="text-left">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarPlus className="h-5 w-5 text-primary" />
              Create New Month
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Start fresh with an empty month to fill in manually.
            </p>
            <div className="flex gap-2">
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {MONTHS.map((m, i) => (
                  <option key={i} value={i + 1}>{m}</option>
                ))}
              </select>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="w-24 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {years.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <Button className="w-full" onClick={handleCreate} disabled={creating}>
              {creating ? <Plus className="animate-spin" /> : <Plus />}
              Create {MONTHS[selectedMonth - 1]} {selectedYear}
            </Button>
          </CardContent>
        </Card>

        {/* Import Obsidian Files */}
        <Card className="text-left">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <span className="text-lg">📝</span>
              Import Obsidian Files
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Import your existing{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs">YYMM Month.md</code> and{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs">Smiley.md</code> files.
            </p>
            <ImportControl label="Import your files" />
            <p className="text-xs text-muted-foreground">
              Tip: select all the <code>.md</code> files at once.
            </p>
          </CardContent>
        </Card>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
