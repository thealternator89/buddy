export type ScheduledFrequency =
  | 'once'
  | 'weekly'
  | 'fortnightly'
  | 'monthly'
  | 'quarterly'
  | 'yearly';

export type ScheduleType = 'recurring' | 'deadline' | 'approximate';
export type ScheduledDirection = 'expense' | 'income' | 'transfer';

export const DEFAULT_REMINDER_DAYS_BEFORE = 5;

export const SCHEDULE_TYPE_OPTIONS: {
  value: ScheduleType;
  label: string;
  description: string;
}[] = [
  {
    value: 'recurring',
    label: 'Recurring',
    description: 'Fixed amount due on a specific date',
  },
  {
    value: 'deadline',
    label: 'Deadline',
    description: 'Fixed amount paid anytime before the due date',
  },
  {
    value: 'approximate',
    label: 'Approximate',
    description: 'Variable bill paid before the due date',
  },
];

export const SCHEDULE_TYPE_LABELS: Record<ScheduleType, string> = {
  recurring: 'Recurring',
  deadline: 'Deadline',
  approximate: 'Approximate',
};

export const FREQUENCY_OPTIONS: { value: ScheduledFrequency; label: string; shortLabel: string }[] = [
  { value: 'weekly', label: 'Weekly', shortLabel: 'Weekly' },
  { value: 'fortnightly', label: 'Fortnightly (Every 2 weeks)', shortLabel: 'Fortnightly' },
  { value: 'monthly', label: 'Monthly', shortLabel: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly (Every 3 months)', shortLabel: 'Quarterly' },
  { value: 'yearly', label: 'Yearly', shortLabel: 'Yearly' },
  { value: 'once', label: 'One-off (Once)', shortLabel: 'Once' },
];

export const RECURRING_ONLY_FREQUENCY_OPTIONS = FREQUENCY_OPTIONS.filter(
  (opt) => opt.value !== 'once'
);

export const FREQUENCY_LABELS: Record<ScheduledFrequency, string> = {
  once: 'Once',
  weekly: 'Weekly',
  fortnightly: 'Fortnightly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
};

/**
 * Resolves the effective direction for a scheduled transaction row, staying
 * backward-compatible with pre-existing rows whose `direction` defaulted to 'expense'.
 */
export function resolveScheduledDirection(row: {
  transferAccountId: string | null;
  amountCents: number | null;
  direction?: string | null;
}): ScheduledDirection {
  if (row.transferAccountId) {
    return 'transfer';
  }
  if (row.amountCents !== null && row.amountCents !== 0) {
    return row.amountCents > 0 ? 'income' : 'expense';
  }
  if (row.direction === 'income' || row.direction === 'transfer' || row.direction === 'expense') {
    return row.direction;
  }
  return 'expense';
}

function parseIsoDate(dateStr: string): { year: number; month: number; day: number } {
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

function addMonthsClamped(
  year: number,
  month: number,
  day: number,
  monthsToAdd: number,
  anchorDay?: number
): string {
  const totalMonths = year * 12 + (month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;
  const desiredDay = anchorDay ?? day;
  const maxDay = getDaysInMonth(targetYear, targetMonth);
  const finalDay = Math.min(desiredDay, maxDay);
  return formatIsoDate(targetYear, targetMonth, finalDay);
}

/**
 * Calculates the next due date from `currentDueDate` according to `frequency`.
 * Returns `null` if frequency is `'once'` (no subsequent occurrence).
 */
export function calculateNextDueDate(
  currentDueDate: string,
  frequency: ScheduledFrequency,
  anchorStartDate?: string
): string | null {
  if (frequency === 'once') {
    return null;
  }

  const { year, month, day } = parseIsoDate(currentDueDate);
  const anchorDay = anchorStartDate ? parseIsoDate(anchorStartDate).day : day;

  if (frequency === 'weekly' || frequency === 'fortnightly') {
    const daysToAdd = frequency === 'weekly' ? 7 : 14;
    const utc = new Date(Date.UTC(year, month - 1, day + daysToAdd));
    return formatIsoDate(
      utc.getUTCFullYear(),
      utc.getUTCMonth() + 1,
      utc.getUTCDate()
    );
  }

  if (frequency === 'monthly') {
    return addMonthsClamped(year, month, day, 1, anchorDay);
  }

  if (frequency === 'quarterly') {
    return addMonthsClamped(year, month, day, 3, anchorDay);
  }

  if (frequency === 'yearly') {
    return addMonthsClamped(year, month, day, 12, anchorDay);
  }

  return null;
}

/**
 * Calculates the previous due date from `currentDueDate` according to `frequency`.
 * Returns `null` if frequency is `'once'`.
 */
export function calculatePreviousDueDate(
  currentDueDate: string,
  frequency: ScheduledFrequency,
  anchorStartDate?: string
): string | null {
  if (frequency === 'once') {
    return null;
  }

  const { year, month, day } = parseIsoDate(currentDueDate);
  const anchorDay = anchorStartDate ? parseIsoDate(anchorStartDate).day : day;

  if (frequency === 'weekly' || frequency === 'fortnightly') {
    const daysToSub = frequency === 'weekly' ? 7 : 14;
    const utc = new Date(Date.UTC(year, month - 1, day - daysToSub));
    return formatIsoDate(
      utc.getUTCFullYear(),
      utc.getUTCMonth() + 1,
      utc.getUTCDate()
    );
  }

  if (frequency === 'monthly') {
    return addMonthsClamped(year, month, day, -1, anchorDay);
  }

  if (frequency === 'quarterly') {
    return addMonthsClamped(year, month, day, -3, anchorDay);
  }

  if (frequency === 'yearly') {
    return addMonthsClamped(year, month, day, -12, anchorDay);
  }

  return null;
}

export function parseSkippedCycles(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item) && !seen.has(item)) {
        seen.add(item);
        result.push(item);
      }
    }
    return result;
  } catch {
    return [];
  }
}

