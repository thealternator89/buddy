'use server';

import { db } from '@/lib/db';
import {
  accounts,
  categories,
  payees,
  payeeRules,
  scheduledTransactions,
  transactions,
} from '@/lib/db/schema';
import { requireUser } from '@/lib/auth';
import { getOrCreatePayee } from './payees';
import { createTransaction } from './transactions';
import { resolvePayeeCategory, RuleOperator } from '@/lib/payee-rules';
import {
  calculateNextDueDate,
  calculatePreviousDueDate,
  CandidateTransaction,
  DEFAULT_REMINDER_DAYS_BEFORE,
  parseSkippedCycles,
  resolveEffectiveDueDate,
  resolveScheduledDirection,
  ScheduledDirection,
  ScheduledFrequency,
  ScheduleType,
} from '@/lib/utils/scheduled';
import { getServerTodayIso } from '@/lib/server-timezone';
import { and, asc, eq, gt, inArray, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';

function safeRevalidatePath(path: string) {
  try {
    revalidatePath(path);
  } catch {
    // Ignore outside request context
  }
}

function revalidateScheduledPaths() {
  safeRevalidatePath('/');
  safeRevalidatePath('/scheduled');
  safeRevalidatePath('/transactions');
  safeRevalidatePath('/accounts');
  safeRevalidatePath('/reports');
}

export interface ScheduledTransactionWithDetails {
  id: string;
  accountId: string;
  accountName: string;
  transferAccountId: string | null;
  transferAccountName: string | null;
  payeeId: string | null;
  payeeName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  parentCategoryName: string | null;
  scheduleType: ScheduleType;
  direction: ScheduledDirection;
  amountCents: number | null;
  frequency: ScheduledFrequency;
  startDate: string;
  nextDueDate: string; // Effective next due date (dynamically resolved for deadline/approximate)
  baseNextDueDate: string; // Raw persisted nextDueDate in DB
  reminderDaysBefore: number;
  skippedCycles: string[];
  notes: string | null;
  createdAt: Date;
}

function normalizeReminderDays(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return DEFAULT_REMINDER_DAYS_BEFORE;
  }
  return Math.min(365, Math.max(0, Math.round(value)));
}

function validateAndNormalizeScheduleFields(params: {
  scheduleType: ScheduleType;
  frequency: ScheduledFrequency;
  direction: ScheduledDirection;
  amountCents: number | null;
  reminderDaysBefore?: number;
}): {
  scheduleType: ScheduleType;
  amountCents: number | null;
  reminderDaysBefore: number;
} {
  const { scheduleType, frequency, direction, amountCents } = params;

  if (scheduleType !== 'recurring' && frequency === 'once') {
    throw new Error('Deadline and Approximate schedules must use a recurring frequency.');
  }

  if (scheduleType !== 'approximate' && (amountCents === null || amountCents === 0)) {
    throw new Error('Please enter an amount greater than $0.00.');
  }

  let normalizedAmount: number | null;
  if (amountCents === null || amountCents === 0) {
    normalizedAmount = null;
  } else {
    const abs = Math.abs(amountCents);
    normalizedAmount = direction === 'income' ? abs : -abs;
  }

  return {
    scheduleType,
    amountCents: normalizedAmount,
    reminderDaysBefore: normalizeReminderDays(params.reminderDaysBefore),
  };
}

async function fetchCandidateTransactionsForSchedules(
  userId: string,
  schedules: Array<{
    id: string;
    frequency: ScheduledFrequency;
    startDate: string;
    nextDueDate: string;
  }>
): Promise<CandidateTransaction[]> {
  if (schedules.length === 0) return [];

  const nonRecurringIds = schedules.map((s) => s.id);
  let earliestPrevDue: string | null = null;

  for (const s of schedules) {
    const prevDue = calculatePreviousDueDate(s.nextDueDate, s.frequency, s.startDate);
    if (prevDue && (earliestPrevDue === null || prevDue < earliestPrevDue)) {
      earliestPrevDue = prevDue;
    }
  }

  const filterClause = earliestPrevDue
    ? or(
        gt(transactions.date, earliestPrevDue),
        inArray(transactions.scheduledTransactionId, nonRecurringIds)
      )
    : inArray(transactions.scheduledTransactionId, nonRecurringIds);

  return db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      payeeId: transactions.payeeId,
      amountCents: transactions.amountCents,
      date: transactions.date,
      transferId: transactions.transferId,
      scheduledTransactionId: transactions.scheduledTransactionId,
      scheduledCycleDate: transactions.scheduledCycleDate,
    })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), filterClause))
    .orderBy(asc(transactions.date), asc(transactions.createdAt), asc(transactions.id));
}

