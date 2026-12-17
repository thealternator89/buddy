import { APP_CONFIG } from '@/lib/constants';
import { getLocalTodayIso } from '@/lib/utils/scheduled';

export type ReportType = 'cashflow' | 'net_worth' | 'budget_adherence';
export type ReportFrequency = 'weekly' | 'fortnightly' | 'monthly' | 'quarterly' | 'yearly';
export type DateWindowPreset = '3m' | '6m' | '12m' | 'ytd' | 'all' | 'custom';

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