export interface ScheduleMatchTarget {
  id: string;
  scheduleType: ScheduleType;
  direction: ScheduledDirection;
  frequency: ScheduledFrequency;
  startDate: string;
  nextDueDate: string;
  payeeId: string | null;
  transferAccountId: string | null;
  amountCents: number | null;
  skippedCycles?: string[] | string | null;
}

export interface CandidateTransaction {
  id: string;
  accountId: string;
  payeeId: string | null;
  amountCents: number;
  date: string; // YYYY-MM-DD
  transferId: string | null;
  scheduledTransactionId: string | null;
  scheduledCycleDate: string | null;
}

/**
 * Dynamically resolves the effective next unpaid due date for a deadline or
 * approximate schedule against chronologically sorted candidate transactions.
 *
 * Returns `schedule.nextDueDate` unchanged for `'recurring'` or `'once'` schedules.
 */
export function resolveEffectiveDueDate(
  schedule: ScheduleMatchTarget,
  candidates: CandidateTransaction[],
  todayStr: string = getLocalTodayIso()
): string {
  if (schedule.scheduleType === 'recurring' || schedule.frequency === 'once') {
    return schedule.nextDueDate;
  }

  const skippedArray = Array.isArray(schedule.skippedCycles)
    ? schedule.skippedCycles
    : parseSkippedCycles(schedule.skippedCycles);
  const skippedSet = new Set(skippedArray);

  const isCanonicalCandidate = (tx: CandidateTransaction): boolean => {
    if (schedule.direction === 'transfer') {
      return tx.transferId !== null && tx.amountCents > 0;
    }
    return tx.transferId === null;
  };

  const matchesCriteria = (tx: CandidateTransaction, cycleDue: string): boolean => {
    if (!isCanonicalCandidate(tx)) return false;

    // Exclude transactions explicitly linked to a different schedule
    if (tx.scheduledTransactionId !== null && tx.scheduledTransactionId !== schedule.id) {
      return false;
    }

    // Exclude transactions explicitly linked to this schedule for a different cycle date
    if (
      tx.scheduledTransactionId === schedule.id &&
      tx.scheduledCycleDate !== null &&
      tx.scheduledCycleDate !== cycleDue
    ) {
      return false;
    }

    if (schedule.direction === 'transfer') {
      if (schedule.transferAccountId === null || tx.accountId !== schedule.transferAccountId) {
        return false;
      }
      if (schedule.scheduleType === 'deadline') {
        return schedule.amountCents !== null && tx.amountCents === Math.abs(schedule.amountCents);
      }
      return tx.amountCents > 0;
    }

    if (schedule.payeeId === null || tx.payeeId !== schedule.payeeId) {
      return false;
    }

    if (schedule.direction === 'expense' && tx.amountCents >= 0) {
      return false;
    }
    if (schedule.direction === 'income' && tx.amountCents <= 0) {
      return false;
    }

    if (schedule.scheduleType === 'deadline') {
      return schedule.amountCents !== null && tx.amountCents === schedule.amountCents;
    }

    return true;
  };

  const consumedTxIds = new Set<string>();
  let cycleDue = schedule.nextDueDate;

  for (let iter = 0; iter < 360; iter++) {
    if (skippedSet.has(cycleDue)) {
      const next = calculateNextDueDate(cycleDue, schedule.frequency, schedule.startDate);
      if (!next) break;
      cycleDue = next;
      continue;
    }

    // 1. Check for an explicitly linked transaction for this exact cycle
    const linkedMatch = candidates.find(
      (tx) =>
        !consumedTxIds.has(tx.id) &&
        isCanonicalCandidate(tx) &&
        tx.scheduledTransactionId === schedule.id &&
        tx.scheduledCycleDate === cycleDue
    );
    if (linkedMatch) {
      consumedTxIds.add(linkedMatch.id);
      const next = calculateNextDueDate(cycleDue, schedule.frequency, schedule.startDate);
      if (!next) break;
      cycleDue = next;
      continue;
    }

    // 2. Check window (prevDue, cycleDue] (or any date > prevDue if cycle is missed)
    const prevDue = calculatePreviousDueDate(cycleDue, schedule.frequency, schedule.startDate);
    if (!prevDue) break;

    const isMissedCycle = cycleDue < todayStr;
    const criteriaMatch = candidates.find((tx) => {
      if (consumedTxIds.has(tx.id)) return false;
      if (tx.date <= prevDue) return false;
      if (!isMissedCycle && tx.date > cycleDue) return false;
      return matchesCriteria(tx, cycleDue);
    });

    if (criteriaMatch) {
      consumedTxIds.add(criteriaMatch.id);
      const next = calculateNextDueDate(cycleDue, schedule.frequency, schedule.startDate);
      if (!next) break;
      cycleDue = next;
      continue;
    }

    break;
  }

  return cycleDue;
}