async function resolveSingleEffectiveDueDate(
  userId: string,
  record: {
    id: string;
    scheduleType: string;
    direction: string;
    frequency: string;
    startDate: string;
    nextDueDate: string;
    payeeId: string | null;
    transferAccountId: string | null;
    amountCents: number | null;
    skippedCycles: string;
  },
  todayStr: string
): Promise<string> {
  const scheduleType = record.scheduleType as ScheduleType;
  const frequency = record.frequency as ScheduledFrequency;
  if (scheduleType === 'recurring' || frequency === 'once') {
    return record.nextDueDate;
  }

  const candidateTxs = await fetchCandidateTransactionsForSchedules(userId, [
    {
      id: record.id,
      frequency,
      startDate: record.startDate,
      nextDueDate: record.nextDueDate,
    },
  ]);

  return resolveEffectiveDueDate(
    {
      id: record.id,
      scheduleType,
      direction: resolveScheduledDirection(record),
      frequency,
      startDate: record.startDate,
      nextDueDate: record.nextDueDate,
      payeeId: record.payeeId,
      transferAccountId: record.transferAccountId,
      amountCents: record.amountCents,
      skippedCycles: record.skippedCycles,
    },
    candidateTxs,
    todayStr
  );
}

export async function getScheduledTransactions(
  todayOverride?: string
): Promise<ScheduledTransactionWithDetails[]> {
  const user = await requireUser();
  const transferAccounts = alias(accounts, 'transfer_accounts');
  const parentCategories = alias(categories, 'parent_categories');

  const results = await db
    .select({
      id: scheduledTransactions.id,
      accountId: scheduledTransactions.accountId,
      accountName: accounts.name,
      transferAccountId: scheduledTransactions.transferAccountId,
      transferAccountName: transferAccounts.name,
      payeeId: scheduledTransactions.payeeId,
      payeeName: payees.name,
      categoryId: scheduledTransactions.categoryId,
      categoryName: categories.name,
      parentCategoryName: parentCategories.name,
      scheduleType: scheduledTransactions.scheduleType,
      direction: scheduledTransactions.direction,
      amountCents: scheduledTransactions.amountCents,
      frequency: scheduledTransactions.frequency,
      startDate: scheduledTransactions.startDate,
      nextDueDate: scheduledTransactions.nextDueDate,
      reminderDaysBefore: scheduledTransactions.reminderDaysBefore,
      skippedCycles: scheduledTransactions.skippedCycles,
      notes: scheduledTransactions.notes,
      createdAt: scheduledTransactions.createdAt,
    })
    .from(scheduledTransactions)
    .innerJoin(
      accounts,
      and(eq(scheduledTransactions.accountId, accounts.id), eq(accounts.userId, user.id))
    )
    .leftJoin(
      transferAccounts,
      and(
        eq(scheduledTransactions.transferAccountId, transferAccounts.id),
        eq(transferAccounts.userId, user.id)
      )
    )
    .leftJoin(
      payees,
      and(eq(scheduledTransactions.payeeId, payees.id), eq(payees.userId, user.id))
    )
    .leftJoin(
      categories,
      and(eq(scheduledTransactions.categoryId, categories.id), eq(categories.userId, user.id))
    )
    .leftJoin(
      parentCategories,
      and(eq(categories.parentId, parentCategories.id), eq(parentCategories.userId, user.id))
    )
    .where(eq(scheduledTransactions.userId, user.id))
    .orderBy(asc(scheduledTransactions.nextDueDate), asc(scheduledTransactions.createdAt));

  const nonRecurring = results.filter(
    (r) => r.scheduleType !== 'recurring' && r.frequency !== 'once'
  );

  let candidateTxs: CandidateTransaction[] = [];
  let todayStr = '';
  if (nonRecurring.length > 0) {
    todayStr = todayOverride || (await getServerTodayIso());
    candidateTxs = await fetchCandidateTransactionsForSchedules(
      user.id,
      nonRecurring.map((r) => ({
        id: r.id,
        frequency: r.frequency as ScheduledFrequency,
        startDate: r.startDate,
        nextDueDate: r.nextDueDate,
      }))
    );
  }

  const mapped: ScheduledTransactionWithDetails[] = results.map((r) => {
    const scheduleType = r.scheduleType as ScheduleType;
    const frequency = r.frequency as ScheduledFrequency;
    const direction = resolveScheduledDirection(r);
    const effectiveNextDueDate =
      scheduleType !== 'recurring' && frequency !== 'once'
        ? resolveEffectiveDueDate(
            {
              id: r.id,
              scheduleType,
              direction,
              frequency,
              startDate: r.startDate,
              nextDueDate: r.nextDueDate,
              payeeId: r.payeeId,
              transferAccountId: r.transferAccountId,
              amountCents: r.amountCents,
              skippedCycles: r.skippedCycles,
            },
            candidateTxs,
            todayStr
          )
        : r.nextDueDate;

    return {
      id: r.id,
      accountId: r.accountId,
      accountName: r.accountName,
      transferAccountId: r.transferAccountId,
      transferAccountName: r.transferAccountName,
      payeeId: r.payeeId,
      payeeName: r.payeeName,
      categoryId: r.categoryId,
      categoryName: r.categoryName,
      parentCategoryName: r.parentCategoryName,
      scheduleType,
      direction,
      amountCents: r.amountCents,
      frequency,
      startDate: r.startDate,
      nextDueDate: effectiveNextDueDate,
      baseNextDueDate: r.nextDueDate,
      reminderDaysBefore: r.reminderDaysBefore,
      skippedCycles: parseSkippedCycles(r.skippedCycles),
      notes: r.notes,
      createdAt: r.createdAt,
    };
  });

  mapped.sort((a, b) => {
    if (a.nextDueDate !== b.nextDueDate) {
      return a.nextDueDate.localeCompare(b.nextDueDate);
    }
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  return mapped;
}

export type CreateScheduledTransactionInput =
  | {
      isTransfer: false;
      scheduleType?: ScheduleType;
      direction?: 'expense' | 'income';
      accountId: string;
      payeeName: string;
      categoryId?: string | null;
      amountCents: number | null; // positive for income, negative for expense, null for unset approximate
      frequency: ScheduledFrequency;
      startDate: string; // YYYY-MM-DD
      nextDueDate?: string; // defaults to startDate
      reminderDaysBefore?: number;
      notes?: string;
    }
  | {
      isTransfer: true;
      scheduleType?: ScheduleType;
      sourceAccountId: string;
      destinationAccountId: string;
      amountCents: number | null; // positive amount transferred, null for unset approximate
      frequency: ScheduledFrequency;
      startDate: string; // YYYY-MM-DD
      nextDueDate?: string; // defaults to startDate
      reminderDaysBefore?: number;
      notes?: string;
    };

export async function createScheduledTransaction(input: CreateScheduledTransactionInput) {
  const user = await requireUser();
  const nextDueDate = input.nextDueDate || input.startDate;
  const rawScheduleType: ScheduleType = input.scheduleType ?? 'recurring';

  if (input.isTransfer) {
    if (input.sourceAccountId === input.destinationAccountId) {
      throw new Error('Source and destination accounts must be different for transfers.');
    }

    const normalized = validateAndNormalizeScheduleFields({
      scheduleType: rawScheduleType,
      frequency: input.frequency,
      direction: 'transfer',
      amountCents: input.amountCents,
      reminderDaysBefore: input.reminderDaysBefore,
    });

    const userAccounts = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, user.id),
          inArray(accounts.id, [input.sourceAccountId, input.destinationAccountId])
        )
      );

    if (userAccounts.length !== 2) {
      throw new Error('Invalid source or destination account.');
    }

    await db.insert(scheduledTransactions).values({
      id: crypto.randomUUID(),
      userId: user.id,
      accountId: input.sourceAccountId,
      transferAccountId: input.destinationAccountId,
      payeeId: null,
      categoryId: null,
      scheduleType: normalized.scheduleType,
      direction: 'transfer',
      amountCents: normalized.amountCents,
      frequency: input.frequency,
      startDate: input.startDate,
      nextDueDate,
      reminderDaysBefore: normalized.reminderDaysBefore,
      skippedCycles: '[]',
      notes: input.notes?.trim() || null,
    });
  } else {
    const direction: 'expense' | 'income' =
      input.direction ?? (input.amountCents !== null && input.amountCents > 0 ? 'income' : 'expense');

    const normalized = validateAndNormalizeScheduleFields({
      scheduleType: rawScheduleType,
      frequency: input.frequency,
      direction,
      amountCents: input.amountCents,
      reminderDaysBefore: input.reminderDaysBefore,
    });

    const validAccount = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.id, input.accountId), eq(accounts.userId, user.id)))
      .limit(1);

    if (validAccount.length === 0) {
      throw new Error('Account not found.');
    }

    let payeeId: string | null = null;
    let finalCategoryId = input.categoryId || null;

    if (input.payeeName && input.payeeName.trim()) {
      const payee = await getOrCreatePayee(input.payeeName.trim(), input.categoryId || undefined);
      if (payee) {
        payeeId = payee.id;
        if (!finalCategoryId) {
          const rules = await db
            .select({
              id: payeeRules.id,
              payeeId: payeeRules.payeeId,
              categoryId: payeeRules.categoryId,
              operator: payeeRules.operator,
              amountCents: payeeRules.amountCents,
              sortOrder: payeeRules.sortOrder,
            })
            .from(payeeRules)
            .where(and(eq(payeeRules.payeeId, payee.id), eq(payeeRules.userId, user.id)))
            .orderBy(asc(payeeRules.sortOrder), asc(payeeRules.amountCents));

          const match = resolvePayeeCategory(
            {
              id: payee.id,
              name: payee.name,
              defaultCategoryId: payee.defaultCategoryId,
              rules: rules.map((r) => ({
                ...r,
                operator: r.operator as RuleOperator,
              })),
            },
            normalized.amountCents ?? 0,
            direction === 'income' ? 'income' : 'outgoing'
          );
          if (match) {
            finalCategoryId = match.categoryId;
          }
        }
      }
    }

    await db.insert(scheduledTransactions).values({
      id: crypto.randomUUID(),
      userId: user.id,
      accountId: input.accountId,
      transferAccountId: null,
      payeeId,
      categoryId: finalCategoryId,
      scheduleType: normalized.scheduleType,
      direction,
      amountCents: normalized.amountCents,
      frequency: input.frequency,
      startDate: input.startDate,
      nextDueDate,
      reminderDaysBefore: normalized.reminderDaysBefore,
      skippedCycles: '[]',
      notes: input.notes?.trim() || null,
    });
  }

  revalidateScheduledPaths();
  return { success: true };
}

