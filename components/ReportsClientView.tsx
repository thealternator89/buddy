'use client';

import { useState, useTransition, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  BarChart3,
  TrendingUp,
  CalendarRange,
  PieChart,
  Target,
  Loader2,
  ArrowRight,
  Calendar,
} from 'lucide-react';
import {
  ReportMeta,
  ReportBudgetOption,
  CashflowReportData,
  NetWorthReportData,
  NetWorthForecastReportData,
  BudgetAdherenceReportData,
  SpendingReportData,
  CashflowPeriodPoint,
  NetWorthPeriodPoint,
  BudgetAdherencePeriodPoint,
  getCashflowReportData,
  getNetWorthReportData,
  getNetWorthForecastReportData,
  getBudgetAdherenceReportData,
  getSpendingReportData,
} from '@/lib/actions/reports';
import {
  ReportType,
  ReportFrequency,
  DateWindowPreset,
  ForecastHorizon,
  SpendingGrouping,
  SpendingPieSlice,
  SpendingCategoryItem,
  UNCATEGORIZED_CATEGORY_ID,
  REPORT_FREQUENCY_OPTIONS,
  DATE_WINDOW_PRESETS,
  FORECAST_HORIZON_OPTIONS,
  getPresetWindow,
  detectMatchingPreset,
  getForecastTargetDate,
  formatIsoDateMedium,
} from '@/lib/utils/reports';
import { BUDGET_FREQUENCY_LABELS } from '@/lib/utils/budget';
import { AccountCombobox } from '@/components/AccountCombobox';
import { CashflowChart } from '@/components/reports/CashflowChart';
import { NetWorthChart } from '@/components/reports/NetWorthChart';
import { NetWorthForecastChart } from '@/components/reports/NetWorthForecastChart';
import { BudgetAdherenceChart } from '@/components/reports/BudgetAdherenceChart';
import { SpendingChart } from '@/components/reports/SpendingChart';
import { cn } from '@/lib/utils';

interface ReportsClientViewProps {
  meta: ReportMeta;
  todayStr: string;
  initialReport: ReportType;
  initialStartDate: string;
  initialEndDate: string;
  initialFrequency: ReportFrequency;
  initialHorizon: ForecastHorizon;
  initialAccountId: string;
  initialBudgetId: string;
  initialGrouping: SpendingGrouping;
  initialExcludedCategoryIds: string[];
  initialCashflowData: CashflowReportData | null;
  initialNetWorthData: NetWorthReportData | null;
  initialNetWorthForecastData: NetWorthForecastReportData | null;
  initialBudgetAdherenceData: BudgetAdherenceReportData | null;
  initialSpendingData: SpendingReportData | null;
}

const REPORT_TABS: {
  id: ReportType;
  label: string;
  title?: string;
  icon: typeof BarChart3;
}[] = [
  { id: 'cashflow', label: 'Incoming / Outgoing', icon: BarChart3 },
  { id: 'net_worth', label: 'Net Worth', icon: TrendingUp },
  {
    id: 'net_worth_forecast',
    label: 'Forecast',
    title: 'Net Worth Forecast',
    icon: CalendarRange,
  },
  { id: 'budget_adherence', label: 'Budget Adherence', icon: Target },
  { id: 'spending', label: 'Spending', icon: PieChart },
];

