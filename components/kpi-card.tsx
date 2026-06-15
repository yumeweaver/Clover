import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function KpiCard({
  label,
  value,
  sub,
  tone = "default",
  icon,
  onClick,
  className,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "positive" | "negative" | "warning";
  icon?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  const toneClass = {
    default: "text-foreground",
    positive: "text-[hsl(var(--success))]",
    negative: "text-destructive",
    warning: "text-[hsl(var(--warning))]",
  }[tone];

  return (
    <Card onClick={onClick} className={cn(onClick && "cursor-pointer transition-colors hover:bg-accent/60", className)}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
          {icon ? <span className="text-muted-foreground">{icon}</span> : null}
        </div>
        <div className={cn("mt-1.5 text-2xl font-bold tabular-nums", toneClass)}>{value}</div>
        {sub ? <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div> : null}
      </CardContent>
    </Card>
  );
}
