import { APP_CONFIG } from '@/lib/constants';
import { getLocalTodayIso } from '@/lib/utils/scheduled';

export type ReportType = 'cashflow' | 'net_worth' | 'budget_adherence' | 'spending';
export type ReportFrequency = 'weekly' | 'fortnightly' | 'monthly' | 'quarterly' | 'yearly';
export type DateWindowPreset = '3m' | '6m' | '12m' | 'ytd' | 'all' | 'custom';
export type SpendingGrouping = 'top_level' | 'direct';

export const UNCATEGORIZED_CATEGORY_ID = 'uncategorized';
export const SPENDING_OTHER_SLICE_ID = '__other__';
export const SPENDING_OTHER_THRESHOLD_PERCENT = 3;
export const SPENDING_OTHER_MIN_INDIVIDUAL_SLICES = 8;

export const SPENDING_CHART_COLORS = [
  '#10b981', // emerald-500
  '#3b82f6', // blue-500
  '#f59e0b', // amber-500
  '#f43f5e', // rose-500
  '#8b5cf6', // violet-500
  '#06b6d4', // cyan-500
  '#ec4899', // pink-500
  '#f97316', // orange-500
  '#14b8a6', // teal-500
  '#6366f1', // indigo-500
  '#84cc16', // lime-500
  '#a855f7', // purple-500
] as const;

export const SPENDING_UNCATEGORIZED_COLOR = '#64748b'; // slate-500
export const SPENDING_OTHER_COLOR = '#94a3b8'; // slate-400

export interface SpendingCategoryItem {
  categoryId: string;
  name: string;
  fullPathName: string;
  spentCents: number;
  transactionCount: number;
  isUncategorized: boolean;
}

export interface SpendingReportData {
  grouping: SpendingGrouping;
  startDate: string;
  endDate: string;
  totalSpentCents: number;
  categories: SpendingCategoryItem[];
}

export interface SpendingPieSliceMember {
  categoryId: string;
  name: string;
  fullPathName: string;
  spentCents: number;
  percent: number;
  transactionCount: number;
  isUncategorized: boolean;
}

export interface SpendingPieSlice {
  id: string;
  name: string;
  fullPathName: string;
  spentCents: number;
  spentDollars: number;
  percent: number;
  transactionCount: number;
  color: string;
  isOther: boolean;
  isUncategorized: boolean;
  memberCategoryIds: string[];
  members: SpendingPieSliceMember[];
}

export interface SpendingChecklistRow {
  item: SpendingCategoryItem;
  isExcluded: boolean;
  isCollapsedIntoOther: boolean;
  color: string;
  displayColor: string;
  percent: number | null;
}

export interface SpendingPieDerivedData {
  slices: SpendingPieSlice[];
  checklistRows: SpendingChecklistRow[];
  allTotalSpentCents: number;
  includedTotalSpentCents: number;
  excludedTotalSpentCents: number;
  includedCount: number;
  totalCount: number;
  collapsedCategoryIds: Set<string>;
}

export interface ReportPeriod {
  key: string;
  startDate: string;
  endDate: string;
  effectiveStartDate: string;
  effectiveEndDate: string;
  label: string;
  rangeLabel: string;
  isClipped: boolean;
}

export const REPORT_FREQUENCY_OPTIONS: {
  value: ReportFrequency;
  label: string;
}[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'fortnightly', label: 'Fortnightly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
];

export const DATE_WINDOW_PRESETS: {
  value: Exclude<DateWindowPreset, 'custom'>;
  label: string;
}[] = [
  { value: '3m', label: '3M' },
  { value: '6m', label: '6M' },
  { value: '12m', label: '12M' },
  { value: 'ytd', label: 'YTD' },
  { value: 'all', label: 'All Time' },
];

const MAX_REPORT_PERIODS = 500;

function parseIsoDateParts(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  return { year: y, month: m, day: d };
}

function formatIsoDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addDaysIso(dateStr: string, days: number): string {
  const { year, month, day } = parseIsoDateParts(dateStr);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return formatIsoDate(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
}

function getMondayOfWeekIso(dateStr: string): string {
  const { year, month, day } = parseIsoDateParts(dateStr);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const dow = utc.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const mondayOffset = dow === 0 ? 6 : dow - 1;
  return addDaysIso(dateStr, -mondayOffset);
}

function shiftMonthStartIso(year: number, month: number, deltaMonths: number): {
  year: number;
  month: number;
  iso: string;
} {
  const utc = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  const y = utc.getUTCFullYear();
  const m = utc.getUTCMonth() + 1;
  return { year: y, month: m, iso: formatIsoDate(y, m, 1) };
}

function formatUtcDate(
  dateStr: string,
  options: Intl.DateTimeFormatOptions
): string {
  const { year, month, day } = parseIsoDateParts(dateStr);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return utc.toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
}

function formatRangeLabel(startDate: string, endDate: string): string {
  const s = parseIsoDateParts(startDate);
  const e = parseIsoDateParts(endDate);

  if (startDate === endDate) {
    return formatUtcDate(startDate, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  if (s.year === e.year) {
    const startPart = formatUtcDate(startDate, { month: 'short', day: 'numeric' });
    const endPart = formatUtcDate(endDate, { month: 'short', day: 'numeric', year: 'numeric' });
    return `${startPart} – ${endPart}`;
  }

  const startPart = formatUtcDate(startDate, { month: 'short', day: 'numeric', year: 'numeric' });
  const endPart = formatUtcDate(endDate, { month: 'short', day: 'numeric', year: 'numeric' });
  return `${startPart} – ${endPart}`;
}

/**
 * Validates that a string is a strict `YYYY-MM-DD` real calendar date.
 */
export function isValidIsoDate(value: string | undefined | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const { year, month, day } = parseIsoDateParts(value);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() + 1 === month &&
    utc.getUTCDate() === day
  );
}

/**
 * Computes `[startDate, endDate]` for a quick date window preset relative to `todayStr`.
 */
export function getPresetWindow(
  preset: Exclude<DateWindowPreset, 'custom'>,
  todayStr: string = getLocalTodayIso(),
  bounds?: { earliestDate?: string | null; latestDate?: string | null }
): { startDate: string; endDate: string } {
  const effectiveToday = isValidIsoDate(todayStr) ? todayStr : getLocalTodayIso();
  const { year, month } = parseIsoDateParts(effectiveToday);

  if (preset === '3m') {
    return {
      startDate: shiftMonthStartIso(year, month, -2).iso,
      endDate: effectiveToday,
    };
  }

  if (preset === '6m') {
    return {
      startDate: shiftMonthStartIso(year, month, -5).iso,
      endDate: effectiveToday,
    };
  }

  if (preset === '12m') {
    return {
      startDate: shiftMonthStartIso(year, month, -11).iso,
      endDate: effectiveToday,
    };
  }

  if (preset === 'ytd') {
    return {
      startDate: formatIsoDate(year, 1, 1),
      endDate: effectiveToday,
    };
  }

  // 'all'
  const fallbackStart = shiftMonthStartIso(year, month, -11).iso;
  const startDate =
    bounds?.earliestDate && isValidIsoDate(bounds.earliestDate)
      ? bounds.earliestDate
      : fallbackStart;
  const latestBound =
    bounds?.latestDate && isValidIsoDate(bounds.latestDate)
      ? bounds.latestDate
      : effectiveToday;
  const endDate = latestBound > effectiveToday ? latestBound : effectiveToday;

  return {
    startDate: startDate > endDate ? endDate : startDate,
    endDate,
  };
}

const PRESET_DETECTION_ORDER: Exclude<DateWindowPreset, 'custom'>[] = [
  'ytd',
  '3m',
  '6m',
  '12m',
  'all',
];

/**
 * Returns the preset matching `[startDate, endDate]`, or `'custom'` if none matches.
 * Checks `ytd` before `3m`/`6m`/`12m` so Jan 1 – today resolves to `'ytd'` when ranges coincide.
 */
export function detectMatchingPreset(
  startDate: string,
  endDate: string,
  todayStr: string = getLocalTodayIso(),
  bounds?: { earliestDate?: string | null; latestDate?: string | null }
): DateWindowPreset {
  for (const preset of PRESET_DETECTION_ORDER) {
    const win = getPresetWindow(preset, todayStr, bounds);
    if (win.startDate === startDate && win.endDate === endDate) {
      return preset;
    }
  }
  return 'custom';
}

/**
 * Formats a dollar value concisely for chart Y-axis ticks (e.g. `$0`, `$500`, `$1.2k`, `-$4.5k`, `$1.2M`).
 */
export function formatCompactCurrencyAxis(dollars: number): string {
  const symbol = APP_CONFIG.currency.symbol;
  if (!Number.isFinite(dollars) || Math.abs(dollars) < 0.005) {
    return `${symbol}0`;
  }
  const sign = dollars < 0 ? '-' : '';
  const abs = Math.abs(dollars);

  if (abs >= 1_000_000) {
    const val = abs / 1_000_000;
    return `${sign}${symbol}${Number.isInteger(val) ? val : val.toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 1_000) {
    const val = abs / 1_000;
    return `${sign}${symbol}${Number.isInteger(val) ? val : val.toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `${sign}${symbol}${Math.round(abs)}`;
}

/**
 * Generates ordered calendar periods covering `[startDate, endDate]` for the given frequency.
 * - `'clip'`: `effectiveStartDate`/`effectiveEndDate` are clipped to `[startDate, endDate]`.
 * - `'snap'`: `effectiveStartDate`/`effectiveEndDate` match full calendar boundaries.
 */
export function generateReportPeriods(
  startDate: string,
  endDate: string,
  frequency: ReportFrequency,
  boundaryMode: 'clip' | 'snap'
): ReportPeriod[] {
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || startDate > endDate) {
    return [];
  }

  const rawPeriods: {
    startDate: string;
    endDate: string;
    year: number;
    month: number;
    quarter: number;
  }[] = [];

  if (frequency === 'weekly' || frequency === 'fortnightly') {
    const stepDays = frequency === 'weekly' ? 7 : 14;
    let currStart = getMondayOfWeekIso(startDate);
    while (currStart <= endDate && rawPeriods.length < MAX_REPORT_PERIODS) {
      const currEnd = addDaysIso(currStart, stepDays - 1);
      const { year, month } = parseIsoDateParts(currStart);
      rawPeriods.push({
        startDate: currStart,
        endDate: currEnd,
        year,
        month,
        quarter: Math.floor((month - 1) / 3) + 1,
      });
      currStart = addDaysIso(currStart, stepDays);
    }
  } else if (frequency === 'monthly') {
    const s = parseIsoDateParts(startDate);
    let currYear = s.year;
    let currMonth = s.month;

    while (rawPeriods.length < MAX_REPORT_PERIODS) {
      const currStart = formatIsoDate(currYear, currMonth, 1);
      if (currStart > endDate) break;
      const currEnd = formatIsoDate(currYear, currMonth, getDaysInMonth(currYear, currMonth));
      rawPeriods.push({
        startDate: currStart,
        endDate: currEnd,
        year: currYear,
        month: currMonth,
        quarter: Math.floor((currMonth - 1) / 3) + 1,
      });
      const next = shiftMonthStartIso(currYear, currMonth, 1);
      currYear = next.year;
      currMonth = next.month;
    }
  } else if (frequency === 'quarterly') {
    const s = parseIsoDateParts(startDate);
    let currYear = s.year;
    let currQuarter = Math.floor((s.month - 1) / 3) + 1;

    while (rawPeriods.length < MAX_REPORT_PERIODS) {
      const startMonth = (currQuarter - 1) * 3 + 1;
      const endMonth = startMonth + 2;
      const currStart = formatIsoDate(currYear, startMonth, 1);
      if (currStart > endDate) break;
      const currEnd = formatIsoDate(currYear, endMonth, getDaysInMonth(currYear, endMonth));
      rawPeriods.push({
        startDate: currStart,
        endDate: currEnd,
        year: currYear,
        month: startMonth,
        quarter: currQuarter,
      });
      if (currQuarter === 4) {
        currYear += 1;
        currQuarter = 1;
      } else {
        currQuarter += 1;
      }
    }
  } else {
    // yearly
    const s = parseIsoDateParts(startDate);
    const e = parseIsoDateParts(endDate);
    for (let y = s.year; y <= e.year && rawPeriods.length < MAX_REPORT_PERIODS; y++) {
      rawPeriods.push({
        startDate: formatIsoDate(y, 1, 1),
        endDate: formatIsoDate(y, 12, 31),
        year: y,
        month: 1,
        quarter: 1,
      });
    }
  }

  const spansMultipleYears =
    rawPeriods.length > 0 &&
    rawPeriods[0].year !== rawPeriods[rawPeriods.length - 1].year;

  return rawPeriods.map((raw) => {
    const effectiveStartDate =
      boundaryMode === 'clip' && raw.startDate < startDate ? startDate : raw.startDate;
    const effectiveEndDate =
      boundaryMode === 'clip' && raw.endDate > endDate ? endDate : raw.endDate;
    const isClipped =
      effectiveStartDate !== raw.startDate || effectiveEndDate !== raw.endDate;

    const shortYear = String(raw.year).slice(-2);
    let label: string;
    if (frequency === 'weekly' || frequency === 'fortnightly') {
      const base = formatUtcDate(raw.startDate, { month: 'short', day: 'numeric' });
      label = spansMultipleYears ? `${base} '${shortYear}` : base;
    } else if (frequency === 'monthly') {
      const base = formatUtcDate(raw.startDate, { month: 'short' });
      label = spansMultipleYears ? `${base} '${shortYear}` : base;
    } else if (frequency === 'quarterly') {
      label = `Q${raw.quarter} ${raw.year}`;
    } else {
      label = String(raw.year);
    }

    let rangeLabel: string;
    if (frequency === 'monthly' && !isClipped) {
      rangeLabel = formatUtcDate(raw.startDate, { month: 'long', year: 'numeric' });
    } else if (frequency === 'quarterly' && !isClipped) {
      const qStart = formatUtcDate(raw.startDate, { month: 'short' });
      const qEnd = formatUtcDate(raw.endDate, { month: 'short' });
      rangeLabel = `Q${raw.quarter} ${raw.year} (${qStart}–${qEnd})`;
    } else if (frequency === 'yearly' && !isClipped) {
      rangeLabel = String(raw.year);
    } else {
      rangeLabel = formatRangeLabel(effectiveStartDate, effectiveEndDate);
    }

    return {
      key: `${raw.startDate}_${raw.endDate}`,
      startDate: raw.startDate,
      endDate: raw.endDate,
      effectiveStartDate,
      effectiveEndDate,
      label,
      rangeLabel,
      isClipped,
    };
  });
}

/**
 * Derives pie chart slices (with automatic tiny-slice collapsing into "Other")
 * and checklist rows with stable colors and recalculated percentages that sum to 100%.
 */
export function buildSpendingPieData(
  categories: SpendingCategoryItem[],
  excludedCategoryIds: ReadonlySet<string>
): SpendingPieDerivedData {
  const colorMap = new Map<string, string>();
  let paletteIdx = 0;
  let allTotalSpentCents = 0;
  let includedTotalSpentCents = 0;
  let excludedTotalSpentCents = 0;

  const included: SpendingCategoryItem[] = [];

  for (const cat of categories) {
    if (cat.isUncategorized) {
      colorMap.set(cat.categoryId, SPENDING_UNCATEGORIZED_COLOR);
    } else {
      colorMap.set(
        cat.categoryId,
        SPENDING_CHART_COLORS[paletteIdx % SPENDING_CHART_COLORS.length]
      );
      paletteIdx += 1;
    }

    allTotalSpentCents += cat.spentCents;
    if (excludedCategoryIds.has(cat.categoryId)) {
      excludedTotalSpentCents += cat.spentCents;
    } else {
      includedTotalSpentCents += cat.spentCents;
      included.push(cat);
    }
  }

  const percentMap = new Map<string, number>();
  const major: SpendingCategoryItem[] = [];
  const tiny: SpendingCategoryItem[] = [];

  for (const cat of included) {
    const pct =
      includedTotalSpentCents > 0 ? (cat.spentCents / includedTotalSpentCents) * 100 : 0;
    percentMap.set(cat.categoryId, pct);
    if (pct >= SPENDING_OTHER_THRESHOLD_PERCENT) {
      major.push(cat);
    } else {
      tiny.push(cat);
    }
  }

  if (major.length === 0 && tiny.length > 0) {
    const promotedCount = Math.min(SPENDING_OTHER_MIN_INDIVIDUAL_SLICES, tiny.length);
    major.push(...tiny.splice(0, promotedCount));
  }

  const collapsedCategoryIds = new Set<string>();
  const slices: SpendingPieSlice[] = [];

  const toSlice = (cat: SpendingCategoryItem): SpendingPieSlice => {
    const percent = percentMap.get(cat.categoryId) ?? 0;
    return {
      id: cat.categoryId,
      name: cat.name,
      fullPathName: cat.fullPathName,
      spentCents: cat.spentCents,
      spentDollars: cat.spentCents / 100,
      percent,
      transactionCount: cat.transactionCount,
      color: colorMap.get(cat.categoryId) ?? SPENDING_UNCATEGORIZED_COLOR,
      isOther: false,
      isUncategorized: cat.isUncategorized,
      memberCategoryIds: [cat.categoryId],
      members: [
        {
          categoryId: cat.categoryId,
          name: cat.name,
          fullPathName: cat.fullPathName,
          spentCents: cat.spentCents,
          percent,
          transactionCount: cat.transactionCount,
          isUncategorized: cat.isUncategorized,
        },
      ],
    };
  };

  if (tiny.length >= 2) {
    for (const cat of major) {
      slices.push(toSlice(cat));
    }

    let otherSpentCents = 0;
    let otherTxCount = 0;
    const otherMemberIds: string[] = [];
    const otherMembers: SpendingPieSliceMember[] = [];

    for (const cat of tiny) {
      collapsedCategoryIds.add(cat.categoryId);
      otherSpentCents += cat.spentCents;
      otherTxCount += cat.transactionCount;
      otherMemberIds.push(cat.categoryId);
      otherMembers.push({
        categoryId: cat.categoryId,
        name: cat.name,
        fullPathName: cat.fullPathName,
        spentCents: cat.spentCents,
        percent: percentMap.get(cat.categoryId) ?? 0,
        transactionCount: cat.transactionCount,
        isUncategorized: cat.isUncategorized,
      });
    }

    slices.push({
      id: SPENDING_OTHER_SLICE_ID,
      name: 'Other',
      fullPathName: 'Other',
      spentCents: otherSpentCents,
      spentDollars: otherSpentCents / 100,
      percent:
        includedTotalSpentCents > 0
          ? (otherSpentCents / includedTotalSpentCents) * 100
          : 0,
      transactionCount: otherTxCount,
      color: SPENDING_OTHER_COLOR,
      isOther: true,
      isUncategorized: false,
      memberCategoryIds: otherMemberIds,
      members: otherMembers,
    });
  } else {
    for (const cat of major) {
      slices.push(toSlice(cat));
    }
    for (const cat of tiny) {
      slices.push(toSlice(cat));
    }
  }

  const checklistRows: SpendingChecklistRow[] = categories.map((item) => {
    const isExcluded = excludedCategoryIds.has(item.categoryId);
    const isCollapsedIntoOther = !isExcluded && collapsedCategoryIds.has(item.categoryId);
    const color = colorMap.get(item.categoryId) ?? SPENDING_UNCATEGORIZED_COLOR;
    return {
      item,
      isExcluded,
      isCollapsedIntoOther,
      color,
      displayColor: isCollapsedIntoOther ? SPENDING_OTHER_COLOR : color,
      percent: isExcluded ? null : (percentMap.get(item.categoryId) ?? 0),
    };
  });

  return {
    slices,
    checklistRows,
    allTotalSpentCents,
    includedTotalSpentCents,
    excludedTotalSpentCents,
    includedCount: included.length,
    totalCount: categories.length,
    collapsedCategoryIds,
  };
}
