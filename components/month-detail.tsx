"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowLeft, Plus, Trash2, Wallet, Banknote, ShoppingCart, Handshake, Target,
  StickyNote, TrendingUp, TrendingDown, PiggyBank, Percent, ArrowUpCircle,
  ArrowDownCircle, Smartphone, Landmark, CircleDollarSign, Layers, Rocket,
  CalendarDays, User, FileText, Check, X, Tag, Hash, Clock, ChevronLeft, ChevronRight, ArrowRightLeft, Pencil,
} from "lucide-react";
import { getMonthBundle, bundleToMonth } from "@/lib/repo";
import * as repo from "@/lib/repo";
import { db } from "@/lib/db";
import { monthTotals } from "@/lib/calc";
import { periodLabel, cn } from "@/lib/utils";
import { useCurrency } from "@/hooks/use-currency";
import { Card, CardContent } from "@/components/ui/card";
import {
  NetSavingsChart,
  IncomeExpenseChart,
  ImpulseChart,
  BalanceChart,
} from "@/components/charts";
import { UniversalSearch } from "@/components/universal-search";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EditableText, EditableAmount, EditableDate } from "@/components/editable";
import { toast } from "sonner";

export const colorThemes: Record<string, { bg: string; text: string; ring: string; border: string }> = {
  blue: { bg: "bg-blue-500/10", text: "text-blue-500", ring: "ring-blue-500", border: "border-blue-500/30" },
  green: { bg: "bg-emerald-500/10", text: "text-emerald-500", ring: "ring-emerald-500", border: "border-emerald-500/30" },
  purple: { bg: "bg-purple-500/10", text: "text-purple-500", ring: "ring-purple-500", border: "border-purple-500/30" },
  teal: { bg: "bg-teal-500/10", text: "text-teal-500", ring: "ring-teal-500", border: "border-teal-500/30" },
  orange: { bg: "bg-orange-500/10", text: "text-orange-500", ring: "ring-orange-500", border: "border-orange-500/30" },
  pink: { bg: "bg-pink-500/10", text: "text-pink-500", ring: "ring-pink-500", border: "border-pink-500/30" },
  gray: { bg: "bg-slate-500/10", text: "text-slate-500", ring: "ring-slate-500", border: "border-slate-500/30" },
};

export const lucideIconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  Wallet, Banknote, Landmark, Smartphone, PiggyBank,
  Percent, TrendingUp, Handshake, Target, StickyNote, Rocket,
  CircleDollarSign, ShoppingCart
};

export function getAccountIcon(iconName?: string | null) {
  if (!iconName) return <span className="text-base shrink-0 font-normal leading-none">💳</span>;
  if (!lucideIconMap[iconName]) {
    return <span className="text-base shrink-0 font-normal leading-none">{iconName}</span>;
  }
  const IconComp = lucideIconMap[iconName];
  return <IconComp className="h-4 w-4" />;
}

const VALID_TABS = ["accounts", "income", "expenses", "debt", "goals", "notes"];
const VALID_FILTERS = ["all", "impulse", "regular"] as const;
type ExpenseFilter = typeof VALID_FILTERS[number];

