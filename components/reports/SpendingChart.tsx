'use client';

import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  type PieLabelRenderProps,
} from 'recharts';
import { ArrowUpRight, EyeOff } from 'lucide-react';
import { formatCurrency } from '@/lib/utils/currency';
import {
  SPENDING_OTHER_SLICE_ID,
  SpendingCategoryItem,
  SpendingPieSlice,
  SpendingReportData,
  buildSpendingPieData,
} from '@/lib/utils/reports';
import { cn } from '@/lib/utils';

interface SpendingChartProps {
  data: SpendingReportData | null;
  excludedCategoryIds: string[];
  onToggleCategory: (categoryId: string) => void;
  onSelectAll: () => void;
  onExcludeAll: () => void;
  onSelectSlice: (slice: SpendingPieSlice) => void;
  onSelectCategoryRow: (item: SpendingCategoryItem) => void;
}

const RADIAN = Math.PI / 180;

function renderSliceLabel(props: PieLabelRenderProps) {
  const cx = Number(props.cx);
  const cy = Number(props.cy);
  const midAngle = Number(props.midAngle);
  const innerRadius = Number(props.innerRadius);
  const outerRadius = Number(props.outerRadius);
  const slice = props.payload as SpendingPieSlice | undefined;
  const percent = slice?.percent;

  if (
    !Number.isFinite(cx) ||
    !Number.isFinite(cy) ||
    !Number.isFinite(midAngle) ||
    !Number.isFinite(innerRadius) ||
    !Number.isFinite(outerRadius) ||
    typeof percent !== 'number' ||
    !Number.isFinite(percent) ||
    percent < 5
  ) {
    return null;
  }

  const radius = innerRadius + (outerRadius - innerRadius) * 0.55;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);

  return (
    <text
      x={x}
      y={y}
      fill="#ffffff"
      textAnchor="middle"
      dominantBaseline="central"
      className="text-[11px] font-bold pointer-events-none select-none"
      style={{ textShadow: '0 1px 2px rgba(0, 0, 0, 0.35)' }}
    >
      {`${Math.round(percent)}%`}
    </text>
  );
}