export async function updateScheduledTransaction(
  id: string,
  input: CreateScheduledTransactionInput
) {
  const user = await requireUser();

  const existing = await db
    .select()
    .from(scheduledTransactions)
    .where(and(eq(scheduledTransactions.id, id), eq(scheduledTransactions.userId, user.id)))
    .limit(1);

  if (existing.length === 0) {
    throw new Error('Scheduled transaction not found.');
  }

  const existingRecord = existing[0];
  const rawScheduleType: ScheduleType =
    input.scheduleType ?? (existingRecord.scheduleType as ScheduleType);
  const submittedNextDueDate = input.nextDueDate || input.startDate;

  const resolveDateAndSkips = async (): Promise<{
    nextDueDate: string;
    skippedCycles: string;
  }> => {
    if (rawScheduleType === 'recurring') {
      return {
        nextDueDate: submittedNextDueDate,
        skippedCycles: '[]',
      };
    }

    if (existingRecord.scheduleType === 'recurring') {
      return {
        nextDueDate: submittedNextDueDate,
        skippedCycles: '[]',
      };
    }

    // Both previous and new scheduleType are non-recurring (deadline/approximate).
    // If the user did NOT change the displayed effective due date, preserve the
    // DB's base nextDueDate and skippedCycles so earlier matched payments stay intact.
    const todayStr = await getServerTodayIso();
    const currentEffective = await resolveSingleEffectiveDueDate(
      user.id,
      existingRecord,
      todayStr
    );

    if (submittedNextDueDate === currentEffective) {
      return {
        nextDueDate: existingRecord.nextDueDate,
        skippedCycles: existingRecord.skippedCycles,
      };
    }

    const prunedSkips = parseSkippedCycles(existingRecord.skippedCycles).filter(
      (d) => d >= submittedNextDueDate
    );
    return {
      nextDueDate: submittedNextDueDate,
      skippedCycles: JSON.stringify(prunedSkips),
    };
  };

  if (input.isTransfer) {
    if (input.sourceAccountId === input.destinationAccountId) {
      throw new Error('Source and destination accounts must be different for transfers.');
    }

    const normalized = validateAndNormalizeScheduleFields({
      scheduleType: rawScheduleType,
      frequency: input.frequency,
      direction: 'transfer',
      amountCents: input.amountCents,
      reminderDaysBefore: input.reminderDaysBefore ?? existingRecord.reminderDaysBefore,
    });

    const { nextDueDate, skippedCycles } = await resolveDateAndSkips();

    await db
      .update(scheduledTransactions)
      .set({
        accountId: input.sourceAccountId,
        transferAccountId: input.destinationAccountId,
        payeeId: null,
        categoryId: null,
        scheduleType: normalized.scheduleType,
        direction: 'transfer',
        amountCents: normalized.amountCents,
        frequency: input.frequency,
        startDate: input.startDate,
        nextDueDate,
        reminderDaysBefore: normalized.reminderDaysBefore,
        skippedCycles,
        notes: input.notes?.trim() || null,
        updatedAt: new Date(),
      })
      .where(and(eq(scheduledTransactions.id, id), eq(scheduledTransactions.userId, user.id)));
  } else {
    const direction: 'expense' | 'income' =
      input.direction ??
      (input.amountCents !== null && input.amountCents > 0
        ? 'income'
        : input.amountCents !== null && input.amountCents < 0
        ? 'expense'
        : resolveScheduledDirection(existingRecord) === 'income'
        ? 'income'
        : 'expense');

    const normalized = validateAndNormalizeScheduleFields({
      scheduleType: rawScheduleType,
      frequency: input.frequency,
      direction,
      amountCents: input.amountCents,
      reminderDaysBefore: input.reminderDaysBefore ?? existingRecord.reminderDaysBefore,
    });

    let payeeId: string | null = null;
    const finalCategoryId = input.categoryId || null;

    if (input.payeeName && input.payeeName.trim()) {
      const payee = await getOrCreatePayee(input.payeeName.trim(), input.categoryId || undefined);
      payeeId = payee?.id || null;
    }

    const { nextDueDate, skippedCycles } = await resolveDateAndSkips();

    await db
      .update(scheduledTransactions)
      .set({
        accountId: input.accountId,
        transferAccountId: null,
        payeeId,
        categoryId: finalCategoryId,
        scheduleType: normalized.scheduleType,
        direction,
        amountCents: normalized.amountCents,
        frequency: input.frequency,
        startDate: input.startDate,
        nextDueDate,
        reminderDaysBefore: normalized.reminderDaysBefore,
        skippedCycles,
        notes: input.notes?.trim() || null,
        updatedAt: new Date(),
      })
      .where(and(eq(scheduledTransactions.id, id), eq(scheduledTransactions.userId, user.id)));
  }

  revalidateScheduledPaths();
  return { success: true };
}

