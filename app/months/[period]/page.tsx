"use client";

import { useParams } from "next/navigation";
import { MonthDetail } from "@/components/month-detail";

export default function MonthPage() {
  const params = useParams<{ period: string }>();
  return <MonthDetail period={params.period} />;
}
