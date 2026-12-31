'use client';

import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  type MouseHandlerDataParam,
} from 'recharts';
import { NetWorthPeriodPoint } from '@/lib/actions/reports';
import { formatCurrency } from '@/lib/utils/currency';
import { formatCompactCurrencyAxis } from '@/lib/utils/reports';

interface NetWorthChartProps {
  periods: NetWorthPeriodPoint[];
  onSelectPeriod: (period: NetWorthPeriodPoint) => void;
}

interface NetWorthChartDatum {
  key: string;
  label: string;
  balanceDollars: number;
  period: NetWorthPeriodPoint;
}

export function NetWorthChart({ periods, onSelectPeriod }: NetWorthChartProps) {
  if (periods.length === 0) {
    return (
      <div className="flex h-[340px] sm:h-[400px] items-center justify-center rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 text-sm text-zinc-500 dark:text-zinc-400">
        No periods in the selected date window.
      </div>
    );
  }

  const data: NetWorthChartDatum[] = periods.map((p) => ({
    key: p.key,
    label: p.label,
    balanceDollars: p.balanceCents / 100,
    period: p,
  }));

  const hasPositive = data.some((d) => d.balanceDollars > 0);
  const hasNegative = data.some((d) => d.balanceDollars < 0);
  const showZeroLine = hasPositive && hasNegative;
  const yAxisDomain: [number | 'auto', number | 'auto'] = !hasNegative
    ? [0, 'auto']
    : !hasPositive
      ? ['auto', 0]
      : ['auto', 'auto'];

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
        <LineChart
          data={data}
          margin={{ top: 12, right: 16, left: 4, bottom: 8 }}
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
            domain={yAxisDomain}
            tickFormatter={(v) => formatCompactCurrencyAxis(Number(v))}
            tick={{ fontSize: 12, fill: '#71717a' }}
            axisLine={false}
            tickLine={false}
            width={62}
          />
          {showZeroLine && (
            <ReferenceLine
              y={0}
              stroke="#71717a"
              strokeDasharray="4 4"
              strokeOpacity={0.6}
            />
          )}
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload || payload.length === 0) return null;
              const datum = payload[0]?.payload as NetWorthChartDatum | undefined;
              if (!datum) return null;
              const { period } = datum;
              return (
                <div className="rounded-xl border border-zinc-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur-xs dark:border-zinc-700 dark:bg-zinc-900/95 text-xs space-y-1.5">
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {period.rangeLabel}
                  </div>
                  <div className="space-y-1 tabular-nums">
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-zinc-600 dark:text-zinc-300">Closing Balance</span>
                      <span
                        className={`font-bold ${
                          period.balanceCents < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        {formatCurrency(period.balanceCents)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-zinc-600 dark:text-zinc-300">Period Change</span>
                      <span
                        className={`font-semibold ${
                          period.changeCents < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : period.changeCents > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {formatCurrency(period.changeCents, { showSign: true })}
                      </span>
                    </div>
                  </div>
                  <div className="pt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">
                    Click point to view period transactions
                  </div>
                </div>
              );
            }}
          />
          <Line
            type="monotone"
            dataKey="balanceDollars"
            name="Balance"
            stroke="#10b981"
            strokeWidth={2.5}
            dot={{ r: 3.5, fill: '#10b981', strokeWidth: 0 }}
            activeDot={{
              r: 6,
              fill: '#10b981',
              stroke: '#ffffff',
              strokeWidth: 2,
              cursor: 'pointer',
            }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
