"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { MonthDetail } from "@/components/month-detail";

export default function MonthPage() {
  const params = useParams<{ period: string }>();
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading…</div>}>
      <MonthDetail period={params.period} />
    </Suspense>
  );
}
