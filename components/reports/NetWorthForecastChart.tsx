'use client';

import Link from 'next/link';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { AlertTriangle, Info } from 'lucide-react';
import {
  NetWorthForecastPeriodPoint,
  NetWorthForecastReportData,
} from '@/lib/actions/reports';
import { formatCurrency } from '@/lib/utils/currency';
import {
  formatCompactCurrencyAxis,
  formatIsoDateMedium,
} from '@/lib/utils/reports';

interface NetWorthForecastChartProps {
  data: NetWorthForecastReportData | null;
  isSingleAccount?: boolean;
}

interface ForecastChartDatum {
  key: string;
  label: string;
  balanceDollars: number;
  period: NetWorthForecastPeriodPoint;
}

interface CustomDotProps {
  cx?: number;
  cy?: number;
  index?: number;
  payload?: ForecastChartDatum;
}

function renderForecastDot({ cx, cy, index, payload }: CustomDotProps) {
  if (typeof cx !== 'number' || typeof cy !== 'number') {
    return null;
  }

  const key = payload?.key ?? index;
  if (payload?.period.isCurrentState) {
    return (
      <circle
        key={key}
        cx={cx}
        cy={cy}
        r={5}
        fill="#10b981"
        stroke="#ffffff"
        strokeWidth={2}
      />
    );
  }

  return (
    <circle
      key={key}
      cx={cx}
      cy={cy}
      r={3.5}
      fill="#10b981"
      strokeWidth={0}
    />
  );
}

