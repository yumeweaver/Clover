"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { 
  Coins, Pencil, Plus, Trash2, CheckCircle2, AlertTriangle, XCircle, 
  Utensils, Home, Car, ShoppingBag, Gift, HelpCircle, Sparkles, FolderOpen,
  ArrowLeft, TrendingDown, PiggyBank,
  Pizza, Coffee, CupSoda, Wine, Beef, Cake, IceCream, Apple,
  Lightbulb, Droplet, Tv, Wifi, Plug, Key, Wrench,
  Bike, Bus, Plane, Train, Fuel, MapPin,
  ShoppingCart, Tag, Shirt, Glasses, Watch, Package,
  Gamepad2, Film, Music, Popcorn, PartyPopper, Camera, Ticket, Compass,
  Heart, Dumbbell, Pill, Stethoscope, Brain, Smile, Baby,
  BookOpen, GraduationCap, Laptop, Briefcase, Printer, Calculator, FileText, Globe,
  CreditCard, Wallet, Banknote, TrendingUp, Percent, DollarSign,
  Umbrella, Luggage, TreePine, Settings
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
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

const lucideIconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  Utensils, Pizza, Coffee, CupSoda, Wine, Beef, Cake, IceCream, Apple,
  Home, Lightbulb, Droplet, Tv, Wifi, Plug, Trash2, Key, Wrench,
  Car, Bike, Bus, Plane, Train, Fuel, MapPin,
  ShoppingBag, ShoppingCart, Tag, Shirt, Glasses, Watch, Sparkles, Package, Gift,
  Gamepad2, Film, Music, Popcorn, PartyPopper, Camera, Ticket, Compass,
  Heart, Dumbbell, Pill, Stethoscope, Brain, Smile, Baby,
  BookOpen, GraduationCap, Laptop, Briefcase, Printer, Calculator, FileText, Globe,
  Coins, PiggyBank, CreditCard, Wallet, Banknote, TrendingUp, Percent, DollarSign,
  Umbrella, Luggage, TreePine, HelpCircle, FolderOpen, Settings
};

function getEnvelopeIcon(iconName?: string, categoryName: string = "") {
  if (iconName && !lucideIconMap[iconName]) {
    return <span className="text-xl font-normal leading-none shrink-0">{iconName}</span>;
  }
  const IconComp = iconName ? lucideIconMap[iconName] : null;
  if (IconComp) {
    return <IconComp className="h-5 w-5" />;
  }
  return getCategoryIcon(categoryName);
}

const colorThemes: Record<string, { border: string; bg: string; text: string; progress: string; badge: string }> = {
  blue: {
    border: "border-blue-500/30 dark:border-blue-500/40 hover:border-blue-500/60",
    bg: "bg-blue-500/5 dark:bg-blue-500/10",
    text: "text-blue-500",
    progress: "bg-blue-500",
    badge: "bg-blue-500/10 text-blue-500",
  },
  green: {
    border: "border-emerald-500/30 dark:border-emerald-500/40 hover:border-emerald-500/60",
    bg: "bg-emerald-500/5 dark:bg-emerald-500/10",
    text: "text-emerald-500",
    progress: "bg-emerald-500",
    badge: "bg-emerald-500/10 text-emerald-500",
  },
  purple: {
    border: "border-purple-500/30 dark:border-purple-500/40 hover:border-purple-500/60",
    bg: "bg-purple-500/5 dark:bg-purple-500/10",
    text: "text-purple-500",
    progress: "bg-purple-500",
    badge: "bg-purple-500/10 text-purple-500",
  },
  teal: {
    border: "border-teal-500/30 dark:border-teal-500/40 hover:border-teal-500/60",
    bg: "bg-teal-500/5 dark:bg-teal-500/10",
    text: "text-teal-500",
    progress: "bg-teal-500",
    badge: "bg-teal-500/10 text-teal-500",
  },
  orange: {
    border: "border-orange-500/30 dark:border-orange-500/40 hover:border-orange-500/60",
    bg: "bg-orange-500/5 dark:bg-orange-500/10",
    text: "text-orange-500",
    progress: "bg-orange-500",
    badge: "bg-orange-500/10 text-orange-500",
  },
  pink: {
    border: "border-pink-500/30 dark:border-pink-500/40 hover:border-pink-500/60",
    bg: "bg-pink-500/5 dark:bg-pink-500/10",
    text: "text-pink-500",
    progress: "bg-pink-500",
    badge: "bg-pink-500/10 text-pink-500",
  },
  gray: {
    border: "border-slate-500/30 dark:border-slate-500/40 hover:border-slate-500/60",
    bg: "bg-slate-500/5 dark:bg-slate-500/10",
    text: "text-slate-500",
    progress: "bg-slate-500",
    badge: "bg-slate-500/10 text-slate-500",
  },
};

