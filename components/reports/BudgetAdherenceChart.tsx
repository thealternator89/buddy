'use client';

import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Cell,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  type MouseHandlerDataParam,
} from 'recharts';
import { AlertTriangle } from 'lucide-react';
import { BudgetAdherencePeriodPoint } from '@/lib/actions/reports';
import { formatCurrency } from '@/lib/utils/currency';
import { formatShortIsoDate } from '@/lib/utils/budget';
import { formatCompactCurrencyAxis } from '@/lib/utils/reports';

interface BudgetAdherenceChartProps {
  periods: BudgetAdherencePeriodPoint[];
  frequencyChangeDate: string | null;
  onSelectPeriod: (period: BudgetAdherencePeriodPoint) => void;
}

interface BudgetAdherenceDatum {
  key: string;
  label: string;
  spentDollars: number;
  targetDollars: number;
  period: BudgetAdherencePeriodPoint;
}

export function BudgetAdherenceChart({
  periods,
  frequencyChangeDate,
  onSelectPeriod,
}: BudgetAdherenceChartProps) {
  if (periods.length === 0) {
    return (
      <div className="space-y-3">
        <div className="flex h-[340px] sm:h-[400px] items-center justify-center rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 text-sm text-zinc-500 dark:text-zinc-400 px-4 text-center">
          No budget periods available in the selected date window.
        </div>
        {frequencyChangeDate && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Budget frequency changed on {formatShortIsoDate(frequencyChangeDate)}, so earlier
              periods are not shown.
            </span>
          </div>
        )}
      </div>
    );
  }

  const data: BudgetAdherenceDatum[] = periods.map((p) => ({
    key: p.key,
    label: p.label,
    spentDollars: p.spentCents / 100,
    targetDollars: p.targetCents / 100,
    period: p,
  }));

  const maxDataDollars = Math.max(
    ...data.map((d) => Math.max(d.spentDollars, d.targetDollars)),
    10
  );
  const yDomainMax = Math.ceil(maxDataDollars * 1.1);

  const uniqueTargets = new Set(periods.map((p) => p.targetCents));
  const hasConstantTarget = uniqueTargets.size === 1;
  const constantTargetDollars = periods[0].targetCents / 100;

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
    <div className="space-y-3">
      <div className="h-[340px] sm:h-[400px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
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
              domain={[0, yDomainMax]}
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
                const datum = payload[0]?.payload as BudgetAdherenceDatum | undefined;
                if (!datum) return null;
                const { period } = datum;
                const diffAbs = Math.abs(period.deltaCents);
                return (
                  <div className="rounded-xl border border-zinc-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur-xs dark:border-zinc-700 dark:bg-zinc-900/95 text-xs space-y-1.5">
                    <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {period.rangeLabel}
                    </div>
                    <div className="space-y-1 tabular-nums">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-zinc-600 dark:text-zinc-300">Budget Target</span>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {formatCurrency(period.targetCents)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                          <span
                            className={`h-2.5 w-2.5 rounded-xs ${
                              period.isOverBudget ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                          />
                          Spent ({Math.round(period.percentUsed)}%)
                        </span>
                        <span
                          className={`font-semibold ${
                            period.isOverBudget
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {formatCurrency(period.spentCents)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4 border-t border-zinc-200 dark:border-zinc-800 pt-1">
                        <span className="font-medium text-zinc-700 dark:text-zinc-300">
                          {period.isOverBudget ? 'Over budget' : 'Under budget'}
                        </span>
                        <span
                          className={`font-bold ${
                            period.isOverBudget
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {formatCurrency(diffAbs)}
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
            <Bar
              dataKey="spentDollars"
              name="Spend"
              radius={[4, 4, 0, 0]}
              maxBarSize={44}
              cursor="pointer"
            >
              {data.map((entry) => (
                <Cell
                  key={entry.key}
                  fill={entry.period.isOverBudget ? '#f43f5e' : '#10b981'}
                />
              ))}
            </Bar>
            {hasConstantTarget ? (
              <ReferenceLine
                y={constantTargetDollars}
                stroke="#71717a"
                strokeWidth={2}
                strokeDasharray="6 4"
              />
            ) : (
              <Line
                type="step"
                dataKey="targetDollars"
                name="Budget Target"
                stroke="#71717a"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Custom Legend */}
      <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-zinc-600 dark:text-zinc-400 pt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-xs bg-emerald-500" />
          Under budget
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-xs bg-rose-500" />
          Over budget
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-5 border-t-2 border-dashed border-zinc-600 dark:border-zinc-400" />
          Budget target
        </span>
      </div>

      {frequencyChangeDate && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Budget frequency changed on {formatShortIsoDate(frequencyChangeDate)}, so earlier
            periods are not shown.
          </span>
        </div>
      )}
    </div>
  );
}
