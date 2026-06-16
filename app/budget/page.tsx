import { Suspense } from "react";
import { BudgetManager } from "@/components/budget-manager";

export default function BudgetPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading…</div>}>
      <BudgetManager />
    </Suspense>
  );
}
