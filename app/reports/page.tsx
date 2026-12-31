import { requireUser } from '@/lib/auth';
import { getServerTodayIso } from '@/lib/server-timezone';
import {
  getReportMeta,
  getCashflowReportData,
  getNetWorthReportData,
  getNetWorthForecastReportData,
  getBudgetAdherenceReportData,
  getSpendingReportData,
} from '@/lib/actions/reports';
import {
  ReportType,
  ReportFrequency,
  ForecastHorizon,
  SpendingGrouping,
  getPresetWindow,
  isValidIsoDate,
} from '@/lib/utils/reports';
import { ReportsClientView } from '@/components/ReportsClientView';

export const metadata = {
  title: 'Reports | Buddy',
  description:
    'Analyze incoming/outgoing cashflow, net worth trends, future net worth projections, budget adherence, and category spending',
};

interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

const VALID_REPORTS: ReportType[] = [
  'cashflow',
  'net_worth',
  'net_worth_forecast',
  'budget_adherence',
  'spending',
];
const VALID_HORIZONS: ForecastHorizon[] = ['1m', '3m', '6m', '1y', '2y'];
const VALID_FREQUENCIES: ReportFrequency[] = [
  'weekly',
  'fortnightly',
  'monthly',
  'quarterly',
  'yearly',
];

export default async function ReportsPage({ searchParams }: PageProps) {
  await requireUser();

  const [resolvedParams, todayStr, meta] = await Promise.all([
    searchParams,
    getServerTodayIso(),
    getReportMeta(),
  ]);

  const rawReport =
    typeof resolvedParams.report === 'string' ? resolvedParams.report : undefined;
  const initialReport: ReportType =
    rawReport && VALID_REPORTS.includes(rawReport as ReportType)
      ? (rawReport as ReportType)
      : 'cashflow';

  const defaultWindow = getPresetWindow('12m', todayStr, {
    earliestDate: meta.earliestTransactionDate,
    latestDate: meta.latestTransactionDate,
  });

  const rawStart =
    typeof resolvedParams.start === 'string' ? resolvedParams.start : undefined;
  const rawEnd =
    typeof resolvedParams.end === 'string' ? resolvedParams.end : undefined;

  let initialStartDate = isValidIsoDate(rawStart) ? rawStart : defaultWindow.startDate;
  let initialEndDate = isValidIsoDate(rawEnd) ? rawEnd : defaultWindow.endDate;
  if (initialStartDate > initialEndDate) {
    initialStartDate = defaultWindow.startDate;
    initialEndDate = defaultWindow.endDate;
  }

  const rawFrequency =
    typeof resolvedParams.frequency === 'string'
      ? resolvedParams.frequency
      : undefined;
  const initialFrequency: ReportFrequency =
    rawFrequency && VALID_FREQUENCIES.includes(rawFrequency as ReportFrequency)
      ? (rawFrequency as ReportFrequency)
      : 'monthly';

  const rawHorizon =
    typeof resolvedParams.horizon === 'string'
      ? resolvedParams.horizon
      : undefined;
  const initialHorizon: ForecastHorizon =
    rawHorizon && VALID_HORIZONS.includes(rawHorizon as ForecastHorizon)
      ? (rawHorizon as ForecastHorizon)
      : '1y';

  const rawAccount =
    typeof resolvedParams.account === 'string' ? resolvedParams.account : '';
  const initialAccountId = meta.accounts.some((a) => a.id === rawAccount)
    ? rawAccount
    : '';

  const rawBudget =
    typeof resolvedParams.budget === 'string' ? resolvedParams.budget : '';
  const initialBudgetId = meta.budgets.some((b) => b.budgetId === rawBudget)
    ? rawBudget
    : (meta.budgets[0]?.budgetId ?? '');

  const rawGrouping =
    typeof resolvedParams.grouping === 'string' ? resolvedParams.grouping : undefined;
  const initialGrouping: SpendingGrouping =
    rawGrouping === 'direct' ? 'direct' : 'top_level';

  const rawExclude =
    typeof resolvedParams.exclude === 'string' ? resolvedParams.exclude : '';
  const initialExcludedCategoryIds = Array.from(
    new Set(
      rawExclude
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
    )
  );

  const [
    initialCashflowData,
    initialNetWorthData,
    initialNetWorthForecastData,
    initialBudgetAdherenceData,
    initialSpendingData,
  ] = await Promise.all([
    initialReport === 'cashflow'
      ? getCashflowReportData({
          startDate: initialStartDate,
          endDate: initialEndDate,
          frequency: initialFrequency,
          accountId: initialAccountId || null,
        })
      : Promise.resolve(null),
    initialReport === 'net_worth'
      ? getNetWorthReportData({
          startDate: initialStartDate,
          endDate: initialEndDate,
          frequency: initialFrequency,
          accountId: initialAccountId || null,
        })
      : Promise.resolve(null),
    initialReport === 'net_worth_forecast'
      ? getNetWorthForecastReportData({
          horizon: initialHorizon,
          frequency: initialFrequency,
          accountId: initialAccountId || null,
          todayOverride: todayStr,
        })
      : Promise.resolve(null),
    initialReport === 'budget_adherence' && initialBudgetId
      ? getBudgetAdherenceReportData({
          startDate: initialStartDate,
          endDate: initialEndDate,
          budgetId: initialBudgetId,
        })
      : Promise.resolve(null),
    initialReport === 'spending'
      ? getSpendingReportData({
          startDate: initialStartDate,
          endDate: initialEndDate,
          accountId: initialAccountId || null,
          grouping: initialGrouping,
        })
      : Promise.resolve(null),
  ]);

  return (
    <ReportsClientView
      meta={meta}
      todayStr={todayStr}
      initialReport={initialReport}
      initialStartDate={initialStartDate}
      initialEndDate={initialEndDate}
      initialFrequency={initialFrequency}
      initialHorizon={initialHorizon}
      initialAccountId={initialAccountId}
      initialBudgetId={initialBudgetId}
      initialGrouping={initialGrouping}
      initialExcludedCategoryIds={initialExcludedCategoryIds}
      initialCashflowData={initialCashflowData}
      initialNetWorthData={initialNetWorthData}
      initialNetWorthForecastData={initialNetWorthForecastData}
      initialBudgetAdherenceData={initialBudgetAdherenceData}
      initialSpendingData={initialSpendingData}
    />
  );
}