export function BudgetManager() {
  const { formatMain } = useCurrency();
  const bundles = useLiveQuery(() => getAllBundles(), [], undefined);
  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const [newCategory, setNewCategory] = React.useState("");
  const [newBudget, setNewBudget] = React.useState("");
  const [newColor, setNewColor] = React.useState("blue");
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false);
  const [deleteCategory, setDeleteCategory] = React.useState("");
  const [deleteIds, setDeleteIds] = React.useState<string[]>([]);
  const [newIcon, setNewIcon] = React.useState("FolderOpen");
  const [emojiInput, setEmojiInput] = React.useState("");

  const router = useRouter();
  const searchParams = useSearchParams();
  const activeCategory = searchParams.get("category");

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
    color?: string;
    icon?: string;
    expenseIds: string[];
  }>();

  for (const exp of latestBundle.expenses) {
    const cat = exp.category.trim() || "Uncategorized";
    const existing = envelopeMap.get(cat);
    
    if (existing) {
      existing.budgeted += exp.budgeted || 0;
      existing.spent += exp.spent || 0;
      existing.expenseIds.push(exp.id);
      if (!existing.color && exp.color) {
        existing.color = exp.color;
      }
      if (!existing.icon && exp.icon) {
        existing.icon = exp.icon;
      }
    } else {
      envelopeMap.set(cat, {
        category: cat,
        budgeted: exp.budgeted || 0,
        spent: exp.spent || 0,
        color: exp.color,
        icon: exp.icon,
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
      color: newColor,
      icon: newIcon,
      notes: "Envelope created",
    });

    setNewCategory("");
    setNewBudget("");
    setNewColor("blue");
    setNewIcon("FolderOpen");
    setEmojiInput("");
    setAddDialogOpen(false);
  };

  // Delete an entire envelope category (delete all its expense items)
  const handleDeleteConfirm = async () => {
    await Promise.all(deleteIds.map(id => deleteExpense(id)));
    setDeleteConfirmOpen(false);
    setDeleteCategory("");
    setDeleteIds([]);
  };

  if (activeCategory) {
    const categoryEnvs = latestBundle.expenses.filter(
      (x) => (x.category.trim() || "Uncategorized") === activeCategory
    );
    const totalBudget = categoryEnvs.reduce((sum, x) => sum + (x.budgeted || 0), 0);
    const totalSpent = categoryEnvs.reduce((sum, x) => sum + (x.spent || 0), 0);
    const remaining = totalBudget - totalSpent;

    const transactions = categoryEnvs.filter((x) => x.spent > 0);

    return (
      <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 shrink-0"
              onClick={() => router.push("/budget")}
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
              {getEnvelopeIcon(categoryEnvs[0]?.icon, activeCategory)}
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{activeCategory}</h1>
              <p className="text-xs text-muted-foreground">Detailed Transactions · {latestBundle.month.label}</p>
            </div>
          </div>
        </div>

        {/* Stats */}
        <Card className="bg-card/40 backdrop-blur-md border border-border/60">
          <CardContent className="p-3 md:p-6 grid grid-cols-3 gap-2 md:gap-6 divide-x divide-border/50">
            {/* Allocated */}
            <div className="flex flex-col items-center text-center md:flex-row md:items-center md:gap-4 md:text-left px-1 md:px-0">
              <div className="flex h-8 w-8 md:h-12 md:w-12 items-center justify-center rounded-lg md:rounded-xl bg-primary/10 text-primary shrink-0 mb-1 md:mb-0">
                <Coins className="h-4 w-4 md:h-6 md:w-6" />
              </div>
              <div className="space-y-0.5 md:space-y-1">
                <span className="text-[10px] md:text-xs text-muted-foreground uppercase font-semibold tracking-wider">Allocated</span>
                <div className="text-sm md:text-2xl font-extrabold text-primary tabular-nums">{formatMain(totalBudget)}</div>
              </div>
            </div>

            {/* Total Spent */}
            <div className="flex flex-col items-center text-center md:flex-row md:items-center md:gap-4 md:text-left px-1 md:px-0 md:pl-6">
              <div className="flex h-8 w-8 md:h-12 md:w-12 items-center justify-center rounded-lg md:rounded-xl bg-muted text-muted-foreground shrink-0 mb-1 md:mb-0">
                <TrendingDown className="h-4 w-4 md:h-6 md:w-6" />
              </div>
              <div className="space-y-0.5 md:space-y-1">
                <span className="text-[10px] md:text-xs text-muted-foreground uppercase font-semibold tracking-wider">Total Spent</span>
                <div className="text-sm md:text-2xl font-extrabold text-foreground/80 tabular-nums">{formatMain(totalSpent)}</div>
              </div>
            </div>

            {/* Remaining */}
            <div className="flex flex-col items-center text-center md:flex-row md:items-center md:gap-4 md:text-left px-1 md:px-0 md:pl-6">
              <div className={`flex h-8 w-8 md:h-12 md:w-12 items-center justify-center rounded-lg md:rounded-xl shrink-0 mb-1 md:mb-0 ${
                remaining < 0 
                  ? "bg-destructive/10 text-destructive" 
                  : "bg-[hsl(var(--success))]/10 text-[hsl(var(--success))]"
              }`}>
                <PiggyBank className="h-4 w-4 md:h-6 md:w-6" />
              </div>
              <div className="space-y-0.5 md:space-y-1">
                <span className="text-[10px] md:text-xs text-muted-foreground uppercase font-semibold tracking-wider">Remaining</span>
                <div className={`text-sm md:text-2xl font-extrabold tabular-nums ${remaining < 0 ? "text-destructive" : "text-[hsl(var(--success))]"}`}>
                  {formatMain(remaining)}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Transactions List */}
        <Card>
          <CardContent className="p-4 space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <FolderOpen className="h-5 w-5 text-primary" /> Transactions
            </h2>
            {transactions.length === 0 ? (
              <div className="py-12 text-center border border-dashed rounded-lg space-y-2">
                <Coins className="mx-auto h-8 w-8 text-muted-foreground/60" />
                <p className="text-sm font-medium">No transactions recorded yet</p>
                <p className="text-xs text-muted-foreground">Add expenses under the "{activeCategory}" category during the month.</p>
              </div>
            ) : (
              <div className="divide-y border rounded-lg overflow-hidden bg-card">
                {transactions.map((x) => (
                  <div key={x.id} className="flex items-center justify-between p-3 gap-4 hover:bg-muted/30 transition-colors">
                    {/* Left: Date & Via */}
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="text-xs text-muted-foreground whitespace-nowrap">
                        {x.date ? new Date(x.date).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "No Date"}
                      </div>
                      {x.via && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground border shrink-0">
                          {x.via}
                        </span>
                      )}
                      {x.isImpulse && (
                        <span className="text-[10px] bg-destructive/10 text-destructive border border-destructive/20 rounded-full px-2 py-0.5 shrink-0">
                          🔴 Impulse
                        </span>
                      )}
                      <div className="text-sm font-medium text-foreground/80 truncate max-w-[200px]" title={x.notes || "No notes"}>
                        {x.notes || <span className="text-muted-foreground/40 italic">No notes</span>}
                      </div>
                    </div>

                    {/* Right: Amount & Action */}
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-sm font-bold tabular-nums text-foreground">
                        {formatMain(x.spent)}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                        onClick={async () => {
                          if (confirm("Are you sure you want to delete this transaction?")) {
                            await repo.deleteExpense(x.id);
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <header className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
          <Coins className="h-5 w-5" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Envelope Budgeting</h1>
      </header>

      {/* Global Allocation Status Card */}
      <Card className="bg-card/40 backdrop-blur-md border border-border/60">
        <CardContent className="p-3 md:p-6 grid grid-cols-3 gap-2 md:gap-6 divide-x divide-border/50">
          {/* Total Allocated */}
          <div className="flex flex-col items-center text-center md:flex-row md:items-center md:gap-4 md:text-left px-1 md:px-0">
            <div className="flex h-8 w-8 md:h-12 md:w-12 items-center justify-center rounded-lg md:rounded-xl bg-primary/10 text-primary shrink-0 mb-1 md:mb-0">
              <Coins className="h-4 w-4 md:h-6 md:w-6" />
            </div>
            <div className="space-y-0.5 md:space-y-1">
              <span className="text-[10px] md:text-xs text-muted-foreground uppercase font-semibold tracking-wider">Total Allocated</span>
              <div className="text-sm md:text-2xl font-extrabold text-primary tabular-nums">{formatMain(totalBudget)}</div>
            </div>
          </div>

          {/* Total Spent */}
          <div className="flex flex-col items-center text-center md:flex-row md:items-center md:gap-4 md:text-left px-1 md:px-0 md:pl-6">
            <div className="flex h-8 w-8 md:h-12 md:w-12 items-center justify-center rounded-lg md:rounded-xl bg-muted text-muted-foreground shrink-0 mb-1 md:mb-0">
              <TrendingDown className="h-4 w-4 md:h-6 md:w-6" />
            </div>
            <div className="space-y-0.5 md:space-y-1">
              <span className="text-[10px] md:text-xs text-muted-foreground uppercase font-semibold tracking-wider">Total Spent</span>
              <div className="text-sm md:text-2xl font-extrabold text-foreground/80 tabular-nums">{formatMain(totalSpent)}</div>
            </div>
          </div>

          {/* Total Remaining */}
          <div className="flex flex-col items-center text-center md:flex-row md:items-center md:gap-4 md:text-left px-1 md:px-0 md:pl-6">
            <div className="flex h-8 w-8 md:h-12 md:w-12 items-center justify-center rounded-lg md:rounded-xl bg-[hsl(var(--success))]/10 text-[hsl(var(--success))] shrink-0 mb-1 md:mb-0">
              <PiggyBank className="h-4 w-4 md:h-6 md:w-6" />
            </div>
            <div className="space-y-0.5 md:space-y-1">
              <span className="text-[10px] md:text-xs text-muted-foreground uppercase font-semibold tracking-wider">Total Remaining</span>
              <div className="text-sm md:text-2xl font-extrabold text-[hsl(var(--success))] tabular-nums">{formatMain(totalRemaining)}</div>
            </div>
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

          // Custom color selection mapping
          const hasCustomColor = env.color && colorThemes[env.color];
          const customTheme = hasCustomColor ? colorThemes[env.color!] : null;

          // Theme classes for physical envelope representation
          let envelopeColor = customTheme ? `${customTheme.border} ${customTheme.bg}` : "border-primary/20 bg-card/60";
          let badgeColor = customTheme ? customTheme.badge : "bg-primary/10 text-primary";
          let progressColor = customTheme ? customTheme.progress : "bg-primary";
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
              className={`relative overflow-hidden transition-all duration-300 hover:shadow-lg border-2 cursor-pointer hover:border-primary/50 ${envelopeColor}`}
              onClick={(e) => {
                const target = e.target as HTMLElement;
                if (target.closest('button') || target.closest('input')) {
                  return;
                }
                router.push(`/budget?category=${encodeURIComponent(env.category)}`);
              }}
            >
              {/* Pocket Envelope Visual Top Flap Mimic */}
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-transparent via-border/10 to-transparent" />
              
              <CardContent className="p-5 space-y-4">
                {/* Header info */}
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className={`p-2 rounded-lg ${badgeColor}`}>
                      {getEnvelopeIcon(env.icon, env.category)}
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
                  
                  {/* Inline allocation editor & Delete Button */}
                  <div className="flex items-center justify-between text-xs pt-1">
                    {/* Delete button on the bottom-left */}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors shrink-0 -ml-2"
                      onClick={() => {
                        setDeleteCategory(env.category);
                        setDeleteIds(env.expenseIds);
                        setDeleteConfirmOpen(true);
                      }}
                      title={`Delete ${env.category} envelope`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>

                    {/* Allocation editor on the bottom-right */}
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
            {/* Color selection circles */}
            <div className="space-y-2">
              <Label>Envelope Color</Label>
              <div className="flex items-center gap-3 py-1">
                {[
                  { id: "blue", bg: "bg-blue-500", border: "ring-blue-500" },
                  { id: "green", bg: "bg-emerald-500", border: "ring-emerald-500" },
                  { id: "purple", bg: "bg-purple-500", border: "ring-purple-500" },
                  { id: "teal", bg: "bg-teal-500", border: "ring-teal-500" },
                  { id: "orange", bg: "bg-orange-500", border: "ring-orange-500" },
                  { id: "pink", bg: "bg-pink-500", border: "ring-pink-500" },
                  { id: "gray", bg: "bg-slate-500", border: "ring-slate-500" },
                ].map((colorOpt) => (
                  <button
                    key={colorOpt.id}
                    type="button"
                    onClick={() => setNewColor(colorOpt.id)}
                    className={`h-7 w-7 rounded-full ${colorOpt.bg} transition-all ${
                      newColor === colorOpt.id 
                        ? "scale-125 ring-2 ring-offset-2 ring-offset-background " + colorOpt.border 
                        : "opacity-80 hover:opacity-100 hover:scale-110"
                    }`}
                    title={colorOpt.id}
                  />
                ))}
              </div>
            </div>

            {/* Icon Selection */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between">
                <Label>Envelope Icon / Emoji</Label>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span>Preview:</span>
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary font-normal text-xl leading-none">
                    {getEnvelopeIcon(newIcon)}
                  </div>
                </div>
              </div>

              {/* Custom Emoji Input */}
              <Input
                value={emojiInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmojiInput(val);
                  if (val.trim()) {
                    setNewIcon(val.trim());
                  } else {
                    setNewIcon("FolderOpen");
                  }
                }}
                placeholder="Type/paste custom emoji (e.g., 🍔, 🍿, 🚗)"
                className="text-sm"
                maxLength={4}
              />

              {/* Lucide Grid */}
              <Label className="text-[11px] text-muted-foreground uppercase tracking-wide block pt-1">Or select a standard icon</Label>
              <div className="grid grid-cols-9 gap-1.5 max-h-36 overflow-y-auto border p-2 rounded-md bg-muted/40 scrollbar-thin">
                {Object.keys(lucideIconMap).map((iconName) => {
                  const IconComp = lucideIconMap[iconName];
                  const isSelected = newIcon === iconName && !emojiInput;
                  return (
                    <button
                      key={iconName}
                      type="button"
                      onClick={() => {
                        setNewIcon(iconName);
                        setEmojiInput("");
                      }}
                      className={`flex aspect-square items-center justify-center rounded-md border transition-all ${
                        isSelected 
                          ? "bg-primary text-primary-foreground border-primary scale-105" 
                          : "bg-background text-muted-foreground border-border hover:bg-accent hover:text-accent-foreground"
                      }`}
                      title={iconName}
                    >
                      <IconComp className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category Name */}
            <div className="space-y-2 pt-1">
              <Label htmlFor="catName">Category Name</Label>
              <Input
                id="catName"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="e.g. Groceries, Transport"
              />
            </div>

            {/* Allocation Amount */}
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

      {/* Delete Envelope Confirmation Dialog */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" /> Delete Envelope
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to delete the envelope <strong>{deleteCategory}</strong>?
            </DialogDescription>
          </DialogHeader>
          
          {(() => {
            const activeDeleteEnvelope = envelopes.find(e => e.category === deleteCategory);
            const deleteHasTransactions = activeDeleteEnvelope ? activeDeleteEnvelope.spent > 0 : false;
            if (deleteHasTransactions && activeDeleteEnvelope) {
              return (
                <div className="flex gap-2.5 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive-foreground">
                  <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold block mb-0.5">Warning: Active Transactions</span>
                    This envelope has active spending ({formatMain(activeDeleteEnvelope.spent)}). Deleting it will delete these transaction records, which will reduce your total recorded expenses for {latestBundle.month.label}.
                  </div>
                </div>
              );
            }
            return null;
          })()}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => { setDeleteConfirmOpen(false); setDeleteCategory(""); setDeleteIds([]); }}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteConfirm}>
              Delete Envelope
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