export function SpendingChart({
  data,
  excludedCategoryIds,
  onToggleCategory,
  onSelectAll,
  onExcludeAll,
  onSelectSlice,
  onSelectCategoryRow,
}: SpendingChartProps) {
  const [hoveredSliceId, setHoveredSliceId] = useState<string | null>(null);

  const excludedSet = useMemo(
    () => new Set(excludedCategoryIds),
    [excludedCategoryIds]
  );

  const derived = useMemo(
    () => buildSpendingPieData(data?.categories ?? [], excludedSet),
    [data, excludedSet]
  );

  if (!data || data.categories.length === 0) {
    return (
      <div className="flex h-[340px] sm:h-[400px] items-center justify-center rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 text-sm text-zinc-500 dark:text-zinc-400 px-4 text-center">
        No spending recorded in the selected date window.
      </div>
    );
  }

  const hasExclusions = derived.excludedTotalSpentCents > 0;
  const allIncluded = derived.includedCount === derived.totalCount;
  const allExcluded = derived.includedCount === 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Donut / Pie Chart Pane */}
      <div className="lg:col-span-7">
        {derived.includedTotalSpentCents === 0 ? (
          <div className="flex flex-col h-[340px] sm:h-[400px] items-center justify-center rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 text-center px-6">
            <EyeOff className="h-8 w-8 text-zinc-400 mb-3" />
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              All categories are currently excluded.
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-xs">
              Select one or more categories from the checklist to display the spending breakdown.
            </p>
            <button
              type="button"
              onClick={onSelectAll}
              className="mt-4 inline-flex items-center rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
            >
              Show all categories
            </button>
          </div>
        ) : (
          <div className="relative isolate h-[340px] sm:h-[400px] w-full">
            {/* Donut Center Summary */}
            <div className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center text-center px-16">
              <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                {hasExclusions ? 'Included Spending' : 'Total Spending'}
              </span>
              <span className="mt-0.5 text-lg sm:text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
                {formatCurrency(derived.includedTotalSpentCents)}
              </span>
              {hasExclusions && (
                <span className="mt-0.5 text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                  of {formatCurrency(derived.allTotalSpentCents)} total
                </span>
              )}
            </div>

            <div className="relative z-10 h-full w-full">
              <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={derived.slices}
                  dataKey="spentDollars"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius="48%"
                  outerRadius="82%"
                  paddingAngle={derived.slices.length > 1 ? 1.5 : 0}
                  cornerRadius={3}
                  isAnimationActive={false}
                  labelLine={false}
                  label={renderSliceLabel}
                  onClick={(_data, index) => {
                    if (index >= 0 && index < derived.slices.length) {
                      onSelectSlice(derived.slices[index]);
                    }
                  }}
                  onMouseEnter={(_data, index) => {
                    setHoveredSliceId(derived.slices[index]?.id ?? null);
                  }}
                  onMouseLeave={() => setHoveredSliceId(null)}
                >
                  {derived.slices.map((slice) => (
                    <Cell
                      key={slice.id}
                      fill={slice.color}
                      stroke="transparent"
                      cursor="pointer"
                      fillOpacity={
                        hoveredSliceId && hoveredSliceId !== slice.id ? 0.45 : 1
                      }
                    />
                  ))}
                </Pie>
                <Tooltip
                  wrapperStyle={{ zIndex: 20 }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const slice = payload[0]?.payload as SpendingPieSlice | undefined;
                    if (!slice) return null;

                    if (slice.isOther) {
                      const topMembers = slice.members.slice(0, 5);
                      const remainingCount = slice.members.length - topMembers.length;
                      return (
                        <div className="rounded-xl border border-zinc-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur-xs dark:border-zinc-700 dark:bg-zinc-900/95 text-xs space-y-2 max-w-[260px]">
                          <div className="flex items-center justify-between gap-4 font-semibold text-zinc-900 dark:text-zinc-100">
                            <span className="flex items-center gap-1.5">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: slice.color }}
                              />
                              Other ({slice.members.length} categories)
                            </span>
                          </div>
                          <div className="space-y-1 tabular-nums border-b border-zinc-200 dark:border-zinc-800 pb-1.5">
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-zinc-600 dark:text-zinc-300">Combined</span>
                              <span className="font-bold text-zinc-900 dark:text-zinc-100">
                                {formatCurrency(slice.spentCents)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-zinc-600 dark:text-zinc-300">Share</span>
                              <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                                {slice.percent.toFixed(1)}%
                              </span>
                            </div>
                          </div>
                          <div className="space-y-1 tabular-nums">
                            {topMembers.map((member) => (
                              <div
                                key={member.categoryId}
                                className="flex items-center justify-between gap-3 text-[11px]"
                              >
                                <span className="truncate text-zinc-600 dark:text-zinc-300">
                                  {member.fullPathName}
                                </span>
                                <span className="shrink-0 font-medium text-zinc-800 dark:text-zinc-200">
                                  {formatCurrency(member.spentCents)} ({member.percent.toFixed(1)}%)
                                </span>
                              </div>
                            ))}
                            {remainingCount > 0 && (
                              <div className="text-[11px] text-zinc-400 dark:text-zinc-500">
                                +{remainingCount} more
                              </div>
                            )}
                          </div>
                          <div className="pt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">
                            Click slice to view transactions
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div className="rounded-xl border border-zinc-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur-xs dark:border-zinc-700 dark:bg-zinc-900/95 text-xs space-y-1.5">
                        <div className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: slice.color }}
                          />
                          <span>{slice.fullPathName}</span>
                        </div>
                        <div className="space-y-1 tabular-nums">
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-zinc-600 dark:text-zinc-300">Spent</span>
                            <span className="font-bold text-zinc-900 dark:text-zinc-100">
                              {formatCurrency(slice.spentCents)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-zinc-600 dark:text-zinc-300">Share</span>
                            <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                              {slice.percent.toFixed(1)}%
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-zinc-600 dark:text-zinc-300">Transactions</span>
                            <span className="font-medium text-zinc-700 dark:text-zinc-300">
                              {slice.transactionCount}
                            </span>
                          </div>
                        </div>
                        <div className="pt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">
                          Click slice to view transactions
                        </div>
                      </div>
                    );
                  }}
                />
              </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* Category Exclusion Checklist Pane */}
      <div className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/40 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-zinc-900/60">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
              Categories
            </h3>
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              {derived.includedCount} of {derived.totalCount}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              disabled={allIncluded}
              onClick={onSelectAll}
              className="font-medium text-emerald-600 hover:text-emerald-700 disabled:text-zinc-400 disabled:cursor-not-allowed dark:text-emerald-400 dark:hover:text-emerald-300 dark:disabled:text-zinc-600"
            >
              Select all
            </button>
            <span className="text-zinc-300 dark:text-zinc-700">|</span>
            <button
              type="button"
              disabled={allExcluded}
              onClick={onExcludeAll}
              className="font-medium text-zinc-600 hover:text-zinc-900 disabled:text-zinc-400 disabled:cursor-not-allowed dark:text-zinc-400 dark:hover:text-zinc-200 dark:disabled:text-zinc-600"
            >
              Clear all
            </button>
          </div>
        </div>

        {hasExclusions && (
          <div className="flex items-center justify-between gap-3 px-3.5 py-2 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-amber-50/60 dark:bg-amber-950/20 text-[11px] tabular-nums">
            <span className="text-zinc-700 dark:text-zinc-300">
              Included:{' '}
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {formatCurrency(derived.includedTotalSpentCents)}
              </span>
            </span>
            <span className="text-zinc-500 dark:text-zinc-400">
              Excluded:{' '}
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                {formatCurrency(derived.excludedTotalSpentCents)}
              </span>
            </span>
          </div>
        )}

        <div className="max-h-[340px] sm:max-h-[360px] overflow-y-auto divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
          {derived.checklistRows.map((row) => {
            const { item, isExcluded, isCollapsedIntoOther, displayColor, percent } = row;
            const hasParentPath =
              item.fullPathName !== item.name && item.fullPathName.includes(' > ');
            const parentPath = hasParentPath
              ? item.fullPathName.slice(0, item.fullPathName.lastIndexOf(' > '))
              : null;
            const targetHoverId = isExcluded
              ? null
              : isCollapsedIntoOther
                ? SPENDING_OTHER_SLICE_ID
                : item.categoryId;
            const isHighlighted =
              targetHoverId !== null && hoveredSliceId === targetHoverId;

            return (
              <label
                key={item.categoryId}
                onMouseEnter={() => {
                  if (targetHoverId) setHoveredSliceId(targetHoverId);
                }}
                onMouseLeave={() => setHoveredSliceId(null)}
                className={cn(
                  'group flex items-center gap-2.5 px-3.5 py-2.5 cursor-pointer transition-colors hover:bg-white dark:hover:bg-zinc-900/80',
                  isExcluded && 'opacity-55',
                  isHighlighted && 'bg-white dark:bg-zinc-900/80'
                )}
              >
                <input
                  type="checkbox"
                  checked={!isExcluded}
                  onChange={() => onToggleCategory(item.categoryId)}
                  className="h-4 w-4 shrink-0 rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500/30 dark:border-zinc-600 dark:bg-zinc-800"
                />

                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{
                    backgroundColor: isExcluded ? '#a1a1aa' : displayColor,
                  }}
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={cn(
                        'truncate text-xs sm:text-sm font-medium',
                        isExcluded
                          ? 'line-through text-zinc-500 dark:text-zinc-400'
                          : 'text-zinc-900 dark:text-zinc-100'
                      )}
                    >
                      {item.name}
                    </span>
                    {isCollapsedIntoOther && (
                      <span className="shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        In Other
                      </span>
                    )}
                  </div>
                  {parentPath && (
                    <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {parentPath}
                    </div>
                  )}
                </div>

                <div className="text-right tabular-nums shrink-0">
                  <div className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {formatCurrency(item.spentCents)}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {isExcluded || percent === null ? 'Excluded' : `${percent.toFixed(1)}%`}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectCategoryRow(item);
                  }}
                  title={`View ${item.fullPathName} transactions`}
                  className="shrink-0 rounded-md p-1 text-zinc-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 transition-opacity"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