export function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export type DueStatusType = 'overdue' | 'missed' | 'due_today' | 'due_soon' | 'upcoming';

export interface DueStatusInfo {
  status: DueStatusType;
  isDue: boolean; // true if overdue, missed, due_today, or due_soon
  daysDiff: number; // negative if overdue/missed, 0 if today, positive if upcoming/due_soon
  label: string;
}

export function getScheduledDueStatus(
  nextDueDate: string,
  todayStr: string = getLocalTodayIso(),
  options?: {
    scheduleType?: ScheduleType;
    reminderDaysBefore?: number;
  }
): DueStatusInfo {
  const due = parseIsoDate(nextDueDate);
  const today = parseIsoDate(todayStr);

  const dueMs = Date.UTC(due.year, due.month - 1, due.day);
  const todayMs = Date.UTC(today.year, today.month - 1, today.day);
  const daysDiff = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));

  const scheduleType = options?.scheduleType ?? 'recurring';
  const isDeadlineOrApprox = scheduleType === 'deadline' || scheduleType === 'approximate';

  if (daysDiff < 0) {
    const overdueDays = Math.abs(daysDiff);
    if (isDeadlineOrApprox) {
      return {
        status: 'missed',
        isDue: true,
        daysDiff,
        label: overdueDays === 1 ? 'Missed by 1 day' : `Missed by ${overdueDays} days`,
      };
    }
    return {
      status: 'overdue',
      isDue: true,
      daysDiff,
      label: overdueDays === 1 ? 'Overdue by 1 day' : `Overdue by ${overdueDays} days`,
    };
  }

  if (daysDiff === 0) {
    return {
      status: 'due_today',
      isDue: true,
      daysDiff: 0,
      label: 'Due today',
    };
  }

  if (isDeadlineOrApprox) {
    const reminderDays = Math.max(0, options?.reminderDaysBefore ?? DEFAULT_REMINDER_DAYS_BEFORE);
    if (daysDiff <= reminderDays) {
      return {
        status: 'due_soon',
        isDue: true,
        daysDiff,
        label: daysDiff === 1 ? 'Due soon • Tomorrow' : `Due soon • In ${daysDiff} days`,
      };
    }
  }

  return {
    status: 'upcoming',
    isDue: false,
    daysDiff,
    label: daysDiff === 1 ? 'Due tomorrow' : `In ${daysDiff} days`,
  };
}