export async function deleteScheduledTransaction(id: string) {
  const user = await requireUser();

  await db
    .delete(scheduledTransactions)
    .where(and(eq(scheduledTransactions.id, id), eq(scheduledTransactions.userId, user.id)));

  revalidateScheduledPaths();
  return { success: true };
}

/**
 * Advances a scheduled transaction by one occurrence.
 * - Recurring: advances `nextDueDate` (or deletes if `frequency === 'once'`).
 * - Deadline / Approximate: records the currently effective due date in `skippedCycles`
 *   so dynamic resolution of earlier matched transactions stays intact.
 */
export async function advanceScheduledTransaction(id: string, clientTodayDate?: string) {
  const user = await requireUser();

  const existing = await db
    .select()
    .from(scheduledTransactions)
    .where(and(eq(scheduledTransactions.id, id), eq(scheduledTransactions.userId, user.id)))
    .limit(1);

  if (existing.length === 0) {
    return { success: false };
  }

  const record = existing[0];
  const scheduleType = record.scheduleType as ScheduleType;
  const frequency = record.frequency as ScheduledFrequency;

  if (scheduleType !== 'recurring' && frequency !== 'once') {
    const todayStr = clientTodayDate || (await getServerTodayIso());
    const effectiveDueDate = await resolveSingleEffectiveDueDate(user.id, record, todayStr);
    const skips = parseSkippedCycles(record.skippedCycles);
    if (!skips.includes(effectiveDueDate)) {
      skips.push(effectiveDueDate);
    }

    await db
      .update(scheduledTransactions)
      .set({
        skippedCycles: JSON.stringify(skips),
        updatedAt: new Date(),
      })
      .where(and(eq(scheduledTransactions.id, id), eq(scheduledTransactions.userId, user.id)));

    const nextDate = calculateNextDueDate(effectiveDueDate, frequency, record.startDate);
    revalidateScheduledPaths();
    return { success: true, nextDueDate: nextDate };
  }

  const nextDate = calculateNextDueDate(record.nextDueDate, frequency, record.startDate);

  if (!nextDate) {
    // One-off scheduled transaction has completed its single occurrence
    await db
      .delete(scheduledTransactions)
      .where(and(eq(scheduledTransactions.id, id), eq(scheduledTransactions.userId, user.id)));
  } else {
    await db
      .update(scheduledTransactions)
      .set({
        nextDueDate: nextDate,
        updatedAt: new Date(),
      })
      .where(and(eq(scheduledTransactions.id, id), eq(scheduledTransactions.userId, user.id)));
  }

  revalidateScheduledPaths();
  return { success: true, nextDueDate: nextDate };
}

