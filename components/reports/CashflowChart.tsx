'use client';

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  type MouseHandlerDataParam,
} from 'recharts';
import { CashflowPeriodPoint } from '@/lib/actions/reports';
import { formatCurrency } from '@/lib/utils/currency';
import { formatCompactCurrencyAxis } from '@/lib/utils/reports';

interface CashflowChartProps {
  periods: CashflowPeriodPoint[];
  onSelectPeriod: (period: CashflowPeriodPoint) => void;
}

interface CashflowChartDatum {
  key: string;
  label: string;
  incomingDollars: number;
  outgoingDollars: number;
  period: CashflowPeriodPoint;
}

export function CashflowChart({ periods, onSelectPeriod }: CashflowChartProps) {
  if (periods.length === 0) {
    return (
      <div className="flex h-[340px] sm:h-[400px] items-center justify-center rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 text-sm text-zinc-500 dark:text-zinc-400">
        No periods in the selected date window.
      </div>
    );
  }

  const data: CashflowChartDatum[] = periods.map((p) => ({
    key: p.key,
    label: p.label,
    incomingDollars: p.incomingCents / 100,
    outgoingDollars: p.outgoingCents / 100,
    period: p,
  }));

  const handleChartClick = (state: MouseHandlerDataParam) => {
    const idx =
      typeof state.activeTooltipIndex === 'number'
        ? state.activeTooltipIndex
        : Number(state.activeTooltipIndex);
    if (Number.isInteger(idx) && idx >= 0 && idx < periods.length) {
      onSelectPeriod(periods[idx]);
    }
  };

  return (
    <div className="h-[340px] sm:h-[400px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 12, right: 16, left: 4, bottom: 8 }}
          barGap={4}
          onClick={handleChartClick}
          style={{ cursor: 'pointer' }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="currentColor"
            className="text-zinc-200 dark:text-zinc-800"
          />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 12, fill: '#71717a' }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            tickFormatter={(v) => formatCompactCurrencyAxis(Number(v))}
            tick={{ fontSize: 12, fill: '#71717a' }}
            axisLine={false}
            tickLine={false}
            width={58}
          />
          <Tooltip
            cursor={{ fill: 'rgba(113, 113, 122, 0.08)' }}
            content={({ active, payload }) => {
              if (!active || !payload || payload.length === 0) return null;
              const datum = payload[0]?.payload as CashflowChartDatum | undefined;
              if (!datum) return null;
              const { period } = datum;
              return (
                <div className="rounded-xl border border-zinc-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur-xs dark:border-zinc-700 dark:bg-zinc-900/95 text-xs space-y-1.5">
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {period.rangeLabel}
                  </div>
                  <div className="space-y-1 tabular-nums">
                    <div className="flex items-center justify-between gap-4">
                      <span className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                        <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                        Incoming
                      </span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(period.incomingCents)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                        <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
                        Outgoing
                      </span>
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        {formatCurrency(period.outgoingCents)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4 border-t border-zinc-200 dark:border-zinc-800 pt-1">
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">Net</span>
                      <span
                        className={`font-bold ${
                          period.netCents < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {formatCurrency(period.netCents, { showSign: true })}
                      </span>
                    </div>
                  </div>
                  <div className="pt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">
                    Click bar to view transactions
                  </div>
                </div>
              );
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
          />
          <Bar
            dataKey="incomingDollars"
            name="Incoming"
            fill="#10b981"
            radius={[4, 4, 0, 0]}
            maxBarSize={36}
            cursor="pointer"
          />
          <Bar
            dataKey="outgoingDollars"
            name="Outgoing"
            fill="#f43f5e"
            radius={[4, 4, 0, 0]}
            maxBarSize={36}
            cursor="pointer"
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