export function NetWorthForecastChart({
  data,
  isSingleAccount = false,
}: NetWorthForecastChartProps) {
  if (!data || data.periods.length === 0) {
    return (
      <div className="flex h-[340px] sm:h-[400px] items-center justify-center rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 text-sm text-zinc-500 dark:text-zinc-400">
        No forecast periods available.
      </div>
    );
  }

  const chartData: ForecastChartDatum[] = data.periods.map((p) => ({
    key: p.key,
    label: p.label,
    balanceDollars: p.balanceCents / 100,
    period: p,
  }));

  const hasPositive = chartData.some((d) => d.balanceDollars > 0);
  const hasNegative = chartData.some((d) => d.balanceDollars < 0);
  const showZeroLine = hasPositive && hasNegative;
  const yAxisDomain: [number | 'auto', number | 'auto'] = !hasNegative
    ? [0, 'auto']
    : !hasPositive
      ? ['auto', 0]
      : ['auto', 'auto'];

  const paymentSummaryLabel =
    data.includedScheduledCount === 1
      ? '1 scheduled payment'
      : `${data.includedScheduledCount} scheduled payments`;
  const approxSummarySuffix =
    data.includedApproximateCount > 0
      ? ` (${data.includedApproximateCount} approx)`
      : '';

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/50">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {isSingleAccount ? 'Current Balance' : 'Current Net Worth'}
          </div>
          <div
            className={`mt-1 text-lg sm:text-xl font-bold tabular-nums ${
              data.startingBalanceCents < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-zinc-900 dark:text-zinc-100'
            }`}
          >
            {formatCurrency(data.startingBalanceCents)}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            As of {formatIsoDateMedium(data.todayStr)}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/50">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Projected Balance
          </div>
          <div
            className={`mt-1 text-lg sm:text-xl font-bold tabular-nums ${
              data.projectedEndBalanceCents < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-zinc-900 dark:text-zinc-100'
            }`}
          >
            {formatCurrency(data.projectedEndBalanceCents)}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            On {formatIsoDateMedium(data.targetDate)}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/50">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Projected Change
          </div>
          <div
            className={`mt-1 text-lg sm:text-xl font-bold tabular-nums ${
              data.totalChangeCents < 0
                ? 'text-rose-600 dark:text-rose-400'
                : data.totalChangeCents > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-zinc-700 dark:text-zinc-300'
            }`}
          >
            {formatCurrency(data.totalChangeCents, { showSign: true })}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            {paymentSummaryLabel}
            {approxSummarySuffix}
          </div>
        </div>
      </div>

      {/* Line Chart */}
      <div className="h-[340px] sm:h-[400px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 12, right: 16, left: 4, bottom: 8 }}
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
                const datum = payload[0]?.payload as ForecastChartDatum | undefined;
                if (!datum) return null;
                const { period } = datum;

                if (period.isCurrentState) {
                  return (
                    <div className="rounded-xl border border-zinc-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur-xs dark:border-zinc-700 dark:bg-zinc-900/95 text-xs space-y-1.5">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {period.rangeLabel}
                      </div>
                      <div className="flex items-center justify-between gap-4 tabular-nums">
                        <span className="text-zinc-600 dark:text-zinc-300">
                          Current Balance
                        </span>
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
                    </div>
                  );
                }

                return (
                  <div className="rounded-xl border border-zinc-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur-xs dark:border-zinc-700 dark:bg-zinc-900/95 text-xs space-y-1.5">
                    <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {period.rangeLabel}
                    </div>
                    <div className="space-y-1 tabular-nums">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-zinc-600 dark:text-zinc-300">
                          Projected Balance
                        </span>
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
                        <span className="text-zinc-600 dark:text-zinc-300">
                          Period Change
                        </span>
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
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-zinc-600 dark:text-zinc-300">
                          Change from Today
                        </span>
                        <span
                          className={`font-semibold ${
                            period.cumulativeChangeCents < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : period.cumulativeChangeCents > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {formatCurrency(period.cumulativeChangeCents, { showSign: true })}
                        </span>
                      </div>
                      {(period.incomingCents > 0 || period.outgoingCents > 0) && (
                        <div className="space-y-1 border-t border-zinc-200 pt-1 dark:border-zinc-800">
                          {period.incomingCents > 0 && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-zinc-600 dark:text-zinc-300">
                                Scheduled In
                              </span>
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                {formatCurrency(period.incomingCents, { showSign: true })}
                              </span>
                            </div>
                          )}
                          {period.outgoingCents > 0 && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-zinc-600 dark:text-zinc-300">
                                Scheduled Out
                              </span>
                              <span className="font-semibold text-rose-600 dark:text-rose-400">
                                {formatCurrency(-period.outgoingCents, { showSign: true })}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    {period.scheduledCount > 0 && (
                      <div className="pt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">
                        {period.scheduledCount}{' '}
                        {period.scheduledCount === 1
                          ? 'scheduled payment'
                          : 'scheduled payments'}
                        {period.approximateCount > 0
                          ? ` (${period.approximateCount} approximate)`
                          : ''}
                      </div>
                    )}
                  </div>
                );
              }}
            />
            <Line
              type="monotone"
              dataKey="balanceDollars"
              name="Projected Balance"
              stroke="#10b981"
              strokeWidth={2.5}
              strokeDasharray="6 4"
              dot={renderForecastDot}
              activeDot={{
                r: 6,
                fill: '#10b981',
                stroke: '#ffffff',
                strokeWidth: 2,
              }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Notices */}
      {data.excludedUnsetApproximateCount > 0 ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            {data.excludedUnsetApproximateCount === 1
              ? '1 approximate scheduled payment has no estimated amount and is excluded from this projection.'
              : `${data.excludedUnsetApproximateCount} approximate scheduled payments have no estimated amount and are excluded from this projection.`}{' '}
            <Link
              href="/scheduled"
              className="font-semibold underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-200"
            >
              Set estimates in Scheduled
            </Link>
          </span>
        </div>
      ) : data.includedScheduledCount === 0 ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950/50 dark:text-zinc-400">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-zinc-400" />
          <span>
            No active scheduled payments apply to this selection, so the projected balance remains flat.{' '}
            <Link
              href="/scheduled"
              className="font-semibold text-zinc-800 underline underline-offset-2 hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-zinc-50"
            >
              Manage scheduled payments
            </Link>
          </span>
        </div>
      ) : null}

      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
        Projection plays out scheduled payments (including estimated amounts on approximate schedules) assuming current balances and payment values remain unchanged.
      </p>
    </div>
  );
}
