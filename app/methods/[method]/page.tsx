"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Banknote, ShoppingCart, TrendingDown, TrendingUp, Layers, PiggyBank } from "lucide-react";
import { db } from "@/lib/db";
import { getAllBundles, getCalendarEntries, bundleToMonth, CalendarEntry } from "@/lib/repo";
import { useCurrency } from "@/hooks/use-currency";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { colorThemes, getAccountIcon } from "@/components/month-detail";

export default function MethodHistoryPage() {
  const params = useParams();
  const router = useRouter();
  const method = decodeURIComponent(params.method as string);
  const { formatMain } = useCurrency();

  const account = useLiveQuery(async () => {
    const all = await db.accounts.toArray();
    return all.find(a => a.name === method) || null;
  }, [method]);

  const iconElement = React.useMemo(() => {
    if (!account) return <Layers className="h-5 w-5 text-primary shrink-0" />;
    const emoji = account.emoji || "Wallet";
    return (
      <div className="p-1.5 rounded-lg shrink-0 bg-primary/10 text-primary" title="Account Icon">
        {getAccountIcon(emoji)}
      </div>
    );
  }, [account]);

  const data = useLiveQuery(async () => {
    const allMonths = await db.months.toArray();
    // Sort months newest first
    allMonths.sort((a, b) => b.period.localeCompare(a.period));

    const [incomes, expenses] = await Promise.all([
      db.incomes.where("via").equals(method).toArray(),
      db.expenses.where("via").equals(method).toArray(),
    ]);

    const monthMap = new Map<string, typeof allMonths[0]>();
    for (const m of allMonths) monthMap.set(m.id, m);

    // Group entries by monthId
    const groups: Record<string, {
      month: typeof allMonths[0],
      incomes: typeof incomes,
      expenses: typeof expenses,
      totalIncome: number,
      totalExpense: number
    }> = {};

    for (const m of allMonths) {
      groups[m.id] = {
        month: m,
        incomes: [],
        expenses: [],
        totalIncome: 0,
        totalExpense: 0
      };
    }

    for (const inc of incomes) {
      if (groups[inc.monthId]) {
        groups[inc.monthId].incomes.push(inc);
        groups[inc.monthId].totalIncome += inc.received || 0;
      }
    }

    for (const exp of expenses) {
      if (groups[exp.monthId]) {
        groups[exp.monthId].expenses.push(exp);
        groups[exp.monthId].totalExpense += exp.spent || 0;
      }
    }

    // Filter out months that have 0 transactions for this method
    const activeGroups = allMonths
      .map(m => groups[m.id])
      .filter(g => g.incomes.length > 0 || g.expenses.length > 0);

    const overallIncome = activeGroups.reduce((sum, g) => sum + g.totalIncome, 0);
    const overallExpense = activeGroups.reduce((sum, g) => sum + g.totalExpense, 0);

    return { groups: activeGroups, overallIncome, overallExpense };
  }, [method]);

  if (data === undefined) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-6 pb-20">
      <div className="relative flex items-center justify-center py-2">
        <Button onClick={() => router.back()} variant="ghost" size="icon" className="absolute left-0">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="text-xl font-bold tracking-tight px-1 flex items-center gap-2">
          {iconElement} {method} History
        </h1>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Card className="bg-success/5 border-success/20">
          <CardContent className="p-4 text-center">
            <div className="text-xs text-muted-foreground font-medium uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
              <TrendingUp className="h-3 w-3 text-success" /> Total In
            </div>
            <div className="text-xl font-bold text-success">{formatMain(data.overallIncome)}</div>
          </CardContent>
        </Card>
        <Card className="bg-warning/5 border-warning/20">
          <CardContent className="p-4 text-center">
            <div className="text-xs text-muted-foreground font-medium uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
              <TrendingDown className="h-3 w-3 text-warning" /> Total Out
            </div>
            <div className="text-xl font-bold text-warning">{formatMain(data.overallExpense)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <div className="text-xs text-muted-foreground font-medium uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
              <PiggyBank className="h-3 w-3 text-primary" />
              Net Flow
            </div>
            <div className={`text-xl font-bold ${data.overallIncome >= data.overallExpense ? "text-success" : "text-destructive"}`}>
              {data.overallIncome >= data.overallExpense ? "+" : ""}{formatMain(data.overallIncome - data.overallExpense)}
            </div>
          </CardContent>
        </Card>
      </div>

      {data.groups.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground border border-dashed rounded-xl">
          <Layers className="h-8 w-8 mx-auto mb-3 opacity-20" />
          <p>No transaction history found for {method}.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {data.groups.map(g => (
            <Card key={g.month.id} className="overflow-hidden">
              <Link href={`/months/${g.month.period}`} className="block hover:bg-muted/50 transition-colors">
                <CardHeader className="bg-muted/30 py-3 px-4 border-b">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{g.month.label}</CardTitle>
                    <div className="flex gap-3 text-sm font-medium">
                      {g.totalIncome > 0 && <span className="text-success">+{formatMain(g.totalIncome)}</span>}
                      {g.totalExpense > 0 && <span className="text-warning">-{formatMain(g.totalExpense)}</span>}
                    </div>
                  </div>
                </CardHeader>
              </Link>
              <CardContent className="p-0">
                <div className="divide-y divide-border/50">
                  {/* Process all entries for this month, sorted by date (newest first) or sort key */}
                  {[
                    ...g.incomes.map(inc => ({ ...inc, _type: 'income' as const, _amt: inc.received, _label: inc.source || "Income" })),
                    ...g.expenses.map(exp => ({ ...exp, _type: 'expense' as const, _amt: exp.spent, _label: exp.category || "Expense" }))
                  ]
                  .sort((a, b) => {
                    if (a.date && b.date) return b.date.localeCompare(a.date);
                    return b.sort - a.sort;
                  })
                  .map(entry => (
                    <Link 
                      key={`${entry._type}-${entry.id}`} 
                      href={`/months/${g.month.period}?tab=${entry._type === 'income' ? 'income' : 'expenses'}`}
                      className="flex items-center justify-between p-3 px-4 hover:bg-muted/20 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className={`flex h-8 w-8 items-center justify-center rounded-full shrink-0 ${
                          entry._type === 'income' ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'
                        }`}>
                          {entry._type === 'income' ? <Banknote className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
                        </div>
                        <div>
                          <div className="font-medium text-sm">{entry._label}</div>
                          <div className="text-xs text-muted-foreground flex gap-2">
                            {entry.date ? entry.date : <span className="italic">No date</span>}
                            {entry.notes && <span className="line-clamp-1 opacity-75">• {entry.notes}</span>}
                          </div>
                        </div>
                      </div>
                      <div className={`font-semibold tabular-nums ${entry._type === 'income' ? 'text-success' : 'text-foreground'}`}>
                        {entry._type === 'expense' ? "-" : "+"}{formatMain(entry._amt || 0)}
                      </div>
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