export function MonthDetail({ period }: { period: string }) {
  const { formatMain } = useCurrency();
  const router = useRouter();
  const bundle = useLiveQuery(() => getMonthBundle(period), [period], undefined);
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const defaultTab = tabParam && VALID_TABS.includes(tabParam) ? tabParam : "expenses";
  const filterParam = searchParams.get("filter");
  const defaultFilter: ExpenseFilter = filterParam && (VALID_FILTERS as readonly string[]).includes(filterParam) ? filterParam as ExpenseFilter : "all";
  const [activeTab, setActiveTab] = React.useState(defaultTab);
  const [expenseFilter, setExpenseFilter] = React.useState<ExpenseFilter>(defaultFilter);
  const [expenseViaFilter, setExpenseViaFilter] = React.useState<string | null>(null);
  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = React.useState(false);
  const addBtnRef = React.useRef<HTMLButtonElement>(null);
  const tabsListRef = React.useRef<HTMLDivElement>(null);
  const [dialogOrigin, setDialogOrigin] = React.useState<string | undefined>();
  const [showLeftArrow, setShowLeftArrow] = React.useState(false);
  const [showRightArrow, setShowRightArrow] = React.useState(false);

  // States for inline editing of accounts
  const [editingAccountId, setEditingAccountId] = React.useState<string | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editColor, setEditColor] = React.useState("blue");
  const [editIcon, setEditIcon] = React.useState("💳");
  const [editEmojiInput, setEditEmojiInput] = React.useState("");

  // States for inline editing of expenses/envelopes
  const [editingExpenseId, setEditingExpenseId] = React.useState<string | null>(null);
  const [editExpenseName, setEditExpenseName] = React.useState("");
  const [editExpenseColor, setEditExpenseColor] = React.useState("blue");
  const [editExpenseIcon, setEditExpenseIcon] = React.useState("🛒");
  const [editExpenseEmojiInput, setEditExpenseEmojiInput] = React.useState("");

  // States for debt settlement
  const [settleDialogOpen, setSettleDialogOpen] = React.useState(false);
  const [activeSettleDebt, setActiveSettleDebt] = React.useState<any | null>(null);

  const handleDebtCheckChange = async (d: any, checked: boolean) => {
    if (checked) {
      setActiveSettleDebt(d);
      setSettleDialogOpen(true);
    } else {
      try {
        // Retrieve latest debt state
        const latestDebt = await db.debts.get(d.id);
        if (latestDebt && latestDebt.checked) {
          const { settledAccountId, settledTransactionId, settledTransactionType } = latestDebt;

          // 1. Mark the registered transaction as undone (set amount to 0, add notes & prefix source/category)
          if (settledTransactionId && settledTransactionType) {
            const currentDate = new Date().toISOString().split('T')[0];
            if (settledTransactionType === "income") {
              const tx = await db.incomes.get(settledTransactionId);
              if (tx) {
                await repo.updateIncome(settledTransactionId, {
                  received: 0,
                  source: tx.source.startsWith("[Undone]") ? tx.source : `[Undone] ${tx.source}`,
                  notes: tx.notes ? `${tx.notes}\n(Undone on ${currentDate})` : `Undone on ${currentDate}`
                });
              }
            } else if (settledTransactionType === "expense") {
              const tx = await db.expenses.get(settledTransactionId);
              if (tx) {
                await repo.updateExpense(settledTransactionId, {
                  spent: 0,
                  category: tx.category.startsWith("[Undone]") ? tx.category : `[Undone] ${tx.category}`,
                  notes: tx.notes ? `${tx.notes}\n(Undone on ${currentDate})` : `Undone on ${currentDate}`
                });
              }
            }
          }

          // 2. Undo account balance adjustment
          if (settledAccountId) {
            const acc = await db.accounts.get(settledAccountId);
            if (acc) {
              // If it was They owe me (D), checking added money, so unchecking subtracts it.
              // If it was I owe them (C), checking subtracted money, so unchecking adds it back.
              const undoAdjustment = d.kind === "D" ? -d.amount : d.amount;
              await repo.updateAccount(acc.id, { balance: (acc.balance || 0) + undoAdjustment });
            }
          }
        }
      } catch (err) {
        console.error("Failed to undo debt settlement", err);
      }

      await repo.updateDebt(d.id, {
        checked: false,
        settledAccountId: null,
        settledTransactionId: null,
        settledTransactionType: null
      });
    }
  };

  const confirmSettleDebt = async (accountId: string) => {
    if (!activeSettleDebt || !bundle) return;
    const debt = activeSettleDebt;
    const acc = bundle.accounts.find(a => a.id === accountId);
    if (acc) {
      // Default to current date if debt date is not specified
      const currentDate = new Date().toISOString().split('T')[0];
      const transactionDate = debt.date || currentDate;

      let txId = "";
      let txType: "income" | "expense" = "income";

      // Register the transaction record in incomes or expenses
      // Note: repo.addIncome/repo.addExpense automatically updates account balance when via matches
      if (debt.kind === "D") {
        // Receivable settled = Income
        txType = "income";
        txId = await repo.addIncome(debt.monthId, {
          source: `Settled: ${debt.person}`,
          received: debt.amount || 0,
          date: transactionDate,
          notes: debt.description || "Debt Settlement",
          via: acc.name
        });
      } else {
        // Payable settled = Expense
        txType = "expense";
        txId = await repo.addExpense(debt.monthId, {
          category: `Settled: ${debt.person}`,
          spent: debt.amount || 0,
          date: transactionDate,
          notes: debt.description || "Credit Settlement",
          isImpulse: false,
          via: acc.name,
          color: "gray",
          icon: "🤝"
        });
      }

      // Mark the debt as checked and save settlement references
      await repo.updateDebt(debt.id, {
        checked: true,
        settledAccountId: acc.id,
        settledTransactionId: txId,
        settledTransactionType: txType
      });
    }
    setSettleDialogOpen(false);
    setActiveSettleDebt(null);
  };

  // Monitor tab list scrolling to toggle navigation arrows dynamically
  React.useEffect(() => {
    const container = tabsListRef.current;
    if (!container) return;

    const handleScroll = () => {
      const { scrollLeft, scrollWidth, clientWidth } = container;
      // Allow a 2px tolerance for fractional zoom scaling
      setShowLeftArrow(scrollLeft > 2);
      setShowRightArrow(scrollLeft < scrollWidth - clientWidth - 2);
    };

    container.addEventListener("scroll", handleScroll);
    
    // Check initial layout and adapt on window resizing
    const resizeObserver = new ResizeObserver(() => handleScroll());
    resizeObserver.observe(container);

    // Initial check
    handleScroll();

    return () => {
      container.removeEventListener("scroll", handleScroll);
      resizeObserver.disconnect();
    };
  }, [bundle]);

  // Calculate prev/next periods mathematically (standard 12-month calendar cycle)
  const getPrevPeriod = (p: string) => {
    const yy = Number(p.slice(0, 2));
    const mm = Number(p.slice(2, 4));
    let prevY = yy;
    let prevM = mm - 1;
    if (prevM === 0) {
      prevM = 12;
      prevY = yy - 1;
    }
    return `${String(prevY).padStart(2, "0")}${String(prevM).padStart(2, "0")}`;
  };

  const getNextPeriod = (p: string) => {
    const yy = Number(p.slice(0, 2));
    const mm = Number(p.slice(2, 4));
    let nextY = yy;
    let nextM = mm + 1;
    if (nextM === 13) {
      nextM = 1;
      nextY = yy + 1;
    }
    return `${String(nextY).padStart(2, "0")}${String(nextM).padStart(2, "0")}`;
  };

  const prevPeriod = getPrevPeriod(period);
  const nextPeriod = getNextPeriod(period);

  // Keyboard navigation for moving between months with ArrowLeft / ArrowRight
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.getAttribute("contenteditable") === "true")) {
        return;
      }
      if (e.key === "ArrowLeft") {
        router.push(`/months/${prevPeriod}`);
      } else if (e.key === "ArrowRight") {
        router.push(`/months/${nextPeriod}`);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [prevPeriod, nextPeriod, router]);

  // Adjust dialog transition-origin on mount if it should start open (?add=true)
  React.useEffect(() => {
    if (searchParams.get("add") === "true") {
      const timer = setTimeout(() => {
        if (addBtnRef.current) {
          const rect = addBtnRef.current.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const ox = cx - vw / 2;
          const oy = cy - vh / 2;
          setDialogOrigin(`calc(50% + ${Math.round(ox)}px) calc(50% + ${Math.round(oy)}px)`);
        }
        setAddDialogOpen(true);
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [searchParams]);

  // Handle local button click to calculate transform-origin and show dialog
  function openAddDialog() {
    if (addBtnRef.current) {
      const rect = addBtnRef.current.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const ox = cx - vw / 2;
      const oy = cy - vh / 2;
      setDialogOrigin(`calc(50% + ${Math.round(ox)}px) calc(50% + ${Math.round(oy)}px)`);
    }
    setAddDialogOpen(true);
  }

  if (bundle === undefined) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;

  if (bundle === null) {
    const label = periodLabel(period);
    const yy = Number(period.slice(0, 2));
    const mm = Number(period.slice(2, 4));
    const year = 2000 + yy;

    return (
      <div className="mx-auto max-w-4xl space-y-8 p-4 md:p-6">
        <div className="relative flex items-center justify-center py-2">
          <Button asChild variant="ghost" size="icon" className="absolute left-0">
            <Link href="/"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div className="flex items-center gap-1">
            <Button asChild variant="ghost" size="icon">
              <Link href={`/months/${prevPeriod}`} title="Previous Month">
                <ChevronLeft className="h-4 w-4" />
              </Link>
            </Button>
            <h1 className="text-xl font-bold tracking-tight px-1">{label}</h1>
            <Button asChild variant="ghost" size="icon">
              <Link href={`/months/${nextPeriod}`} title="Next Month">
                <ChevronRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="mx-auto max-w-md rounded-xl border border-dashed border-muted-foreground/30 bg-card p-8 text-center space-y-4 shadow-sm">
          <div className="text-4xl">📅</div>
          <h2 className="text-xl font-bold">{label} has not been created yet</h2>
          <p className="text-sm text-muted-foreground">
            Would you like to start planning for {label}?
          </p>
          <div className="flex justify-center gap-3">
            <Button variant="outline" asChild>
              <Link href="/">Back to dashboard</Link>
            </Button>
            <Button onClick={async () => {
              try {
                await repo.createMonth(year, mm);
              } catch (err) {
                const { toast } = await import("sonner");
                toast.error("Could not create month", {
                  description: String(err instanceof Error ? err.message : err),
                });
              }
            }}>
              Create month
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const { month } = bundle;
  const t = monthTotals(bundleToMonth(bundle));

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <div className="relative flex items-center justify-center py-2">
        <Button asChild variant="ghost" size="icon" className="absolute left-0">
          <Link href="/"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <div className="flex items-center gap-1">
          <Button asChild variant="ghost" size="icon">
            <Link href={`/months/${prevPeriod}`} title="Previous Month">
              <ChevronLeft className="h-4 w-4" />
            </Link>
          </Button>
          <h1 className="text-xl font-bold tracking-tight px-1">{month.label}</h1>
          <Button asChild variant="ghost" size="icon">
            <Link href={`/months/${nextPeriod}`} title="Next Month">
              <ChevronRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
        <UniversalSearch />
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Income" value={formatMain(t.income)} tone="positive" icon={<TrendingUp className="h-3.5 w-3.5" />} />
        <Stat label="Expenses" value={formatMain(t.expenses)} tone="warning" icon={<TrendingDown className="h-3.5 w-3.5" />} />
        <Stat label="Net" value={formatMain(t.net)} tone={t.net >= 0 ? "positive" : "negative"} icon={<PiggyBank className="h-3.5 w-3.5" />} />
        <Stat label="Rate" value={`${t.savingsRate}%`} icon={<Percent className="h-3.5 w-3.5" />} />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="relative flex items-center w-full">
          {showLeftArrow && (
            <div className="absolute left-1 z-10 flex h-8 w-10 items-center justify-center rounded-md bg-background border shadow-sm pointer-events-none animate-pulse">
              <ChevronLeft className="h-5 w-5 text-foreground stroke-[2.5]" />
            </div>
          )}
          <TabsList ref={tabsListRef} className="flex w-full md:grid md:grid-cols-6 justify-start overflow-x-auto scrollbar-none flex-nowrap h-10 p-1 bg-muted rounded-lg gap-1 px-1">
            <TabsTrigger value="accounts" className="gap-1.5 shrink-0"><Wallet className="h-3.5 w-3.5" /> Accounts</TabsTrigger>
            <TabsTrigger value="income" className="gap-1.5 shrink-0"><Banknote className="h-3.5 w-3.5" /> Income</TabsTrigger>
            <TabsTrigger value="expenses" className="gap-1.5 shrink-0"><ShoppingCart className="h-3.5 w-3.5" /> Expenses</TabsTrigger>
            <TabsTrigger value="debt" className="gap-1.5 shrink-0"><Handshake className="h-3.5 w-3.5" /> Debt</TabsTrigger>
            <TabsTrigger value="goals" className="gap-1.5 shrink-0"><Target className="h-3.5 w-3.5" /> Targets</TabsTrigger>
            <TabsTrigger value="notes" className="gap-1.5 shrink-0"><StickyNote className="h-3.5 w-3.5" /> Notes</TabsTrigger>
          </TabsList>
          {showRightArrow && (
            <div className="absolute right-1 z-10 flex h-8 w-10 items-center justify-center rounded-md bg-background border shadow-sm pointer-events-none animate-pulse">
              <ChevronRight className="h-5 w-5 text-foreground stroke-[2.5]" />
            </div>
          )}
        </div>

        {/* Big Add button — opens dialog */}
        {activeTab !== "notes" && (
          <div className="mt-2 flex gap-2 w-full">
            <button
              ref={addBtnRef}
              onClick={openAddDialog}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary/30 bg-primary/5 py-3 text-sm font-semibold text-primary transition-colors hover:border-primary/50 hover:bg-primary/10"
            >
              <Plus className="h-4 w-4" />
              Add {activeTab === "accounts" ? "account" : activeTab === "income" ? "income" : activeTab === "expenses" ? "expense" : activeTab === "debt" ? "debt/credit" : "target"}
            </button>
            {activeTab === "accounts" && (
              <button
                onClick={() => setTransferDialogOpen(true)}
                className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-secondary/30 bg-secondary/5 px-6 py-3 text-sm font-semibold text-secondary-foreground transition-colors hover:border-secondary/50 hover:bg-secondary/10"
              >
                <ArrowRightLeft className="h-4 w-4" /> Transfer
              </button>
            )}
          </div>
        )}

        {/* Compute current active envelope categories */}
        {(() => {
          const envs = bundle.expenses
            .filter(x => x.category && x.budgeted && x.budgeted > 0)
            .map(x => x.category);
          const uniqueEnvs = Array.from(new Set(envs));

          return (
            <AddEntryDialog
              open={addDialogOpen}
              onOpenChange={setAddDialogOpen}
              tab={activeTab}
              monthId={month.id}
              origin={dialogOrigin}
              envelopes={uniqueEnvs}
            />
          );
        })()}

        <TransferDialog 
          open={transferDialogOpen} 
          onOpenChange={setTransferDialogOpen} 
          accounts={bundle.accounts} 
        />

        <SettleDebtDialog
          open={settleDialogOpen}
          onOpenChange={setSettleDialogOpen}
          debt={activeSettleDebt}
          accounts={bundle.accounts}
          onConfirm={confirmSettleDebt}
        />

        <TabsContent value="accounts">
          <SectionCard>
            {bundle.accounts.map((a) => {
              const isEditing = editingAccountId === a.id;
              return (
                <Row key={a.id} onDelete={() => repo.deleteAccount(a.id)} showDelete={!isEditing}>
                  {isEditing ? (
                    <div className="flex-1 flex items-center gap-2 min-w-0">
                      {/* Emoji input with overlay */}
                      <div className="relative shrink-0">
                        <input
                          value={editEmojiInput}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditEmojiInput(val);
                            if (val.trim()) {
                              setEditIcon(val.trim());
                            } else {
                              setEditIcon("💳");
                            }
                          }}
                          placeholder=""
                          className="w-9 h-8 text-center rounded-lg border-none text-base outline-none focus:ring-2 focus:ring-ring shrink-0 transition-colors duration-200 bg-primary/10 text-primary"
                          maxLength={4}
                          title="Type an emoji (e.g. 💳)"
                        />
                        {!editEmojiInput && (
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-primary">
                            {getAccountIcon(editIcon)}
                          </div>
                        )}
                      </div>

                      {/* Name input */}
                      <input
                        autoFocus
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="flex-1 w-full min-w-[80px] h-8 rounded-lg border border-input bg-background px-2.5 py-1 text-sm outline-none focus:ring-2 focus:ring-ring"
                        placeholder="Account Name"
                      />

                      {/* Save / Cancel buttons */}
                      <div className="flex items-center gap-1 shrink-0 pr-1">
                        <button
                          onClick={async () => {
                            const v = editName.trim();
                            if (v) {
                              await repo.updateAccount(a.id, {
                                name: v,
                                emoji: editIcon
                              });
                            }
                            setEditingAccountId(null);
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-success/20 text-success transition-colors shrink-0"
                          title="Save changes"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setEditingAccountId(null)}
                          className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-destructive/20 text-destructive transition-colors shrink-0"
                          title="Cancel"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <Link 
                        href={`/methods/${encodeURIComponent(a.name)}`}
                        className="flex-grow flex items-center gap-2 min-w-0 hover:opacity-80 transition-opacity text-foreground"
                      >
                        <div className="p-1.5 rounded-lg shrink-0 bg-primary/10 text-primary" title="Account Icon">
                          {getAccountIcon(a.emoji || "💳")}
                        </div>
                        <div className="flex flex-col min-w-0 items-start">
                          <span className="font-medium text-sm truncate w-full text-left">{a.name}</span>
                          {a.kind === "dps" && a.monthlyDeposit != null && (
                            <span className="text-[10px] text-muted-foreground leading-none mt-0.5 whitespace-nowrap">
                              {formatMain(a.monthlyDeposit)}/mo
                            </span>
                          )}
                        </div>
                      </Link>
                      
                      <button
                        onClick={() => {
                          setEditingAccountId(a.id);
                          setEditName(a.name);
                          setEditIcon(a.emoji || "💳");
                          setEditEmojiInput(lucideIconMap[a.emoji || ""] ? "" : (a.emoji || ""));
                        }}
                        className="shrink-0 p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                        title="Edit account details"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      <EditableAmount className="w-24 sm:w-28 shrink-0" value={a.balance} onCommit={(n) => repo.updateAccount(a.id, { balance: n })} />
                    </>
                  )}
                </Row>
              );
            })}

            <Footer label="Total balance" value={formatMain(t.balance)} />
          </SectionCard>
        </TabsContent>

        {/* ---------- Income ---------- */}
        <TabsContent value="income">
          <SectionCard>
            {bundle.incomes.map((x) => (
              <div key={x.id} className="flex flex-col sm:flex-row sm:items-center gap-1.5 py-2 sm:py-1 w-full border-b border-border/40 last:border-b-0">
                {/* Line 1: Source (Name), Amount, Delete */}
                <div className="flex items-center gap-1.5 w-full sm:flex-1 min-w-0">
                  <EditableText className="flex-1 min-w-0 font-semibold text-sm" value={x.source} placeholder="Source" onCommit={(v) => repo.updateIncome(x.id, { source: v })} />
                  
                  {/* Desktop-only: Date and Notes */}
                  <div className="hidden sm:flex items-center gap-1.5 flex-1 min-w-0">
                    <EditableDate
                      value={x.date}
                      onCommit={(v) => repo.updateIncome(x.id, { date: v })}
                      className="w-28 shrink-0 border bg-background px-1.5 py-1 text-xs text-muted-foreground"
                    />
                    {x.via ? (
                      <Link href={`/methods/${encodeURIComponent(x.via)}`} className="shrink-0">
                        <Badge variant="secondary" className="text-[10px] hover:bg-secondary/80 transition-colors">{x.via}</Badge>
                      </Link>
                    ) : null}
                    <div className="flex-1 min-w-0 text-muted-foreground">
                      <EditableText value={x.notes} placeholder="Notes" onCommit={(v) => repo.updateIncome(x.id, { notes: v })} />
                    </div>
                  </div>

                  {/* Mobile-only: Amount and Delete button on Line 1 */}
                  <div className="flex sm:hidden items-center gap-1.5 shrink-0">
                    <EditableAmount className="w-20 shrink-0 font-bold" value={x.received} onCommit={(n) => repo.updateIncome(x.id, { received: n })} />
                    <button onClick={() => repo.deleteIncome(x.id)} className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-60 hover:bg-destructive/10 hover:text-destructive hover:opacity-100" title="Delete">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Line 2 on mobile: Date, Via, Notes */}
                <div className="flex sm:hidden items-center gap-1.5 w-full pl-0 text-muted-foreground">
                  <EditableDate
                    value={x.date}
                    onCommit={(v) => repo.updateIncome(x.id, { date: v })}
                    className="w-20 shrink-0 border bg-background px-1 py-0.5 text-[11px]"
                  />
                  {x.via ? (
                    <Link href={`/methods/${encodeURIComponent(x.via)}`} className="shrink-0">
                      <Badge variant="secondary" className="text-[9px] hover:bg-secondary/80 transition-colors">{x.via}</Badge>
                    </Link>
                  ) : null}
                  <div className="flex-1 min-w-0 text-xs text-muted-foreground">
                    <EditableText value={x.notes} placeholder="Notes" onCommit={(v) => repo.updateIncome(x.id, { notes: v })} />
                  </div>
                </div>

                {/* Desktop-only: Amount and Delete button on the right */}
                <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                  <EditableAmount className="w-28 shrink-0 font-bold" value={x.received} onCommit={(n) => repo.updateIncome(x.id, { received: n })} />
                  <button onClick={() => repo.deleteIncome(x.id)} className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-60 hover:bg-destructive/10 hover:text-destructive hover:opacity-100" title="Delete">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}

            <Footer label="Total income" value={formatMain(t.income)} />
          </SectionCard>
        </TabsContent>

        {/* ---------- Expenses ---------- */}
        <TabsContent value="expenses">
          {/* Filter buttons */}
          <div className="mb-2 flex gap-1.5">
            {(["all", "impulse", "regular"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setExpenseFilter(f)}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  expenseFilter === f
                    ? f === "impulse"
                      ? "bg-destructive text-destructive-foreground"
                      : "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-accent"
                }`}
              >
                {f === "all" ? <><Layers className="h-3 w-3" /> All</> : f === "impulse" ? <>🔴 Impulse</> : <><ShoppingCart className="h-3 w-3" /> Regular</>}
              </button>
            ))}
          </div>
          {bundle && bundle.expenses.some(x => x.via) && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {Array.from(new Set(bundle.expenses.map(x => x.via).filter(Boolean))).sort().map(viaStr => (
                <button
                  key={viaStr!}
                  onClick={() => setExpenseViaFilter(expenseViaFilter === viaStr ? null : viaStr!)}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                    expenseViaFilter === viaStr
                      ? "bg-secondary text-secondary-foreground"
                      : "bg-muted text-muted-foreground hover:bg-accent"
                  }`}
                >
                  <Tag className="h-3 w-3" /> {viaStr}
                </button>
              ))}
            </div>
          )}
          <SectionCard>
            {bundle.expenses
              .filter((x) => expenseFilter === "all" ? true : expenseFilter === "impulse" ? x.isImpulse : !x.isImpulse)
              .filter((x) => expenseViaFilter ? x.via === expenseViaFilter : true)
              .map((x) => {
                const isEditing = editingExpenseId === x.id;
                return (
                  <div key={x.id} className="flex flex-col sm:flex-row sm:items-center gap-1.5 py-2 sm:py-1 w-full border-b border-border/40 last:border-b-0">
                    {isEditing ? (
                      <div className="flex-1 flex items-center gap-2 min-w-0">
                        {/* Emoji input with overlay */}
                        {(() => {
                          const c = editExpenseColor && colorThemes[editExpenseColor] ? colorThemes[editExpenseColor] : colorThemes.blue;
                          return (
                            <div className="relative shrink-0">
                              <input
                                value={editExpenseEmojiInput}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditExpenseEmojiInput(val);
                                  if (val.trim()) {
                                    setEditExpenseIcon(val.trim());
                                  } else {
                                    setEditExpenseIcon("🛒");
                                  }
                                }}
                                placeholder=""
                                className={`w-9 h-8 text-center rounded-lg border-none text-base outline-none focus:ring-2 focus:ring-ring shrink-0 transition-colors duration-200 ${c.bg} ${c.text}`}
                                maxLength={4}
                                title="Type an emoji (e.g. 💳)"
                              />
                              {!editExpenseEmojiInput && (
                                <div className={`absolute inset-0 flex items-center justify-center pointer-events-none ${c.text}`}>
                                  {getAccountIcon(editExpenseIcon)}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* Category input */}
                        <input
                          autoFocus
                          value={editExpenseName}
                          onChange={(e) => setEditExpenseName(e.target.value)}
                          className="flex-1 w-full min-w-[80px] h-8 rounded-lg border border-input bg-background px-2.5 py-1 text-sm outline-none focus:ring-2 focus:ring-ring"
                          placeholder="Category Name"
                        />

                        {/* Color dots */}
                        <div className="flex items-center gap-1 shrink-0 px-1">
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
                              onClick={() => setEditExpenseColor(colorOpt.id)}
                              className={`h-3.5 w-3.5 rounded-full ${colorOpt.bg} transition-all ${
                                editExpenseColor === colorOpt.id 
                                  ? "scale-125 ring-2 ring-offset-1 ring-offset-background " + colorOpt.border 
                                  : "opacity-60 hover:opacity-100"
                              }`}
                              title={colorOpt.id}
                            />
                          ))}
                        </div>

                        {/* Save / Cancel buttons */}
                        <div className="flex items-center gap-1 shrink-0 pr-1">
                          <button
                            onClick={async () => {
                              const v = editExpenseName.trim();
                              if (v) {
                                await repo.updateExpense(x.id, {
                                  category: v,
                                  color: editExpenseColor,
                                  icon: editExpenseIcon
                                });
                              }
                              setEditingExpenseId(null);
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-success/20 text-success transition-colors shrink-0"
                            title="Save changes"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setEditingExpenseId(null)}
                            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-destructive/20 text-destructive transition-colors shrink-0"
                            title="Cancel"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Line 1: Impulse, Icon, Name, Edit (Pencil), and on mobile Amount, Delete */}
                        <div className="flex items-center gap-1.5 w-full sm:flex-1 min-w-0">
                          <button
                            onClick={() => repo.updateExpense(x.id, { isImpulse: !x.isImpulse })}
                            title="Toggle impulse 🔴"
                            className={`shrink-0 text-base transition-opacity ${x.isImpulse ? "opacity-100" : "opacity-25 grayscale"}`}
                          >
                            🔴
                          </button>
                          {(() => {
                            const c = x.color && colorThemes[x.color] ? colorThemes[x.color] : colorThemes.blue;
                            return (
                              <div className={`p-1.5 rounded-lg shrink-0 ${c.bg} ${c.text}`} title="Envelope Icon">
                                {getAccountIcon(x.icon || "🛒")}
                              </div>
                            );
                          })()}
                          <span className="font-semibold text-sm truncate flex-1 min-w-0">{x.category}</span>
                          <button
                            onClick={() => {
                              setEditingExpenseId(x.id);
                              setEditExpenseName(x.category);
                              setEditExpenseColor(x.color || "blue");
                              setEditExpenseIcon(x.icon || "🛒");
                              setEditExpenseEmojiInput(lucideIconMap[x.icon || ""] ? "" : (x.icon || ""));
                            }}
                            className="shrink-0 p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                            title="Edit envelope details"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          {/* Desktop-only: Date, Via, Notes */}
                          <div className="hidden sm:flex items-center gap-1.5 flex-1 min-w-0">
                            <EditableDate
                              value={x.date}
                              onCommit={(v) => repo.updateExpense(x.id, { date: v })}
                              className="w-28 shrink-0 border bg-background px-1.5 py-1 text-xs text-muted-foreground"
                            />
                            {x.via ? (
                              <Link href={`/methods/${encodeURIComponent(x.via)}`} className="shrink-0">
                                <Badge variant="secondary" className="text-[10px] hover:bg-secondary/80 transition-colors">{x.via}</Badge>
                              </Link>
                            ) : null}
                            <div className="flex-1 min-w-0 text-muted-foreground">
                              <EditableText value={x.notes} placeholder="Notes" onCommit={(v) => repo.updateExpense(x.id, { notes: v })} />
                            </div>
                          </div>

                          {/* Mobile-only: Amount and Delete button on Line 1 */}
                          <div className="flex sm:hidden items-center gap-1.5 shrink-0">
                            <EditableAmount className="w-20 shrink-0 font-bold" value={x.spent} onCommit={(n) => repo.updateExpense(x.id, { spent: n })} />
                            <button onClick={() => repo.deleteExpense(x.id)} className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-60 hover:bg-destructive/10 hover:text-destructive hover:opacity-100" title="Delete">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {/* Line 2 on mobile: Date, Via, Notes */}
                        <div className="flex sm:hidden items-center gap-1.5 w-full pl-0 text-muted-foreground">
                          <EditableDate
                            value={x.date}
                            onCommit={(v) => repo.updateExpense(x.id, { date: v })}
                            className="w-20 shrink-0 border bg-background px-1 py-0.5 text-[11px]"
                          />
                          {x.via ? (
                            <Link href={`/methods/${encodeURIComponent(x.via)}`} className="shrink-0">
                              <Badge variant="secondary" className="text-[9px] hover:bg-secondary/80 transition-colors">{x.via}</Badge>
                            </Link>
                          ) : null}
                          <div className="flex-1 min-w-0 text-xs text-muted-foreground">
                            <EditableText value={x.notes} placeholder="Notes" onCommit={(v) => repo.updateExpense(x.id, { notes: v })} />
                          </div>
                        </div>

                        {/* Desktop-only: Amount and Delete button on the right */}
                        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                          <EditableAmount className="w-28 shrink-0 font-bold" value={x.spent} onCommit={(n) => repo.updateExpense(x.id, { spent: n })} />
                          <button onClick={() => repo.deleteExpense(x.id)} className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-60 hover:bg-destructive/10 hover:text-destructive hover:opacity-100" title="Delete">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}

            <Footer label="Total expenses" value={formatMain(t.expenses)} sub={t.impulse > 0 ? `incl. ${formatMain(t.impulse)} impulse 🔴` : undefined} />
          </SectionCard>
        </TabsContent>

        {/* ---------- Debt ---------- */}
        <TabsContent value="debt" className="space-y-6">
          {(() => {
            const theyOweMe = bundle.debts.filter((d) => d.kind === "D");
            const iOweThem = bundle.debts.filter((d) => d.kind === "C");
            const totalReceivable = theyOweMe.reduce((sum, d) => sum + (d.checked ? 0 : (d.amount || 0)), 0);
            const totalPayable = iOweThem.reduce((sum, d) => sum + (d.checked ? 0 : (d.amount || 0)), 0);

            return (
              <>
                {/* Section: They Owe Me */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-blue-500 flex items-center gap-1.5 px-1">
                    <ArrowDownCircle className="h-4 w-4" /> They Owe Me
                  </h3>
                  <SectionCard>
                    {theyOweMe.length === 0 ? (
                      <div className="py-8 text-center text-sm text-muted-foreground italic">No entries</div>
                    ) : (
                      theyOweMe.map((d) => (
                        <div key={d.id} className="flex flex-col sm:flex-row sm:items-center gap-1.5 py-1 w-full">
                          {/* Line 1 on mobile / main content on desktop */}
                          <div className="flex items-center gap-1.5 w-full sm:flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={d.checked}
                              onChange={(e) => handleDebtCheckChange(d, e.target.checked)}
                              className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                              title="Settled?"
                            />
                            <div className="flex-1 min-w-0">
                              <EditableText value={d.person} placeholder="Person" onCommit={(v) => repo.updateDebt(d.id, { person: v })} />
                            </div>
                            
                            {/* Desktop-only: Date and Description */}
                            <div className="hidden sm:flex items-center gap-1.5 flex-1 min-w-0">
                              <EditableDate
                                value={d.date}
                                onCommit={(v) => repo.updateDebt(d.id, { date: v })}
                                className="w-[110px] shrink-0 border bg-background px-1.5 py-1 text-xs text-muted-foreground"
                              />
                              <div className="flex-1 min-w-0 text-muted-foreground">
                                <EditableText value={d.description} placeholder="For" onCommit={(v) => repo.updateDebt(d.id, { description: v })} />
                              </div>
                            </div>

                            {/* Mobile-only: Amount and Delete button on Line 1 */}
                            <div className="flex sm:hidden items-center gap-1.5 shrink-0">
                              <EditableAmount className="w-16 shrink-0" value={d.amount} onCommit={(n) => repo.updateDebt(d.id, { amount: n })} />
                              <button onClick={() => repo.deleteDebt(d.id)} className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-60 hover:bg-destructive/10 hover:text-destructive hover:opacity-100" title="Delete">
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {/* Line 2 on mobile: Date and Description (For) */}
                          <div className="flex sm:hidden items-center gap-1.5 w-full pl-[22px]">
                            <EditableDate
                              value={d.date}
                              onCommit={(v) => repo.updateDebt(d.id, { date: v })}
                              className="w-[90px] shrink-0 border bg-background px-1 py-0.5 text-[11px] text-muted-foreground"
                            />
                            <div className="flex-1 min-w-0 text-muted-foreground">
                              <EditableText value={d.description} placeholder="For" onCommit={(v) => repo.updateDebt(d.id, { description: v })} />
                            </div>
                          </div>

                          {/* Desktop-only: Amount and Delete button on the right */}
                          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                            <EditableAmount className="w-24 shrink-0" value={d.amount} onCommit={(n) => repo.updateDebt(d.id, { amount: n })} />
                            <button onClick={() => repo.deleteDebt(d.id)} className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-60 hover:bg-destructive/10 hover:text-destructive hover:opacity-100" title="Delete">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                    <Footer label="Total receivable" value={formatMain(totalReceivable)} />
                  </SectionCard>
                </div>

                {/* Section: I Owe Them */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-destructive flex items-center gap-1.5 px-1">
                    <ArrowUpCircle className="h-4 w-4" /> I Owe Them
                  </h3>
                  <SectionCard>
                    {iOweThem.length === 0 ? (
                      <div className="py-8 text-center text-sm text-muted-foreground italic">No entries</div>
                    ) : (
                      iOweThem.map((d) => (
                        <div key={d.id} className="flex flex-col sm:flex-row sm:items-center gap-1.5 py-1 w-full">
                          {/* Line 1 on mobile / main content on desktop */}
                          <div className="flex items-center gap-1.5 w-full sm:flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={d.checked}
                              onChange={(e) => handleDebtCheckChange(d, e.target.checked)}
                              className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                              title="Settled?"
                            />
                            <div className="flex-1 min-w-0">
                              <EditableText value={d.person} placeholder="Person" onCommit={(v) => repo.updateDebt(d.id, { person: v })} />
                            </div>
                            
                            {/* Desktop-only: Date and Description */}
                            <div className="hidden sm:flex items-center gap-1.5 flex-1 min-w-0">
                              <EditableDate
                                value={d.date}
                                onCommit={(v) => repo.updateDebt(d.id, { date: v })}
                                className="w-[110px] shrink-0 border bg-background px-1.5 py-1 text-xs text-muted-foreground"
                              />
                              <div className="flex-1 min-w-0 text-muted-foreground">
                                <EditableText value={d.description} placeholder="For" onCommit={(v) => repo.updateDebt(d.id, { description: v })} />
                              </div>
                            </div>

                            {/* Mobile-only: Amount and Delete button on Line 1 */}
                            <div className="flex sm:hidden items-center gap-1.5 shrink-0">
                              <EditableAmount className="w-16 shrink-0" value={d.amount} onCommit={(n) => repo.updateDebt(d.id, { amount: n })} />
                              <button onClick={() => repo.deleteDebt(d.id)} className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-60 hover:bg-destructive/10 hover:text-destructive hover:opacity-100" title="Delete">
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {/* Line 2 on mobile: Date and Description (For) */}
                          <div className="flex sm:hidden items-center gap-1.5 w-full pl-[22px]">
                            <EditableDate
                              value={d.date}
                              onCommit={(v) => repo.updateDebt(d.id, { date: v })}
                              className="w-[90px] shrink-0 border bg-background px-1 py-0.5 text-[11px] text-muted-foreground"
                            />
                            <div className="flex-1 min-w-0 text-muted-foreground">
                              <EditableText value={d.description} placeholder="For" onCommit={(v) => repo.updateDebt(d.id, { description: v })} />
                            </div>
                          </div>

                          {/* Desktop-only: Amount and Delete button on the right */}
                          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                            <EditableAmount className="w-24 shrink-0" value={d.amount} onCommit={(n) => repo.updateDebt(d.id, { amount: n })} />
                            <button onClick={() => repo.deleteDebt(d.id)} className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-60 hover:bg-destructive/10 hover:text-destructive hover:opacity-100" title="Delete">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                    <Footer label="Total payable" value={formatMain(totalPayable)} />
                  </SectionCard>
                </div>
              </>
            );
          })()}
        </TabsContent>

        {/* ---------- Targets ---------- */}
        <TabsContent value="goals">
          {bundle.goals.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {bundle.goals.map((g) => (
                <div
                  key={g.id}
                  className={cn(
                    "flex flex-col justify-between p-4 rounded-xl border bg-card/65 backdrop-blur-sm shadow-sm transition-all duration-200 hover:shadow-md hover:border-primary/20",
                    g.checked && "opacity-60 bg-muted/20"
                  )}
                >
                  {/* Line 1: Checkbox, Name, Amount, Delete */}
                  <div className="flex items-start gap-2.5 w-full">
                    <input
                      type="checkbox"
                      checked={g.checked}
                      onChange={(e) => repo.updateGoal(g.id, { checked: e.target.checked })}
                      className="h-4.5 w-4.5 rounded mt-1 accent-[hsl(var(--primary))] cursor-pointer shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <EditableText
                        className={cn(
                          "font-semibold text-base py-0 border-none bg-transparent resize-none",
                          g.checked ? "line-through text-muted-foreground" : "text-card-foreground"
                        )}
                        value={g.goal}
                        placeholder="Target name"
                        onCommit={(v) => repo.updateGoal(g.id, { goal: v })}
                      />
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <EditableAmount
                        className="w-24 font-bold text-right py-0 border-none bg-transparent text-base"
                        value={g.target}
                        onCommit={(n) => repo.updateGoal(g.id, { target: n })}
                      />
                      <button
                        onClick={() => repo.deleteGoal(g.id)}
                        className="rounded-md p-1.5 text-muted-foreground opacity-65 hover:bg-destructive/10 hover:text-destructive hover:opacity-100 transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Line 2: Progress bar & savings details */}
                  {g.target > 0 && (
                    (() => {
                      const needed = Math.max(0, g.target - t.balance);
                      const progressPct = Math.min(100, Math.round((t.balance / g.target) * 100));
                      return (
                        <div className="mt-3.5 space-y-1.5">
                          {/* Progress bar */}
                          <div className="w-full bg-muted h-2 rounded-full overflow-hidden relative">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all duration-500",
                                needed === 0 ? "bg-[hsl(var(--success))]" : "bg-[hsl(var(--primary))]"
                              )}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          {/* Saving details */}
                          <div className="flex items-center justify-between text-xs font-medium">
                            <span className="text-muted-foreground">
                              {formatMain(t.balance)} of {formatMain(g.target)} ({progressPct}%)
                            </span>
                            {needed > 0 ? (
                              <span className="text-[hsl(var(--warning))]">
                                Need {formatMain(needed)} more
                              </span>
                            ) : (
                              <span className="text-[hsl(var(--success))] flex items-center gap-0.5">
                                Reached! 🎉
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })()
                  )}

                  {/* Divider line before metadata */}
                  <div className="border-t border-border/60 my-3.5" />

                  {/* Line 3: Metadata (Deadline date picker and Days left badge) */}
                  <div className="flex items-center justify-between text-xs w-full">
                    {/* Editable Date Picker */}
                    <div className="flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors">
                      <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                      <EditableDate
                        className="py-0.5 px-1.5 border border-border/40 rounded bg-background/50 text-[11px] font-medium transition-colors hover:bg-accent focus:bg-background"
                        value={g.deadline || null}
                        onCommit={(v) => repo.updateGoal(g.id, { deadline: v || "" })}
                      />
                    </div>

                    {/* Days left badge */}
                    {(() => {
                      if (!g.deadline) return null;
                      const today = new Date();
                      today.setHours(0, 0, 0, 0);
                      const deadlineDate = new Date(g.deadline);
                      if (isNaN(deadlineDate.getTime())) return null;
                      deadlineDate.setHours(0, 0, 0, 0);
                      const diffTime = deadlineDate.getTime() - today.getTime();
                      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                      
                      if (diffDays > 0) {
                        return (
                          <span className="bg-primary/10 text-primary px-2.5 py-0.75 rounded-full text-[10px] font-semibold tracking-wide">
                            {diffDays} days left
                          </span>
                        );
                      } else if (diffDays === 0) {
                        return (
                          <span className="bg-[hsl(var(--warning))]/10 text-[hsl(var(--warning))] px-2.5 py-0.75 rounded-full text-[10px] font-semibold tracking-wide animate-pulse">
                            Deadline today!
                          </span>
                        );
                      } else {
                        return (
                          <span className="bg-destructive/10 text-destructive px-2.5 py-0.75 rounded-full text-[10px] font-semibold tracking-wide">
                            {Math.abs(diffDays)} days overdue
                          </span>
                        );
                      }
                    })()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ---------- Notes ---------- */}
        <TabsContent value="notes">
          <Card>
            <CardContent className="p-4">
              <textarea
                defaultValue={month.reflections.join("\n")}
                placeholder="One reflection per line…"
                rows={6}
                onBlur={(e) => repo.updateReflections(month.id, e.target.value.split("\n").map((s) => s.trim()).filter(Boolean))}
                className="w-full resize-y rounded-md border bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
              <p className="mt-2 text-xs text-muted-foreground">Saved when you click away.</p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ---------- small building blocks ---------- */

function Stat({ label, value, tone = "default", icon }: { label: string; value: string; tone?: "default" | "positive" | "negative" | "warning"; icon?: React.ReactNode }) {
  const c = { default: "", positive: "text-[hsl(var(--success))]", negative: "text-destructive", warning: "text-[hsl(var(--warning))]" }[tone];
  return (
    <Card>
      <CardContent className="p-3">
        <div className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground">
          {icon}
          {label}
        </div>
        <div className={`text-lg font-bold tabular-nums ${c}`}>{value}</div>
      </CardContent>
    </Card>
  );
}

function SectionCard({ children }: { children: React.ReactNode }) {
  return <Card><CardContent className="divide-y p-2">{children}</CardContent></Card>;
}

function Row({ children, onDelete, showDelete = true }: { children: React.ReactNode; onDelete: () => void; showDelete?: boolean }) {
  return (
    <div className="flex items-center gap-1.5 py-1 w-full">
      {children}
      {showDelete && (
        <button onClick={onDelete} className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-60 hover:bg-destructive/10 hover:text-destructive hover:opacity-100" title="Delete">
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function AddRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-2 px-2 py-2.5 text-sm font-medium text-primary hover:bg-accent/50">
      <Plus className="h-4 w-4" /> {label}
    </button>
  );
}

function Footer({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-center justify-between px-2 py-2.5">
      <div>
        <span className="text-sm font-semibold">{label}</span>
        {sub ? <span className="ml-2 text-xs text-muted-foreground">{sub}</span> : null}
      </div>
      <span className="text-base font-bold tabular-nums">{value}</span>
    </div>
  );
}

/* ---------- Add Entry Dialog ---------- */

interface AddEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab: string;
  monthId: string;
  origin?: string;
  envelopes?: string[];
}

function AddEntryDialog({ open, onOpenChange, tab, monthId, origin, envelopes }: AddEntryDialogProps) {
  const [name, setName] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [isImpulse, setIsImpulse] = React.useState(false);
  const [debtKind, setDebtKind] = React.useState<"C" | "D">("D");
  const [via, setVia] = React.useState("");

  // States for Account & Envelope customization
  const [accountKind, setAccountKind] = React.useState<"cash" | "mobile" | "dps">("cash");
  const [color, setColor] = React.useState("blue");
  const [emojiInput, setEmojiInput] = React.useState("");
  const [monthlyDeposit, setMonthlyDeposit] = React.useState("");
  const [tenure, setTenure] = React.useState("");
  const [showSuggestions, setShowSuggestions] = React.useState(false);

  const suggestionsContainerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (suggestionsContainerRef.current && !suggestionsContainerRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const suggestions = useLiveQuery(async () => {
    if (!open) return [];
    if (tab === "expenses") {
      const expenses = await db.expenses.toArray();
      const uniqueCats = Array.from(new Set(expenses.map(e => e.category).filter(Boolean)));
      return uniqueCats.sort();
    } else if (tab === "income") {
      const incomes = await db.incomes.toArray();
      const uniqueSources = Array.from(new Set(incomes.map(i => i.source).filter(Boolean)));
      return uniqueSources.sort();
    } else if (tab === "debt") {
      const debts = await db.debts.toArray();
      const uniquePersons = Array.from(new Set(debts.map(d => d.person).filter(Boolean)));
      return uniquePersons.sort();
    }
    return [];
  }, [tab, open]);

  const options = React.useMemo(() => {
    const sug = suggestions || [];
    if (tab === "expenses") {
      return Array.from(new Set([...(envelopes || []), ...sug])).filter(Boolean).sort();
    }
    return sug;
  }, [suggestions, envelopes, tab]);

  const filteredOptions = React.useMemo(() => {
    const term = name.trim().toLowerCase();
    if (!term) return options;
    return options.filter(opt => opt.toLowerCase().includes(term));
  }, [options, name]);

  async function handleDeleteSavedEntries(opt: string) {
    if (!confirm(`Are you sure you want to permanently delete all saved entries matching "${opt}" from this device and the cloud? This action cannot be undone.`)) {
      return;
    }
    try {
      if (tab === "expenses") {
        const matches = await db.expenses.filter(r => r.category === opt).toArray();
        for (const r of matches) {
          await repo.deleteExpense(r.id);
        }
      } else if (tab === "income") {
        const matches = await db.incomes.filter(r => r.source === opt).toArray();
        for (const r of matches) {
          await repo.deleteIncome(r.id);
        }
      } else if (tab === "debt") {
        const matches = await db.debts.filter(r => r.person === opt).toArray();
        for (const r of matches) {
          await repo.deleteDebt(r.id);
        }
      }
      toast.success(`Deleted all entries matching "${opt}"`);
    } catch (err: any) {
      toast.error(`Failed to delete entries: ${err.message || String(err)}`);
    }
  }

  function reset() {
    setName(""); setAmount(""); setDate(""); setNotes(""); setIsImpulse(false); setDebtKind("D"); setVia("");
    setAccountKind("cash"); setColor("blue"); setEmojiInput(""); setMonthlyDeposit(""); setTenure("");
    setShowSuggestions(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name || !amount) return;
    if ((tab === "income" || tab === "expenses") && !via) return;

    const amt = parseFloat(amount) || 0;
    const d = date || null;

    const targetMonthId = d ? await repo.getOrCreateMonthIdForDate(d, monthId) : monthId;

    if (tab === "accounts") {
      const isDps = accountKind === "dps";
      await repo.addAccount(targetMonthId, { 
        name, 
        balance: amt, 
        notes,
        kind: accountKind,
        emoji: emojiInput.trim() || "💳",
        color: color,
        monthlyDeposit: isDps ? (parseFloat(monthlyDeposit) || 0) : null,
        tenure: isDps ? tenure : null,
        group: isDps ? "DPS" : null
      });
    } else if (tab === "income") {
      await repo.addIncome(targetMonthId, { source: name, received: amt, date: d, notes, via });
    } else if (tab === "expenses") {
      await repo.addExpense(targetMonthId, { 
        category: name, 
        spent: amt, 
        date: d, 
        notes, 
        isImpulse, 
        via,
        color: color,
        icon: emojiInput.trim() || "🛒"
      });
    } else if (tab === "debt") {
      await repo.addDebt(targetMonthId, { person: name, amount: amt, date: d, description: notes, kind: debtKind });
    } else if (tab === "goals") {
      await repo.addGoal(targetMonthId, { goal: name, target: amt, deadline: notes });
    }

    reset();
    onOpenChange(false);
  }

  const titleIcon = { accounts: <Wallet className="h-5 w-5" />, income: <Banknote className="h-5 w-5" />, expenses: <ShoppingCart className="h-5 w-5" />, debt: <Handshake className="h-5 w-5" />, goals: <Target className="h-5 w-5" /> }[tab];
  const title = tab === "accounts" ? "Add Account" : tab === "income" ? "Add Income" : tab === "expenses" ? "Add Expense" : tab === "debt" ? "Add Debt/Credit" : "Add Target";
  const nameIcon = { accounts: <Wallet className="h-3.5 w-3.5" />, income: <Tag className="h-3.5 w-3.5" />, expenses: <Tag className="h-3.5 w-3.5" />, debt: <User className="h-3.5 w-3.5" />, goals: <Target className="h-3.5 w-3.5" /> }[tab];
  const nameLabel = tab === "accounts" ? "Account name" : tab === "income" ? "Source" : tab === "expenses" ? "Category" : tab === "debt" ? "Person" : "Target";
  const amountLabel = tab === "accounts" ? "Balance" : tab === "goals" ? "Target amount" : "Amount";

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent className="sm:max-w-md" style={origin ? { transformOrigin: origin } : undefined}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">{titleIcon} {title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Name / label field */}
          <div className="space-y-1.5">
            <Label htmlFor="entry-name" className="inline-flex items-center gap-1.5">{nameIcon} {nameLabel}</Label>
            {tab === "expenses" || tab === "income" || tab === "debt" ? (
              <div className="relative" ref={suggestionsContainerRef}>
                <Input
                  id="entry-name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  placeholder={nameLabel}
                  autoComplete="off"
                  autoFocus
                />
                {showSuggestions && filteredOptions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-48 overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-lg">
                    {filteredOptions.map((opt) => (
                      <div
                        key={opt}
                        className="group flex items-center justify-between rounded px-2.5 py-1.5 text-sm cursor-pointer hover:bg-accent hover:text-accent-foreground"
                        onClick={() => {
                          setName(opt);
                          setShowSuggestions(false);
                        }}
                      >
                        <span className="truncate">{opt}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteSavedEntries(opt);
                          }}
                          className="opacity-0 group-hover:opacity-100 hover:text-destructive p-0.5 rounded transition-all ml-2"
                          title={`Delete all saved entries for "${opt}"`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <Input id="entry-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={nameLabel} autoFocus />
            )}
          </div>

          {tab === "accounts" && (
            <div className="space-y-1.5">
              <Label htmlFor="account-kind">Account Type</Label>
              <select
                id="account-kind"
                value={accountKind}
                onChange={(e) => setAccountKind(e.target.value as any)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="cash">Cash / Wallet</option>
                <option value="mobile">Mobile / Bank</option>
                <option value="dps">DPS (Deposit Scheme)</option>
              </select>
            </div>
          )}

          {tab === "accounts" && accountKind === "dps" && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="monthly-deposit">Monthly Deposit Amount</Label>
                <Input
                  id="monthly-deposit"
                  type="number"
                  step="any"
                  value={monthlyDeposit}
                  onChange={(e) => setMonthlyDeposit(e.target.value)}
                  placeholder="e.g. 5000"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tenure">Tenure Duration</Label>
                <Input
                  id="tenure"
                  value={tenure}
                  onChange={(e) => setTenure(e.target.value)}
                  placeholder="e.g. 3 years or 36 months"
                />
              </div>
            </>
          )}

          {tab === "accounts" && (
            /* Icon Selection */
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between">
                <Label>Icon / Emoji</Label>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span>Preview:</span>
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary font-normal text-xl leading-none">
                    {getAccountIcon(emojiInput.trim() || "💳")}
                  </div>
                </div>
              </div>

              {/* Custom Emoji Input */}
              <Input
                value={emojiInput}
                onChange={(e) => setEmojiInput(e.target.value)}
                placeholder="Type/paste custom emoji (e.g. 💳, 🏦, 🍔)"
                className="text-sm"
                maxLength={4}
              />
            </div>
          )}


          {/* Amount */}
          <div className="space-y-1.5">
            <Label htmlFor="entry-amount" className="inline-flex items-center gap-1.5"><Hash className="h-3.5 w-3.5" /> {amountLabel}</Label>
            <Input id="entry-amount" type="number" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </div>

          {/* Date — for income, expenses, debt */}
          {(tab === "income" || tab === "expenses" || tab === "debt") && (
            <div className="space-y-1.5">
              <Label htmlFor="entry-date" className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" /> Date</Label>
              <Input id="entry-date" type="date" min="2000-01-01" max="2100-12-31" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          )}

          {/* Via — income & expenses */}
          {(tab === "income" || tab === "expenses") && (
            <div className="space-y-1.5">
              <Label htmlFor="entry-via">{tab === "expenses" ? "Spent from (Via)" : "Via"}</Label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "bKash", icon: <Smartphone className="h-3 w-3" /> },
                  { id: "Nagad", icon: <Smartphone className="h-3 w-3" /> },
                  { id: "Cash", icon: <CircleDollarSign className="h-3 w-3" /> },
                  { id: "Bank", icon: <Landmark className="h-3 w-3" /> },
                  { id: "Rocket", icon: <Rocket className="h-3 w-3" /> },
                  { id: "Other", icon: <Layers className="h-3 w-3" /> },
                ].map(({ id: method, icon }) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setVia(via === method ? "" : method)}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      via === method
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:bg-accent"
                    }`}
                  >
                    {icon} {method}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Notes / description */}
          <div className="space-y-1.5">
            <Label htmlFor="entry-notes" className="inline-flex items-center gap-1.5">
              {tab === "goals" ? <Clock className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
              {tab === "goals" ? "Deadline" : tab === "debt" ? "Description" : "Notes"}
            </Label>
            {tab === "goals" ? (
              <Input id="entry-notes" type="date" min="2000-01-01" max="2100-12-31" value={notes} onChange={(e) => setNotes(e.target.value)} />
            ) : (
              <Input id="entry-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
            )}
          </div>

          {/* Impulse toggle — expenses only */}
          {tab === "expenses" && (
            <label className="flex items-center gap-2 cursor-pointer">
              <button
                type="button"
                onClick={() => setIsImpulse(!isImpulse)}
                className={`text-lg transition-opacity ${isImpulse ? "opacity-100" : "opacity-25 grayscale"}`}
              >
                🔴
              </button>
              <span className="text-sm">Impulse buy</span>
            </label>
          )}

          {/* Debt kind — debt only */}
          {tab === "debt" && (
            <div className="space-y-1.5">
              <Label className="inline-flex items-center gap-1.5"><Handshake className="h-3.5 w-3.5" /> Type</Label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDebtKind("C")}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 text-sm font-medium transition-colors ${
                    debtKind === "C" 
                      ? "border-destructive bg-destructive/10 text-destructive" 
                      : "border-border text-muted-foreground hover:bg-muted"
                  }`}
                >
                  <ArrowUpCircle className="h-4 w-4" /> I owe them
                </button>
                <button
                  type="button"
                  onClick={() => setDebtKind("D")}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 text-sm font-medium transition-colors ${
                    debtKind === "D" 
                      ? "border-blue-500 bg-blue-500/10 text-blue-500" 
                      : "border-border text-muted-foreground hover:bg-muted"
                  }`}
                >
                  <ArrowDownCircle className="h-4 w-4" /> They owe me
                </button>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { reset(); onOpenChange(false); }} className="gap-1.5"><X className="h-4 w-4" /> Cancel</Button>
            <Button 
              type="submit" 
              className="gap-1.5"
              disabled={((tab === "income" || tab === "expenses") && !via) || !name || !amount}
            >
              <Check className="h-4 w-4" /> Add
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TransferDialog({
  open,
  onOpenChange,
  accounts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: repo.AccountRow[];
}) {
  const [fromId, setFromId] = React.useState("");
  const [toId, setToId] = React.useState("");
  const [amount, setAmount] = React.useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!fromId || !toId || fromId === toId) return;
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) return;

    const fromAcc = accounts.find((a) => a.id === fromId);
    const toAcc = accounts.find((a) => a.id === toId);
    if (!fromAcc || !toAcc) return;

    // Deduct from fromAcc
    await repo.updateAccount(fromId, { balance: (fromAcc.balance || 0) - amt });
    // Add to toAcc
    await repo.updateAccount(toId, { balance: (toAcc.balance || 0) + amt });

    setFromId("");
    setToId("");
    setAmount("");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ArrowRightLeft className="h-5 w-5" /> Transfer</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label>From Account</Label>
            <select
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
            >
              <option value="">-- Select Source --</option>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.name} ({a.balance})</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>To Account</Label>
            <select
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
            >
              <option value="">-- Select Destination --</option>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.name} ({a.balance})</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Amount</Label>
            <Input type="number" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!fromId || !toId || fromId === toId || !amount}>Transfer</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SettleDebtDialog({
  open,
  onOpenChange,
  debt,
  accounts,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  debt: any | null;
  accounts: repo.AccountRow[];
  onConfirm: (accountId: string) => void;
}) {
  const [accountId, setAccountId] = React.useState("");

  React.useEffect(() => {
    if (open) setAccountId("");
  }, [open]);

  if (!debt) return null;

  const isReceivable = debt.kind === "D";
  const actionText = isReceivable ? "received the money into" : "paid the money from";
  const titleText = isReceivable ? "Receive Debt Payment" : "Settle Payable";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{titleText}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <p className="text-sm text-muted-foreground">
            You are marking the entry for <strong className="text-foreground">{debt.person}</strong> of <strong className="text-foreground">{debt.amount}</strong> as settled.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="settle-account">Which account was this {actionText}?</Label>
            <select
              id="settle-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
            >
              <option value="">-- Select Account --</option>
              {accounts.map(a => (
                <option key={a.id} value={a.id}>{a.name} (Balance: {a.balance})</option>
              ))}
            </select>
          </div>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button 
            disabled={!accountId} 
            onClick={() => onConfirm(accountId)}
          >
            Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
