"use client";

import * as React from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { useCurrency } from "@/hooks/use-currency";
import { cn } from "@/lib/utils";
import { CalendarEntryType } from "@/lib/repo";
import { db } from "@/lib/db";

export function UniversalSearch({ 
  variant = "header", 
  showPlusButton = false 
}: { 
  variant?: "header" | "fab"; 
  showPlusButton?: boolean; 
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<"all" | CalendarEntryType>("all");
  const [results, setResults] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(false);
  const { formatMain } = useCurrency();

  // Load and search entries when query or filter changes
  React.useEffect(() => {
    if (!open) return;
    
    const delayDebounceFn = setTimeout(async () => {
      if (query.length < 2 && filter === "all") {
        setResults([]);
        return;
      }
      
      setLoading(true);
      try {
        const [incomes, expenses, debts, allMonths] = await Promise.all([
          db.incomes.toArray(),
          db.expenses.toArray(),
          db.debts.toArray(),
          db.months.toArray(),
        ]);
        
        const monthMap = new Map<string, string>();
        for (const m of allMonths) monthMap.set(m.id, m.period);

        let allEntries: any[] = [];
        
        for (const r of incomes) {
          allEntries.push({ id: r.id, type: "income", date: r.date, label: r.source || "Income", amount: r.received, notes: r.notes, monthPeriod: monthMap.get(r.monthId) ?? "" });
        }
        for (const r of expenses) {
          allEntries.push({ id: r.id, type: "expense", date: r.date, label: r.category || "Expense", amount: r.spent, notes: r.notes, monthPeriod: monthMap.get(r.monthId) ?? "", isImpulse: r.isImpulse });
        }
        for (const r of debts) {
          allEntries.push({ id: r.id, type: "debt", date: r.date, label: r.person || "Debt", amount: r.amount, notes: r.description, monthPeriod: monthMap.get(r.monthId) ?? "", debtKind: r.kind });
        }
        
        const lowerQuery = query.toLowerCase();
        
        const filtered = allEntries.filter(entry => {
          if (filter !== "all" && entry.type !== filter) return false;
          if (query.length < 2) return true; // If just filtering by type without query
          
          return (
            (entry.label && entry.label.toLowerCase().includes(lowerQuery)) ||
            (entry.notes && entry.notes.toLowerCase().includes(lowerQuery)) ||
            (entry.amount && String(entry.amount).includes(lowerQuery))
          );
        });
        
        setResults(filtered.slice(0, 50)); // Limit to 50 results
      } catch (err) {
        console.error("Search failed", err);
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(delayDebounceFn);
  }, [query, filter, open]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {variant === "fab" ? (
          <button
            className={cn(
              "fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-xl border-2 border-dashed border-primary/65 bg-background/95 backdrop-blur-md text-primary shadow-xl hover:border-primary/85 hover:bg-background transition-all active:scale-95 md:hidden",
              showPlusButton ? "bottom-36" : "bottom-20"
            )}
            title="Universal Search"
            aria-label="Universal Search"
          >
            <Search className="h-6 w-6" />
          </button>
        ) : (
          <Button variant="ghost" size="icon" className="absolute right-0 inline-flex" title="Universal Search">
            <Search className="h-5 w-5 md:h-4 md:w-4 text-muted-foreground hover:text-foreground transition-colors" />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg overflow-hidden flex flex-col max-h-[85vh]">
        <DialogHeader>
          <DialogTitle>Universal Search</DialogTitle>
        </DialogHeader>
        
        <div className="space-y-4 pt-2">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, category, or amount..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9 h-10"
              autoFocus
            />
          </div>
          
          <div className="flex gap-2 pb-2 overflow-x-auto scrollbar-none">
            {(["all", "income", "expense", "debt"] as const).map((f) => (
              <Badge
                key={f}
                variant={filter === f ? "default" : "outline"}
                className="cursor-pointer capitalize px-3 py-1"
                onClick={() => setFilter(f)}
              >
                {f}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto min-h-[300px] border rounded-md">
          {loading ? (
            <div className="flex justify-center items-center h-full text-muted-foreground">
              Searching...
            </div>
          ) : results.length > 0 ? (
            <div className="flex flex-col divide-y">
              {results.map((r, i) => (
                <button
                  key={`${r.id}-${i}`}
                  className="flex flex-col items-start p-3 hover:bg-muted/50 text-left transition-colors"
                  onClick={() => {
                    setOpen(false);
                    // Map type to the correct tab name
                    const tab = r.type === "expense" ? "expenses" : r.type;
                    window.location.href = `/months/${r.monthPeriod}?tab=${tab}`;
                  }}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="font-medium text-sm">{r.label || "Unnamed"}</span>
                    <span className={`text-sm font-medium ${
                      r.type === "income" ? "text-[hsl(var(--success))]" : 
                      r.type === "expense" ? "text-[hsl(var(--warning))]" : 
                      r.type === "debt" && r.debtKind === "D" ? "text-destructive" : 
                      "text-[hsl(var(--success))]"
                    }`}>
                      {r.type === "expense" ? "-" : r.type === "debt" && r.debtKind === "D" ? "-" : "+"}{formatMain(r.amount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between w-full mt-1">
                    <span className="text-xs text-muted-foreground line-clamp-1">
                      {r.notes || <span className="italic">No notes</span>}
                    </span>
                    <Badge variant="secondary" className="text-[10px] uppercase ml-2 shrink-0">
                      {r.type} • {r.date ? r.date.slice(5) : "No Date"}
                    </Badge>
                  </div>
                </button>
              ))}
            </div>
          ) : query.length >= 2 || filter !== "all" ? (
            <div className="flex justify-center items-center h-full text-muted-foreground">
              No results found.
            </div>
          ) : (
            <div className="flex justify-center items-center h-full text-muted-foreground">
              Type at least 2 characters to search.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