/**
 * One-click action to create the transaction dated on today's date (or `clientTodayDate`)
 * and advance the schedule (for recurring) or link to the effective cycle (for deadline).
 */
export async function postScheduledTransactionNow(id: string, clientTodayDate?: string) {
  const user = await requireUser();

  const items = await db
    .select({
      id: scheduledTransactions.id,
      accountId: scheduledTransactions.accountId,
      transferAccountId: scheduledTransactions.transferAccountId,
      payeeId: scheduledTransactions.payeeId,
      payeeName: payees.name,
      categoryId: scheduledTransactions.categoryId,
      scheduleType: scheduledTransactions.scheduleType,
      direction: scheduledTransactions.direction,
      amountCents: scheduledTransactions.amountCents,
      frequency: scheduledTransactions.frequency,
      startDate: scheduledTransactions.startDate,
      nextDueDate: scheduledTransactions.nextDueDate,
      skippedCycles: scheduledTransactions.skippedCycles,
      notes: scheduledTransactions.notes,
    })
    .from(scheduledTransactions)
    .leftJoin(
      payees,
      and(eq(scheduledTransactions.payeeId, payees.id), eq(payees.userId, user.id))
    )
    .where(and(eq(scheduledTransactions.id, id), eq(scheduledTransactions.userId, user.id)))
    .limit(1);

  if (items.length === 0) {
    throw new Error('Scheduled transaction not found.');
  }

  const sched = items[0];
  if (sched.scheduleType === 'approximate' || sched.amountCents === null) {
    throw new Error(
      'Approximate scheduled payments require an explicit amount and cannot be created directly.'
    );
  }

  const txDate = clientTodayDate || (await getServerTodayIso());
  const scheduledCycleDate =
    sched.scheduleType === 'deadline'
      ? await resolveSingleEffectiveDueDate(user.id, sched, txDate)
      : undefined;

  if (sched.transferAccountId) {
    await createTransaction({
      isTransfer: true,
      sourceAccountId: sched.accountId,
      destinationAccountId: sched.transferAccountId,
      amountCents: Math.abs(sched.amountCents),
      date: txDate,
      notes: sched.notes || undefined,
      isCleared: true,
      scheduledTransactionId: sched.id,
      scheduledCycleDate,
    });
  } else {
    await createTransaction({
      isTransfer: false,
      accountId: sched.accountId,
      payeeName: sched.payeeName || 'Scheduled Transaction',
      categoryId: sched.categoryId,
      amountCents: sched.amountCents,
      date: txDate,
      notes: sched.notes || undefined,
      isCleared: true,
      scheduledTransactionId: sched.id,
      scheduledCycleDate,
    });
  }

  return { success: true };
}
