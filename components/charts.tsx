"use client";

import { useRouter } from "next/navigation";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useCurrency } from "@/hooks/use-currency";

const AXIS = "hsl(var(--muted-foreground))";
const GRID = "hsl(var(--border))";
const PRIMARY = "hsl(var(--primary))";
const DESTRUCTIVE = "hsl(var(--destructive))";
const WARNING = "hsl(var(--warning))";

export interface ChartPoint {
  label: string;
  period: string;
  [k: string]: string | number;
}

interface ChartProps {
  data: ChartPoint[];
  onPointClick?: (period: string) => void;
}

const tooltipStyle = {
  background: "hsl(var(--popover))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 12,
  color: "hsl(var(--popover-foreground))",
  fontSize: 12,
};

function fmtK(n: number) {
  if (Math.abs(n) >= 1000) return `${Math.round(n / 100) / 10}k`;
  return String(n);
}

function handleClick(data: ChartPoint[], onPointClick?: (period: string) => void) {
  if (!onPointClick) return undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (state: any) => {
    if (state?.activePayload?.[0]?.payload?.period) {
      onPointClick(state.activePayload[0].payload.period);
    }
  };
}

/** Net savings over time — area, green, with a zero baseline. */
export function NetSavingsChart({ data, onPointClick }: ChartProps) {
  const { formatMain } = useCurrency();
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} onClick={handleClick(data, onPointClick)} style={onPointClick ? { cursor: "pointer" } : undefined}>
        <defs>
          <linearGradient id="netFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={PRIMARY} stopOpacity={0.4} />
            <stop offset="100%" stopColor={PRIMARY} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey="label" stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={fmtK} tickLine={false} axisLine={false} width={44} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [formatMain(Number(v)), "Net"]} />
        <Area type="monotone" dataKey="net" stroke={PRIMARY} strokeWidth={2} fill="url(#netFill)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Income vs expenses — grouped bars. */
export function IncomeExpenseChart({ data, onPointClick }: ChartProps) {
  const { formatMain } = useCurrency();
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} onClick={handleClick(data, onPointClick)} style={onPointClick ? { cursor: "pointer" } : undefined}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey="label" stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={fmtK} tickLine={false} axisLine={false} width={44} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [formatMain(Number(v)), n === "income" ? "Income" : "Expenses"]} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="income" fill={PRIMARY} radius={[4, 4, 0, 0]} />
        <Bar dataKey="expenses" fill={WARNING} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Impulse (🔴) spend per month — red bars, highlights the leak. */
export function ImpulseChart({ data, onPointClick }: ChartProps) {
  const { formatMain } = useCurrency();
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} onClick={handleClick(data, onPointClick)} style={onPointClick ? { cursor: "pointer" } : undefined}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey="label" stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={fmtK} tickLine={false} axisLine={false} width={44} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [formatMain(Number(v)), "Impulse 🔴"]} />
        <Bar dataKey="impulse" radius={[4, 4, 0, 0]}>
          {data.map((_, i) => (
            <Cell key={i} fill={DESTRUCTIVE} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Total balance / net worth growth — line. */
export function BalanceChart({ data, onPointClick }: ChartProps) {
  const { formatMain } = useCurrency();
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} onClick={handleClick(data, onPointClick)} style={onPointClick ? { cursor: "pointer" } : undefined}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
        <XAxis dataKey="label" stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} />
        <YAxis stroke={AXIS} fontSize={11} tickFormatter={fmtK} tickLine={false} axisLine={false} width={44} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [formatMain(Number(v)), "Total"]} />
        <Line type="monotone" dataKey="balance" stroke={PRIMARY} strokeWidth={2.5} dot={{ r: 3 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
