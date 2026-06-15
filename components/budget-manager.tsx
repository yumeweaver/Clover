"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { 
  Coins, Pencil, Plus, Trash2, CheckCircle2, AlertTriangle, XCircle, 
  Utensils, Home, Car, ShoppingBag, Gift, HelpCircle, Sparkles, FolderOpen
} from "lucide-react";
import { setMeta } from "@/lib/db";
import { getAllBundles, bundleToMonth, updateExpense, deleteExpense } from "@/lib/repo";
import * as repo from "@/lib/repo";
import { monthTotals } from "@/lib/calc";
import { useCurrency } from "@/hooks/use-currency";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { EditableAmount } from "@/components/editable";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

// Utility to get matching icon for common envelope categories
function getCategoryIcon(category: string) {
  const cat = category.toLowerCase();
  if (cat.includes("food") || cat.includes("eat") || cat.includes("grocer") || cat.includes("restaur")) {
    return <Utensils className="h-5 w-5" />;
  }
  if (cat.includes("rent") || cat.includes("home") || cat.includes("bill") || cat.includes("utilit")) {
    return <Home className="h-5 w-5" />;
  }
  if (cat.includes("travel") || cat.includes("transport") || cat.includes("car") || cat.includes("fuel") || cat.includes("bike")) {
    return <Car className="h-5 w-5" />;
  }
  if (cat.includes("shop") || cat.includes("cloth") || cat.includes("buy")) {
    return <ShoppingBag className="h-5 w-5" />;
  }
  if (cat.includes("gift") || cat.includes("fun") || cat.includes("entertain") || cat.includes("movi") || cat.includes("sub")) {
    return <Gift className="h-5 w-5" />;
  }
  return <FolderOpen className="h-5 w-5" />;
}