export function ReportsClientView({
  meta,
  todayStr,
  initialReport,
  initialStartDate,
  initialEndDate,
  initialFrequency,
  initialHorizon,
  initialAccountId,
  initialBudgetId,
  initialGrouping,
  initialExcludedCategoryIds,
  initialCashflowData,
  initialNetWorthData,
  initialNetWorthForecastData,
  initialBudgetAdherenceData,
  initialSpendingData,
}: ReportsClientViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const requestSeqRef = useRef(0);

  const [activeReport, setActiveReport] = useState<ReportType>(initialReport);
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [frequency, setFrequency] = useState<ReportFrequency>(initialFrequency);
  const [horizon, setHorizon] = useState<ForecastHorizon>(initialHorizon);
  const [accountId, setAccountId] = useState(initialAccountId);
  const [budgetId, setBudgetId] = useState(initialBudgetId);
  const [spendingGrouping, setSpendingGrouping] =
    useState<SpendingGrouping>(initialGrouping);
  const [excludedCategoryIds, setExcludedCategoryIds] = useState<string[]>(
    initialExcludedCategoryIds
  );

  const [cashflowData, setCashflowData] = useState<CashflowReportData | null>(
    initialCashflowData
  );
  const [netWorthData, setNetWorthData] = useState<NetWorthReportData | null>(
    initialNetWorthData
  );
  const [netWorthForecastData, setNetWorthForecastData] =
    useState<NetWorthForecastReportData | null>(initialNetWorthForecastData);
  const [budgetAdherenceData, setBudgetAdherenceData] =
    useState<BudgetAdherenceReportData | null>(initialBudgetAdherenceData);
  const [spendingData, setSpendingData] = useState<SpendingReportData | null>(
    initialSpendingData
  );

  const [activePreset, setActivePreset] = useState<DateWindowPreset>(() =>
    detectMatchingPreset(initialStartDate, initialEndDate, todayStr, {
      earliestDate: meta.earliestTransactionDate,
      latestDate: meta.latestTransactionDate,
    })
  );

  const selectedBudget = useMemo(
    () => meta.budgets.find((b) => b.budgetId === budgetId) ?? meta.budgets[0] ?? null,
    [meta.budgets, budgetId]
  );

  const groupedBudgets = useMemo(() => {
    const ungrouped = meta.budgets.filter((b) => !b.groupId);
    const groupsMap = new Map<string, { groupName: string; items: ReportBudgetOption[] }>();
    for (const b of meta.budgets) {
      if (!b.groupId) continue;
      const existing = groupsMap.get(b.groupId);
      if (existing) {
        existing.items.push(b);
      } else {
        groupsMap.set(b.groupId, {
          groupName: b.groupName || 'Group',
          items: [b],
        });
      }
    }
    return { ungrouped, groups: Array.from(groupsMap.values()) };
  }, [meta.budgets]);

  const buildReportUrl = (next?: {
    report?: ReportType;
    start?: string;
    end?: string;
    frequency?: ReportFrequency;
    horizon?: ForecastHorizon;
    account?: string;
    budget?: string;
    grouping?: SpendingGrouping;
    exclude?: string[];
  }) => {
    const targetReport = next?.report ?? activeReport;
    const targetStart = next?.start ?? startDate;
    const targetEnd = next?.end ?? endDate;
    const targetFrequency = next?.frequency ?? frequency;
    const targetHorizon = next?.horizon ?? horizon;
    const targetAccount = next?.account ?? accountId;
    const targetBudget = next?.budget ?? budgetId;
    const targetGrouping = next?.grouping ?? spendingGrouping;
    const targetExclude = next?.exclude ?? excludedCategoryIds;

    const params = new URLSearchParams();
    params.set('report', targetReport);
    if (targetReport === 'net_worth_forecast') {
      params.set('horizon', targetHorizon);
      params.set('frequency', targetFrequency);
      if (targetAccount) params.set('account', targetAccount);
      return `/reports?${params.toString()}`;
    }

    params.set('start', targetStart);
    params.set('end', targetEnd);
    if (targetReport === 'cashflow' || targetReport === 'net_worth') {
      params.set('frequency', targetFrequency);
      if (targetAccount) params.set('account', targetAccount);
    } else if (targetReport === 'spending') {
      if (targetAccount) params.set('account', targetAccount);
      if (targetGrouping === 'direct') params.set('grouping', 'direct');
      if (targetExclude.length > 0) params.set('exclude', targetExclude.join(','));
    } else if (targetBudget) {
      params.set('budget', targetBudget);
    }

    return `/reports?${params.toString()}`;
  };

  const syncUrlAndFetch = (next: {
    report?: ReportType;
    start?: string;
    end?: string;
    frequency?: ReportFrequency;
    horizon?: ForecastHorizon;
    account?: string;
    budget?: string;
    grouping?: SpendingGrouping;
    exclude?: string[];
  }) => {
    const targetReport = next.report ?? activeReport;
    const targetStart = next.start ?? startDate;
    const targetEnd = next.end ?? endDate;
    const targetFrequency = next.frequency ?? frequency;
    const targetHorizon = next.horizon ?? horizon;
    const targetAccount = next.account ?? accountId;
    const targetBudget = next.budget ?? budgetId;
    const targetGrouping = next.grouping ?? spendingGrouping;

    router.replace(buildReportUrl(next), { scroll: false });

    const seq = ++requestSeqRef.current;
    startTransition(async () => {
      if (targetReport === 'cashflow') {
        const res = await getCashflowReportData({
          startDate: targetStart,
          endDate: targetEnd,
          frequency: targetFrequency,
          accountId: targetAccount || null,
        });
        if (seq === requestSeqRef.current) {
          setCashflowData(res);
        }
      } else if (targetReport === 'net_worth') {
        const res = await getNetWorthReportData({
          startDate: targetStart,
          endDate: targetEnd,
          frequency: targetFrequency,
          accountId: targetAccount || null,
        });
        if (seq === requestSeqRef.current) {
          setNetWorthData(res);
        }
      } else if (targetReport === 'net_worth_forecast') {
        const res = await getNetWorthForecastReportData({
          horizon: targetHorizon,
          frequency: targetFrequency,
          accountId: targetAccount || null,
        });
        if (seq === requestSeqRef.current) {
          setNetWorthForecastData(res);
        }
      } else if (targetReport === 'spending') {
        const res = await getSpendingReportData({
          startDate: targetStart,
          endDate: targetEnd,
          accountId: targetAccount || null,
          grouping: targetGrouping,
        });
        if (seq === requestSeqRef.current) {
          setSpendingData(res);
        }
      } else {
        if (!targetBudget) {
          if (seq === requestSeqRef.current) {
            setBudgetAdherenceData(null);
          }
          return;
        }
        const res = await getBudgetAdherenceReportData({
          startDate: targetStart,
          endDate: targetEnd,
          budgetId: targetBudget,
        });
        if (seq === requestSeqRef.current) {
          setBudgetAdherenceData(res);
        }
      }
    });
  };

  const handleReportChange = (report: ReportType) => {
    setActiveReport(report);
    const effectiveBudget = budgetId || meta.budgets[0]?.budgetId || '';
    if (report === 'budget_adherence' && !budgetId && effectiveBudget) {
      setBudgetId(effectiveBudget);
    }
    syncUrlAndFetch({ report, budget: effectiveBudget });
  };

  const handlePresetClick = (preset: Exclude<DateWindowPreset, 'custom'>) => {
    const win = getPresetWindow(preset, todayStr, {
      earliestDate: meta.earliestTransactionDate,
      latestDate: meta.latestTransactionDate,
    });
    setActivePreset(preset);
    setStartDate(win.startDate);
    setEndDate(win.endDate);
    syncUrlAndFetch({ start: win.startDate, end: win.endDate });
  };

  const handleStartDateChange = (val: string) => {
    if (!val) return;
    const nextEnd = val > endDate ? val : endDate;
    setStartDate(val);
    if (nextEnd !== endDate) setEndDate(nextEnd);
    setActivePreset(
      detectMatchingPreset(val, nextEnd, todayStr, {
        earliestDate: meta.earliestTransactionDate,
        latestDate: meta.latestTransactionDate,
      })
    );
    syncUrlAndFetch({ start: val, end: nextEnd });
  };

  const handleEndDateChange = (val: string) => {
    if (!val) return;
    const nextStart = val < startDate ? val : startDate;
    setEndDate(val);
    if (nextStart !== startDate) setStartDate(nextStart);
    setActivePreset(
      detectMatchingPreset(nextStart, val, todayStr, {
        earliestDate: meta.earliestTransactionDate,
        latestDate: meta.latestTransactionDate,
      })
    );
    syncUrlAndFetch({ start: nextStart, end: val });
  };

  const handleFrequencyChange = (val: ReportFrequency) => {
    setFrequency(val);
    syncUrlAndFetch({ frequency: val });
  };

  const handleHorizonChange = (nextHorizon: ForecastHorizon) => {
    setHorizon(nextHorizon);
    syncUrlAndFetch({ horizon: nextHorizon });
  };

  const handleAccountChange = (val: string) => {
    setAccountId(val);
    syncUrlAndFetch({ account: val });
  };

  const handleBudgetChange = (val: string) => {
    setBudgetId(val);
    syncUrlAndFetch({ budget: val });
  };

  const handleSpendingGroupingChange = (nextGrouping: SpendingGrouping) => {
    if (nextGrouping === spendingGrouping) return;
    setSpendingGrouping(nextGrouping);
    setExcludedCategoryIds([]);
    syncUrlAndFetch({ grouping: nextGrouping, exclude: [] });
  };

  const updateExcludedCategoriesInUrl = (nextExclude: string[]) => {
    setExcludedCategoryIds(nextExclude);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', buildReportUrl({ exclude: nextExclude }));
    }
  };

  const handleToggleExcludedCategory = (categoryId: string) => {
    const nextExclude = excludedCategoryIds.includes(categoryId)
      ? excludedCategoryIds.filter((id) => id !== categoryId)
      : [...excludedCategoryIds, categoryId];
    updateExcludedCategoriesInUrl(nextExclude);
  };

  const handleSelectAllCategories = () => {
    updateExcludedCategoriesInUrl([]);
  };

  const handleExcludeAllCategories = () => {
    const allIds = (spendingData?.categories ?? []).map((c) => c.categoryId);
    updateExcludedCategoriesInUrl(allIds);
  };

  const handleSelectCashflowOrNetWorthPeriod = (
    period: CashflowPeriodPoint | NetWorthPeriodPoint
  ) => {
    const params = new URLSearchParams();
    params.set('startDate', period.effectiveStartDate);
    params.set('endDate', period.effectiveEndDate);
    if (accountId) {
      params.set('account', accountId);
    }
    router.push(`/transactions?${params.toString()}`);
  };

  const handleSelectBudgetPeriod = (period: BudgetAdherencePeriodPoint) => {
    const params = new URLSearchParams();
    params.set('startDate', period.effectiveStartDate);
    params.set('endDate', period.effectiveEndDate);
    params.set('budgetOnly', '1');
    if (period.directCategoryIds.length === 1) {
      params.set('category', period.directCategoryIds[0]);
    } else if (period.directCategoryIds.length > 1) {
      params.set('categories', period.directCategoryIds.join(','));
    }
    router.push(`/transactions?${params.toString()}`);
  };

  const navigateToSpendingTransactions = (categoryIds: string[]) => {
    const params = new URLSearchParams();
    params.set('startDate', startDate);
    params.set('endDate', endDate);
    if (accountId) {
      params.set('account', accountId);
    }

    const includesUncategorized = categoryIds.includes(UNCATEGORIZED_CATEGORY_ID);
    const categorizedIds = categoryIds.filter((id) => id !== UNCATEGORIZED_CATEGORY_ID);

    if (categorizedIds.length === 1) {
      params.set('category', categorizedIds[0]);
    } else if (categorizedIds.length > 1) {
      params.set('categories', categorizedIds.join(','));
    }
    if (includesUncategorized) {
      params.set('uncategorized', '1');
    }
    if (spendingGrouping === 'direct' && categorizedIds.length > 0) {
      params.set('exactCategory', '1');
    }

    router.push(`/transactions?${params.toString()}`);
  };

  const handleSelectSpendingSlice = (slice: SpendingPieSlice) => {
    navigateToSpendingTransactions(slice.memberCategoryIds);
  };

  const handleSelectSpendingCategory = (item: SpendingCategoryItem) => {
    navigateToSpendingTransactions([item.categoryId]);
  };

  const activeTab = REPORT_TABS.find((t) => t.id === activeReport);
  const activeTitle = activeTab?.title ?? activeTab?.label ?? 'Report';
  const forecastTargetDate = getForecastTargetDate(horizon, todayStr);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Reports
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Analyze cashflow, net worth trends, future projections, budget adherence, and category spending over time
          </p>
        </div>

        {/* Report Selector Tabs */}
        <div className="inline-flex rounded-xl bg-zinc-100 p-1 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 self-start sm:self-auto overflow-x-auto max-w-full">
          {REPORT_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeReport === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleReportChange(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium transition-all whitespace-nowrap',
                  isActive
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter Controls Card */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 space-y-4">
        {activeReport === 'net_worth_forecast' ? (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Horizon Offset Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {FORECAST_HORIZON_OPTIONS.map((opt) => {
                const isSelected = horizon === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleHorizonChange(opt.value)}
                    className={cn(
                      'rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors border',
                      isSelected
                        ? 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-600 dark:border-emerald-600'
                        : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100 dark:bg-zinc-800/70 dark:text-zinc-300 dark:border-zinc-700 dark:hover:bg-zinc-800'
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Read-only Forecast Date Range */}
            <div className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 self-start lg:self-auto">
              <Calendar className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
              <span>Today ({formatIsoDateMedium(todayStr)})</span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
              <span>{formatIsoDateMedium(forecastTargetDate)}</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {DATE_WINDOW_PRESETS.map((preset) => {
                const isSelected = activePreset === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => handlePresetClick(preset.value)}
                    className={cn(
                      'rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors border',
                      isSelected
                        ? 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-600 dark:border-emerald-600'
                        : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100 dark:bg-zinc-800/70 dark:text-zinc-300 dark:border-zinc-700 dark:hover:bg-zinc-800'
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Start / End Date Inputs */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="report-start-date"
                  className="text-xs font-medium text-zinc-500 dark:text-zinc-400"
                >
                  From
                </label>
                <input
                  id="report-start-date"
                  type="date"
                  value={startDate}
                  max={endDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs sm:text-sm text-zinc-900 shadow-2xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="report-end-date"
                  className="text-xs font-medium text-zinc-500 dark:text-zinc-400"
                >
                  To
                </label>
                <input
                  id="report-end-date"
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  className="rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs sm:text-sm text-zinc-900 shadow-2xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>
          </div>
        )}

        {/* Report-specific secondary controls */}
        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          {activeReport === 'cashflow' ||
          activeReport === 'net_worth' ||
          activeReport === 'net_worth_forecast' ? (
            <>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="report-frequency"
                  className="text-xs font-medium text-zinc-500 dark:text-zinc-400"
                >
                  Frequency
                </label>
                <select
                  id="report-frequency"
                  value={frequency}
                  onChange={(e) =>
                    handleFrequencyChange(e.target.value as ReportFrequency)
                  }
                  className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs sm:text-sm font-medium text-zinc-900 shadow-2xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {REPORT_FREQUENCY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 min-w-[200px] sm:w-64">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 shrink-0">
                  Account
                </span>
                <AccountCombobox
                  accounts={meta.accounts}
                  value={accountId}
                  onChange={handleAccountChange}
                  allLabel="All Accounts"
                  searchPlaceholder="Filter accounts..."
                  className="flex-1"
                />
              </div>
            </>
          ) : activeReport === 'spending' ? (
            <>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Grouping
                </span>
                <div className="inline-flex rounded-xl bg-zinc-100 p-0.5 border border-zinc-200 dark:bg-zinc-950 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => handleSpendingGroupingChange('top_level')}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-xs font-semibold transition-all',
                      spendingGrouping === 'top_level'
                        ? 'bg-white text-zinc-900 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50'
                        : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                    )}
                  >
                    Top-level
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSpendingGroupingChange('direct')}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-xs font-semibold transition-all',
                      spendingGrouping === 'direct'
                        ? 'bg-white text-zinc-900 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50'
                        : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                    )}
                  >
                    Direct
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 min-w-[200px] sm:w-64">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 shrink-0">
                  Account
                </span>
                <AccountCombobox
                  accounts={meta.accounts}
                  value={accountId}
                  onChange={handleAccountChange}
                  allLabel="All Accounts"
                  searchPlaceholder="Filter accounts..."
                  className="flex-1"
                />
              </div>
            </>
          ) : meta.budgets.length > 0 ? (
            <>
              <div className="flex items-center gap-2 min-w-[220px]">
                <label
                  htmlFor="report-budget"
                  className="text-xs font-medium text-zinc-500 dark:text-zinc-400 shrink-0"
                >
                  Budget
                </label>
                <select
                  id="report-budget"
                  value={selectedBudget?.budgetId ?? ''}
                  onChange={(e) => handleBudgetChange(e.target.value)}
                  className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs sm:text-sm font-medium text-zinc-900 shadow-2xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {groupedBudgets.ungrouped.map((b) => (
                    <option key={b.budgetId} value={b.budgetId}>
                      {b.name} ({BUDGET_FREQUENCY_LABELS[b.frequency]})
                    </option>
                  ))}
                  {groupedBudgets.groups.map((grp) => (
                    <optgroup key={grp.groupName} label={grp.groupName}>
                      {grp.items.map((b) => (
                        <option key={b.budgetId} value={b.budgetId}>
                          {b.name} ({BUDGET_FREQUENCY_LABELS[b.frequency]})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              {selectedBudget && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  <Calendar className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                  {BUDGET_FREQUENCY_LABELS[selectedBudget.frequency]} periods
                </span>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* Chart Card */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100">
              {activeTitle}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {activeReport === 'cashflow' &&
                (accountId
                  ? 'Total incoming and outgoing amounts per period for the selected account.'
                  : 'Total incoming and outgoing amounts across net-worth accounts (internal transfers excluded).')}
              {activeReport === 'net_worth' &&
                (accountId
                  ? 'Closing balance trend at the end of each period for the selected account.'
                  : 'Closing net worth trend across all included accounts.')}
              {activeReport === 'net_worth_forecast' &&
                (accountId
                  ? 'Projected balance starting from today using scheduled payments affecting the selected account.'
                  : 'Projected net worth starting from today across all included accounts using scheduled payments.')}
              {activeReport === 'budget_adherence' &&
                (selectedBudget
                  ? `Comparing period spending against ${selectedBudget.name} target.`
                  : 'Create an active budget to track adherence over time.')}
              {activeReport === 'spending' &&
                (accountId
                  ? 'Net spending breakdown by category for the selected account (transfers excluded). Uncheck categories to recalculate percentages.'
                  : 'Net spending breakdown by category across net-worth accounts (transfers excluded). Uncheck categories to recalculate percentages.')}
            </p>
          </div>
          {isPending && (
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Updating…</span>
            </div>
          )}
        </div>

        <div className={cn('transition-opacity', isPending && 'opacity-60')}>
          {activeReport === 'cashflow' && (
            <CashflowChart
              periods={cashflowData?.periods ?? []}
              onSelectPeriod={handleSelectCashflowOrNetWorthPeriod}
            />
          )}

          {activeReport === 'net_worth' && (
            <NetWorthChart
              periods={netWorthData?.periods ?? []}
              onSelectPeriod={handleSelectCashflowOrNetWorthPeriod}
            />
          )}

          {activeReport === 'net_worth_forecast' && (
            <NetWorthForecastChart
              data={netWorthForecastData}
              isSingleAccount={Boolean(accountId)}
            />
          )}

          {activeReport === 'budget_adherence' &&
            (meta.budgets.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-[340px] sm:h-[400px] rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 text-center px-4">
                <Target className="h-8 w-8 text-zinc-400 mb-3" />
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  No active budgets yet
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm">
                  Create a budget first to compare your actual spending against your target over time.
                </p>
                <Link
                  href="/budgets"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
                >
                  <span>Go to Budgets</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : (
              <BudgetAdherenceChart
                periods={budgetAdherenceData?.periods ?? []}
                frequencyChangeDate={budgetAdherenceData?.frequencyChangeDate ?? null}
                onSelectPeriod={handleSelectBudgetPeriod}
              />
            ))}

          {activeReport === 'spending' && (
            <SpendingChart
              data={spendingData}
              excludedCategoryIds={excludedCategoryIds}
              onToggleCategory={handleToggleExcludedCategory}
              onSelectAll={handleSelectAllCategories}
              onExcludeAll={handleExcludeAllCategories}
              onSelectSlice={handleSelectSpendingSlice}
              onSelectCategoryRow={handleSelectSpendingCategory}
            />
          )}
        </div>
      </div>
    </div>
  );
}
