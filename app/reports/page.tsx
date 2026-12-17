import { requireUser } from '@/lib/auth';
import { getServerTodayIso } from '@/lib/server-timezone';
import {
  getReportMeta,
  getCashflowReportData,
  getNetWorthReportData,
  getBudgetAdherenceReportData,
} from '@/lib/actions/reports';
import {
  ReportType,
  ReportFrequency,
  getPresetWindow,
  isValidIsoDate,
} from '@/lib/utils/reports';
import { ReportsClientView } from '@/components/ReportsClientView';

export const metadata = {
  title: 'Reports | Buddy',
  description: 'Analyze incoming/outgoing cashflow, net worth trends, and budget adherence',
};

interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

const VALID_REPORTS: ReportType[] = ['cashflow', 'net_worth', 'budget_adherence'];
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

  const [initialCashflowData, initialNetWorthData, initialBudgetAdherenceData] =
    await Promise.all([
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
      initialReport === 'budget_adherence' && initialBudgetId
        ? getBudgetAdherenceReportData({
            startDate: initialStartDate,
            endDate: initialEndDate,
            budgetId: initialBudgetId,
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
      initialAccountId={initialAccountId}
      initialBudgetId={initialBudgetId}
      initialCashflowData={initialCashflowData}
      initialNetWorthData={initialNetWorthData}
      initialBudgetAdherenceData={initialBudgetAdherenceData}
    />
  );
}