export function BudgetManager() {
  const { formatMain } = useCurrency();
  const bundles = useLiveQuery(() => getAllBundles(), [], undefined);
  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const [newCategory, setNewCategory] = React.useState("");
  const [newBudget, setNewBudget] = React.useState("");

  if (bundles === undefined) {
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  }

  const latestBundle = bundles[0] ?? null;
  if (!latestBundle) {
    return (
      <div className="mx-auto max-w-md p-6 text-center mt-12 space-y-4">
        <FolderOpen className="mx-auto h-12 w-12 text-muted-foreground" />
        <h2 className="text-xl font-semibold">No Month Created Yet</h2>
        <p className="text-sm text-muted-foreground">Please create or import a month on the Dashboard to start budgeting.</p>
      </div>
    );
  }

  // Aggregate expenses into Envelopes (grouped by category)
  const envelopeMap = new Map<string, {
    category: string;
    budgeted: number;
    spent: number;
    expenseIds: string[];
  }>();

  for (const exp of latestBundle.expenses) {
    const cat = exp.category.trim() || "Uncategorized";
    const existing = envelopeMap.get(cat);
    
    if (existing) {
      existing.budgeted += exp.budgeted || 0;
      existing.spent += exp.spent || 0;
      existing.expenseIds.push(exp.id);
    } else {
      envelopeMap.set(cat, {
        category: cat,
        budgeted: exp.budgeted || 0,
        spent: exp.spent || 0,
        expenseIds: [exp.id],
      });
    }
  }

  const envelopes = Array.from(envelopeMap.values());
  const totalBudget = envelopes.reduce((sum, env) => sum + env.budgeted, 0);
  const totalSpent = envelopes.reduce((sum, env) => sum + env.spent, 0);
  const totalRemaining = Math.max(0, totalBudget - totalSpent);
  const overallPct = totalBudget > 0 ? Math.min(100, (totalSpent / totalBudget) * 100) : 0;

  // Handle inline budget update for a specific envelope
  const handleUpdateBudget = async (env: typeof envelopes[0], newAmount: number) => {
    if (env.expenseIds.length === 0) return;
    
    // Set first item's budget to the new budget, and clear other items to avoid double counting
    const firstId = env.expenseIds[0];
    await updateExpense(firstId, { budgeted: newAmount });
    
    for (let i = 1; i < env.expenseIds.length; i++) {
      await updateExpense(env.expenseIds[i], { budgeted: null });
    }
  };

  // Create a new envelope (expense item with spent 0)
  const handleAddEnvelope = async () => {
    const budgetVal = parseFloat(newBudget) || 0;
    if (!newCategory.trim()) return;

    await repo.addExpense(latestBundle.month.id, {
      category: newCategory.trim(),
      budgeted: budgetVal > 0 ? budgetVal : null,
      spent: 0,
      date: null,
      notes: "Envelope created",
    });

    setNewCategory("");
    setNewBudget("");
    setAddDialogOpen(false);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-3xl">✉️</span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Envelope Budgeting</h1>
            <p className="text-xs text-muted-foreground">{latestBundle.month.label}</p>
          </div>
        </div>
      </div>

      {/* Global Allocation Status Card */}
      <Card className="bg-card/40 backdrop-blur-md border border-border/60">
        <CardContent className="p-6 grid gap-4 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border/50">
          <div className="space-y-1">
            <span className="text-xs text-muted-foreground uppercase font-semibold tracking-wider">Total Allocated</span>
            <div className="text-3xl font-extrabold text-primary tabular-nums">{formatMain(totalBudget)}</div>
          </div>
          <div className="space-y-1 pt-3 md:pt-0 md:pl-6">
            <span className="text-xs text-muted-foreground uppercase font-semibold tracking-wider">Total Spent</span>
            <div className="text-3xl font-extrabold text-foreground/80 tabular-nums">{formatMain(totalSpent)}</div>
          </div>
          <div className="space-y-1 pt-3 md:pt-0 md:pl-6">
            <span className="text-xs text-muted-foreground uppercase font-semibold tracking-wider">Total Remaining</span>
            <div className="text-3xl font-extrabold text-[hsl(var(--success))] tabular-nums">{formatMain(totalRemaining)}</div>
          </div>
        </CardContent>
      </Card>

      {/* Wide Add Envelope button */}
      <button
        onClick={() => setAddDialogOpen(true)}
        className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary/30 bg-primary/5 py-3.5 text-sm font-semibold text-primary transition-colors hover:border-primary/50 hover:bg-primary/10"
      >
        <Plus className="h-4 w-4" />
        Add Envelope
      </button>

      {/* Grid of Envelopes */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {envelopes.map((env) => {
          const ratio = env.budgeted > 0 ? env.spent / env.budgeted : 0;
          const remaining = env.budgeted - env.spent;
          const isOver = env.spent > env.budgeted;
          const isWarning = !isOver && ratio >= 0.8;

          // Theme classes for physical envelope representation
          let envelopeColor = "border-primary/20 bg-card/60";
          let badgeColor = "bg-primary/10 text-primary";
          let progressColor = "bg-primary";
          let statusIcon = <CheckCircle2 className="h-5 w-5 text-[hsl(var(--success))]" />;

          if (isOver) {
            envelopeColor = "border-destructive/40 bg-destructive/5 dark:bg-destructive/10";
            badgeColor = "bg-destructive/10 text-destructive";
            progressColor = "bg-destructive";
            statusIcon = <XCircle className="h-5 w-5 text-destructive" />;
          } else if (isWarning) {
            envelopeColor = "border-[hsl(var(--warning))]/40 bg-[hsl(var(--warning))]/5";
            badgeColor = "bg-[hsl(var(--warning))]/10 text-[hsl(var(--warning))]";
            progressColor = "bg-[hsl(var(--warning))]";
            statusIcon = <AlertTriangle className="h-5 w-5 text-[hsl(var(--warning))]" />;
          }

          return (
            <Card 
              key={env.category} 
              className={`relative overflow-hidden transition-all duration-300 hover:shadow-lg border-2 ${envelopeColor}`}
            >
              {/* Pocket Envelope Visual Top Flap Mimic */}
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-transparent via-border/10 to-transparent" />
              
              <CardContent className="p-5 space-y-4">
                {/* Header info */}
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className={`p-2 rounded-lg ${badgeColor}`}>
                      {getCategoryIcon(env.category)}
                    </div>
                    <div>
                      <h3 className="font-bold text-base leading-tight truncate max-w-[140px]">{env.category}</h3>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Envelope</p>
                    </div>
                  </div>
                  {statusIcon}
                </div>

                {/* Balances */}
                <div className="space-y-1.5 pt-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-muted-foreground">Remaining</span>
                    <span className={`text-lg font-bold tabular-nums ${isOver ? "text-destructive" : "text-foreground"}`}>
                      {formatMain(remaining)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Spent: {formatMain(env.spent)}</span>
                    <span>Allocated</span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-2">
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div 
                      className={`h-full rounded-full transition-all duration-500 ${progressColor}`}
                      style={{ width: `${Math.min(100, ratio * 100)}%` }}
                    />
                  </div>
                  
                  {/* Inline allocation editor */}
                  <div className="flex items-center justify-end gap-1 text-xs">
                    <div className="relative flex items-center border-b border-dashed border-muted-foreground/30 hover:border-primary pb-0.5 transition-colors">
                      <EditableAmount 
                        className="w-16 text-right p-0 pr-4 h-5 font-semibold text-primary border-none focus:ring-0 focus:bg-transparent"
                        value={env.budgeted}
                        onCommit={(n) => handleUpdateBudget(env, n)}
                      />
                      <Pencil className="absolute right-0 h-3 w-3 text-muted-foreground/40 pointer-events-none" />
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}

        {envelopes.length === 0 && (
          <div className="col-span-full py-12 text-center border-2 border-dashed rounded-xl">
            <Coins className="mx-auto h-10 w-10 text-muted-foreground" />
            <h3 className="mt-2 font-medium">No Envelopes Created</h3>
            <p className="text-xs text-muted-foreground mt-1">Create an envelope allocation to get started budgeting.</p>
          </div>
        )}
      </div>

      {/* Add Envelope Dialog */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Budget Envelope</DialogTitle>
            <DialogDescription>
              Allocate cash into a specific category pocket.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-3">
            <div className="space-y-2">
              <Label htmlFor="catName">Category Name</Label>
              <Input
                id="catName"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="e.g. Groceries, Transport"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="allocation">Monthly Allocation Amount</Label>
              <Input
                id="allocation"
                type="number"
                value={newBudget}
                onChange={(e) => setNewBudget(e.target.value)}
                placeholder="e.g. 250"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddEnvelope} disabled={!newCategory.trim()}>
              Create Envelope
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
