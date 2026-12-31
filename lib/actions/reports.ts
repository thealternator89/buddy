'use server';

import { db } from '@/lib/db';
import {
  accounts,
  budgetGroups,
  budgets,
  budgetVersionCategories,
  budgetVersions,
  categories,
  transactions,
  BudgetFrequency,
} from '@/lib/db/schema';
import { requireUser } from '@/lib/auth';
import { getAccountsWithBalances, AccountWithBalance } from '@/lib/actions/accounts';
import { getScheduledTransactions } from '@/lib/actions/scheduled-transactions';
import { getServerTodayIso } from '@/lib/server-timezone';
import { toUtcIsoDateString } from '@/lib/utils/budget';
import {
  ForecastHorizon,
  generateReportPeriods,
  isValidIsoDate,
  NetWorthForecastPeriodPoint,
  NetWorthForecastReportData,
  projectScheduledNetWorth,
  ReportFrequency,
  ReportPeriod,
  SpendingGrouping,
  SpendingCategoryItem,
  SpendingReportData,
  UNCATEGORIZED_CATEGORY_ID,
  getForecastTargetDate,
} from '@/lib/utils/reports';
import { and, asc, eq, gt, gte, inArray, isNull, lt, lte, sql } from 'drizzle-orm';

export type {
  SpendingGrouping,
  SpendingCategoryItem,
  SpendingReportData,
  ForecastHorizon,
  NetWorthForecastPeriodPoint,
  NetWorthForecastReportData,
};

export interface ReportBudgetOption {
  budgetId: string;
  name: string;
  groupId: string | null;
  groupName: string | null;
  frequency: BudgetFrequency;
  amountCents: number;
}

export interface ReportMeta {
  accounts: AccountWithBalance[];
  budgets: ReportBudgetOption[];
  earliestTransactionDate: string | null;
  latestTransactionDate: string | null;
}

export interface CashflowPeriodPoint extends ReportPeriod {
  incomingCents: number;
  outgoingCents: number;
  netCents: number;
}

export interface CashflowReportData {
  periods: CashflowPeriodPoint[];
}

export interface NetWorthPeriodPoint extends ReportPeriod {
  balanceCents: number;
  changeCents: number;
}

export interface NetWorthReportData {
  periods: NetWorthPeriodPoint[];
}

export interface BudgetAdherencePeriodPoint extends ReportPeriod {
  targetCents: number;
  spentCents: number;
  deltaCents: number;
  percentUsed: number;
  isOverBudget: boolean;
  directCategoryIds: string[];
}

export interface BudgetAdherenceReportData {
  budgetId: string;
  budgetName: string;
  frequency: BudgetFrequency;
  frequencyChangeDate: string | null;
  periods: BudgetAdherencePeriodPoint[];
}

function buildCategorySubtreeMap(
  allCategories: { id: string; parentId: string | null }[]
): Map<string, Set<string>> {
  const childrenMap = new Map<string, string[]>();
  for (const c of allCategories) {
    if (c.parentId) {
      const list = childrenMap.get(c.parentId) || [];
      list.push(c.id);
      childrenMap.set(c.parentId, list);
    }
  }

  const subtreeMap = new Map<string, Set<string>>();
  for (const c of allCategories) {
    const set = new Set<string>([c.id]);
    const queue: string[] = [c.id];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const kids = childrenMap.get(curr) || [];
      for (const kid of kids) {
        if (!set.has(kid)) {
          set.add(kid);
          queue.push(kid);
        }
      }
    }
    subtreeMap.set(c.id, set);
  }

  return subtreeMap;
}

export async function getReportMeta(): Promise<ReportMeta> {
  const user = await requireUser();

  const [accountsList, activeBudgets, dateBounds] = await Promise.all([
    getAccountsWithBalances(),
    db
      .select({
        budgetId: budgets.id,
        name: budgets.name,
        groupId: budgets.groupId,
        groupName: budgetGroups.name,
        frequency: budgetVersions.frequency,
        amountCents: budgetVersions.amountCents,
      })
      .from(budgetVersions)
      .innerJoin(budgets, eq(budgetVersions.budgetId, budgets.id))
      .leftJoin(budgetGroups, eq(budgets.groupId, budgetGroups.id))
      .where(and(eq(budgetVersions.userId, user.id), eq(budgetVersions.isActive, true)))
      .orderBy(
        sql`case when ${budgets.groupId} is null or ${budgetGroups.id} is null then 1 else 0 end`,
        asc(budgetGroups.sortOrder),
        asc(budgetGroups.name),
        asc(budgets.sortOrder),
        asc(budgets.name)
      ),
    db
      .select({
        earliestDate: sql<string | null>`min(${transactions.date})`,
        latestDate: sql<string | null>`max(${transactions.date})`,
      })
      .from(transactions)
      .innerJoin(
        accounts,
        and(eq(transactions.accountId, accounts.id), eq(accounts.userId, user.id))
      )
      .where(and(eq(transactions.userId, user.id), eq(accounts.isArchived, false))),
  ]);

  return {
    accounts: accountsList,
    budgets: activeBudgets,
    earliestTransactionDate: dateBounds[0]?.earliestDate ?? null,
    latestTransactionDate: dateBounds[0]?.latestDate ?? null,
  };
}

export async function getCashflowReportData(params: {
  startDate: string;
  endDate: string;
  frequency: ReportFrequency;
  accountId?: string | null;
}): Promise<CashflowReportData> {
  const user = await requireUser();
  const { startDate, endDate, frequency, accountId } = params;

  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || startDate > endDate) {
    return { periods: [] };
  }

  const periods = generateReportPeriods(startDate, endDate, frequency, 'clip');
  if (periods.length === 0) {
    return { periods: [] };
  }

  const userAccounts = await db
    .select({
      id: accounts.id,
      excludeFromNetWorth: accounts.excludeFromNetWorth,
    })
    .from(accounts)
    .where(and(eq(accounts.userId, user.id), eq(accounts.isArchived, false)));

  const includedAccountIds = new Set<string>();
  if (accountId) {
    if (!userAccounts.some((a) => a.id === accountId)) {
      return { periods: [] };
    }
    includedAccountIds.add(accountId);
  } else {
    for (const acc of userAccounts) {
      if (!acc.excludeFromNetWorth) {
        includedAccountIds.add(acc.id);
      }
    }
  }

  if (includedAccountIds.size === 0) {
    return {
      periods: periods.map((p) => ({
        ...p,
        incomingCents: 0,
        outgoingCents: 0,
        netCents: 0,
      })),
    };
  }

  const txRows = await db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      amountCents: transactions.amountCents,
      date: transactions.date,
      transferId: transactions.transferId,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, user.id),
        inArray(transactions.accountId, Array.from(includedAccountIds)),
        gte(transactions.date, startDate),
        lte(transactions.date, endDate)
      )
    );

  // When viewing All Accounts, exclude internal transfers between included accounts
  const counterpartAccountMap = new Map<string, string>();
  if (!accountId) {
    const transferIds = Array.from(
      new Set(txRows.map((t) => t.transferId).filter((id): id is string => Boolean(id)))
    );
    if (transferIds.length > 0) {
      const pairedTxs = await db
        .select({
          id: transactions.id,
          accountId: transactions.accountId,
        })
        .from(transactions)
        .where(and(eq(transactions.userId, user.id), inArray(transactions.id, transferIds)));

      for (const pt of pairedTxs) {
        counterpartAccountMap.set(pt.id, pt.accountId);
      }
    }
  }

  const incomingByPeriod = new Array<number>(periods.length).fill(0);
  const outgoingByPeriod = new Array<number>(periods.length).fill(0);

  for (const tx of txRows) {
    if (!accountId && tx.transferId) {
      const counterpartAccountId = counterpartAccountMap.get(tx.transferId);
      if (counterpartAccountId && includedAccountIds.has(counterpartAccountId)) {
        continue;
      }
    }

    for (let i = 0; i < periods.length; i++) {
      const p = periods[i];
      if (tx.date >= p.effectiveStartDate && tx.date <= p.effectiveEndDate) {
        if (tx.amountCents > 0) {
          incomingByPeriod[i] += tx.amountCents;
        } else if (tx.amountCents < 0) {
          outgoingByPeriod[i] += Math.abs(tx.amountCents);
        }
        break;
      }
    }
  }

  return {
    periods: periods.map((p, idx) => ({
      ...p,
      incomingCents: incomingByPeriod[idx],
      outgoingCents: outgoingByPeriod[idx],
      netCents: incomingByPeriod[idx] - outgoingByPeriod[idx],
    })),
  };
}

export async function getNetWorthReportData(params: {
  startDate: string;
  endDate: string;
  frequency: ReportFrequency;
  accountId?: string | null;
}): Promise<NetWorthReportData> {
  const user = await requireUser();
  const { startDate, endDate, frequency, accountId } = params;

  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || startDate > endDate) {
    return { periods: [] };
  }

  const periods = generateReportPeriods(startDate, endDate, frequency, 'clip');
  if (periods.length === 0) {
    return { periods: [] };
  }

  let includedAccountIds: string[] = [];
  if (accountId) {
    const targetAcc = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, user.id)))
      .limit(1);
    if (targetAcc.length === 0) {
      return { periods: [] };
    }
    includedAccountIds = [accountId];
  } else {
    const activeNetWorthAccounts = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, user.id),
          eq(accounts.isArchived, false),
          eq(accounts.excludeFromNetWorth, false)
        )
      );
    includedAccountIds = activeNetWorthAccounts.map((a) => a.id);
  }

  if (includedAccountIds.length === 0) {
    return {
      periods: periods.map((p) => ({
        ...p,
        balanceCents: 0,
        changeCents: 0,
      })),
    };
  }

  const [openingResult, dailyRows] = await Promise.all([
    db
      .select({
        totalCents: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, user.id),
          inArray(transactions.accountId, includedAccountIds),
          lt(transactions.date, startDate)
        )
      ),
    db
      .select({
        date: transactions.date,
        totalCents: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, user.id),
          inArray(transactions.accountId, includedAccountIds),
          gte(transactions.date, startDate),
          lte(transactions.date, endDate)
        )
      )
      .groupBy(transactions.date)
      .orderBy(asc(transactions.date)),
  ]);

  let runningBalanceCents = Number(openingResult[0]?.totalCents ?? 0);
  let dailyIdx = 0;

  const resultPeriods: NetWorthPeriodPoint[] = periods.map((p) => {
    let periodDelta = 0;
    while (dailyIdx < dailyRows.length && dailyRows[dailyIdx].date <= p.effectiveEndDate) {
      periodDelta += Number(dailyRows[dailyIdx].totalCents);
      dailyIdx++;
    }
    runningBalanceCents += periodDelta;
    return {
      ...p,
      balanceCents: runningBalanceCents,
      changeCents: periodDelta,
    };
  });

  return { periods: resultPeriods };
}

export async function getNetWorthForecastReportData(params: {
  horizon: ForecastHorizon;
  frequency: ReportFrequency;
  accountId?: string | null;
  todayOverride?: string;
}): Promise<NetWorthForecastReportData> {
  const user = await requireUser();
  const { horizon, frequency, accountId, todayOverride } = params;

  const todayStr = isValidIsoDate(todayOverride)
    ? todayOverride
    : await getServerTodayIso();
  const targetDate = getForecastTargetDate(horizon, todayStr);

  let includedAccountIds: string[] = [];
  if (accountId) {
    const targetAcc = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, user.id)))
      .limit(1);
    if (targetAcc.length === 0) {
      return projectScheduledNetWorth({
        startingBalanceCents: 0,
        todayStr,
        horizon,
        frequency,
        includedAccountIds: new Set(),
        schedules: [],
      });
    }
    includedAccountIds = [accountId];
  } else {
    const activeNetWorthAccounts = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, user.id),
          eq(accounts.isArchived, false),
          eq(accounts.excludeFromNetWorth, false)
        )
      );
    includedAccountIds = activeNetWorthAccounts.map((a) => a.id);
  }

  if (includedAccountIds.length === 0) {
    return projectScheduledNetWorth({
      startingBalanceCents: 0,
      todayStr,
      horizon,
      frequency,
      includedAccountIds: new Set(),
      schedules: [],
    });
  }

  const [currentBalanceResult, postDatedRows, scheduledList] = await Promise.all([
    db
      .select({
        totalCents: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, user.id),
          inArray(transactions.accountId, includedAccountIds),
          lte(transactions.date, todayStr)
        )
      ),
    db
      .select({
        date: transactions.date,
        totalCents: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, user.id),
          inArray(transactions.accountId, includedAccountIds),
          gt(transactions.date, todayStr),
          lte(transactions.date, targetDate)
        )
      )
      .groupBy(transactions.date)
      .orderBy(asc(transactions.date)),
    getScheduledTransactions(todayStr),
  ]);

  const startingBalanceCents = Number(currentBalanceResult[0]?.totalCents ?? 0);
  const includedSet = new Set(includedAccountIds);

  return projectScheduledNetWorth({
    startingBalanceCents,
    todayStr,
    horizon,
    frequency,
    includedAccountIds: includedSet,
    schedules: scheduledList.map((s) => ({
      id: s.id,
      accountId: s.accountId,
      transferAccountId: s.transferAccountId,
      scheduleType: s.scheduleType,
      direction: s.direction,
      amountCents: s.amountCents,
      frequency: s.frequency,
      startDate: s.startDate,
      effectiveNextDueDate: s.nextDueDate,
      skippedCycles: s.skippedCycles,
    })),
    futureTransactions: postDatedRows.map((row) => ({
      date: row.date,
      amountCents: Number(row.totalCents),
    })),
  });
}

export async function getBudgetAdherenceReportData(params: {
  startDate: string;
  endDate: string;
  budgetId: string;
}): Promise<BudgetAdherenceReportData | null> {
  const user = await requireUser();
  const { startDate, endDate, budgetId } = params;

  if (!budgetId || !isValidIsoDate(startDate) || !isValidIsoDate(endDate) || startDate > endDate) {
    return null;
  }

  const budgetRows = await db
    .select({
      id: budgets.id,
      name: budgets.name,
    })
    .from(budgets)
    .where(and(eq(budgets.id, budgetId), eq(budgets.userId, user.id)))
    .limit(1);

  if (budgetRows.length === 0) {
    return null;
  }
  const budget = budgetRows[0];

  const allVersions = await db
    .select({
      id: budgetVersions.id,
      versionNumber: budgetVersions.versionNumber,
      frequency: budgetVersions.frequency,
      amountCents: budgetVersions.amountCents,
      isActive: budgetVersions.isActive,
      effectiveFrom: budgetVersions.effectiveFrom,
      effectiveTo: budgetVersions.effectiveTo,
    })
    .from(budgetVersions)
    .where(and(eq(budgetVersions.budgetId, budget.id), eq(budgetVersions.userId, user.id)))
    .orderBy(asc(budgetVersions.versionNumber));

  const activeVersion = allVersions.find((v) => v.isActive);
  if (!activeVersion) {
    return null;
  }

  const activeFrequency = activeVersion.frequency;

  // Walk backwards to find earliest contiguous version matching activeFrequency
  let compatibleStartIdx = allVersions.length - 1;
  while (
    compatibleStartIdx > 0 &&
    allVersions[compatibleStartIdx - 1].frequency === activeFrequency
  ) {
    compatibleStartIdx--;
  }

  const hasFrequencyChange = compatibleStartIdx > 0;
  const compatibleVersions = allVersions.slice(compatibleStartIdx);
  const earliestCompatible = compatibleVersions[0];
  const frequencyChangeDate = hasFrequencyChange
    ? toUtcIsoDateString(earliestCompatible.effectiveFrom)
    : null;

  let periods: ReportPeriod[];
  if (hasFrequencyChange && frequencyChangeDate) {
    const effectiveStart = startDate < frequencyChangeDate ? frequencyChangeDate : startDate;
    if (effectiveStart > endDate) {
      return {
        budgetId: budget.id,
        budgetName: budget.name,
        frequency: activeFrequency,
        frequencyChangeDate,
        periods: [],
      };
    }
    periods = generateReportPeriods(effectiveStart, endDate, activeFrequency, 'snap').filter(
      (p) => p.startDate >= frequencyChangeDate
    );
  } else {
    periods = generateReportPeriods(startDate, endDate, activeFrequency, 'snap');
  }

  if (periods.length === 0) {
    return {
      budgetId: budget.id,
      budgetName: budget.name,
      frequency: activeFrequency,
      frequencyChangeDate,
      periods: [],
    };
  }

  const compatibleVersionIds = compatibleVersions.map((v) => v.id);
  const [versionCategories, allUserCategories] = await Promise.all([
    db
      .select({
        budgetVersionId: budgetVersionCategories.budgetVersionId,
        categoryId: budgetVersionCategories.categoryId,
      })
      .from(budgetVersionCategories)
      .where(inArray(budgetVersionCategories.budgetVersionId, compatibleVersionIds)),
    db
      .select({
        id: categories.id,
        parentId: categories.parentId,
      })
      .from(categories)
      .where(eq(categories.userId, user.id)),
  ]);

  const subtreeMap = buildCategorySubtreeMap(allUserCategories);
  const directCatsByVersion = new Map<string, string[]>();
  for (const vc of versionCategories) {
    const list = directCatsByVersion.get(vc.budgetVersionId) || [];
    list.push(vc.categoryId);
    directCatsByVersion.set(vc.budgetVersionId, list);
  }

  const unionExpandedCategoryIds = new Set<string>();
  const preparedVersions = compatibleVersions.map((v) => {
    const directCategoryIds = directCatsByVersion.get(v.id) || [];
    const expandedCategoryIds = new Set<string>();
    for (const catId of directCategoryIds) {
      const subtree = subtreeMap.get(catId);
      if (subtree) {
        subtree.forEach((id) => {
          expandedCategoryIds.add(id);
          unionExpandedCategoryIds.add(id);
        });
      } else {
        expandedCategoryIds.add(catId);
        unionExpandedCategoryIds.add(catId);
      }
    }

    return {
      id: v.id,
      versionNumber: v.versionNumber,
      amountCents: v.amountCents,
      fromDate: toUtcIsoDateString(v.effectiveFrom),
      toDate: v.effectiveTo ? toUtcIsoDateString(v.effectiveTo) : null,
      directCategoryIds,
      expandedCategoryIds,
    };
  });

  const earliestPrepared = preparedVersions[0];

  const resolvedPerPeriod = periods.map((p) => {
    const overlapping = preparedVersions.filter(
      (v) => v.fromDate <= p.endDate && (v.toDate === null || v.toDate >= p.startDate)
    );
    const chosen =
      overlapping.length > 0
        ? overlapping[overlapping.length - 1] // already sorted ascending by versionNumber
        : earliestPrepared;
    return { period: p, version: chosen };
  });

  const minPeriodStart = periods[0].startDate;
  const maxPeriodEnd = periods[periods.length - 1].endDate;

  const matchingTransactions =
    unionExpandedCategoryIds.size > 0
      ? await db
          .select({
            categoryId: transactions.categoryId,
            amountCents: transactions.amountCents,
            date: transactions.date,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, user.id),
              eq(transactions.excludeFromBudgets, false),
              inArray(transactions.categoryId, Array.from(unionExpandedCategoryIds)),
              gte(transactions.date, minPeriodStart),
              lte(transactions.date, maxPeriodEnd)
            )
          )
      : [];

  const resultPeriods: BudgetAdherencePeriodPoint[] = resolvedPerPeriod.map(
    ({ period, version }) => {
      let netSignedSum = 0;
      for (const tx of matchingTransactions) {
        if (
          tx.categoryId &&
          tx.date >= period.startDate &&
          tx.date <= period.endDate &&
          version.expandedCategoryIds.has(tx.categoryId)
        ) {
          netSignedSum += tx.amountCents;
        }
      }

      const spentCents = Math.max(0, -netSignedSum);
      const targetCents = version.amountCents;
      const isOverBudget = spentCents > targetCents;
      const deltaCents = targetCents - spentCents;
      const percentUsed = targetCents > 0 ? (spentCents / targetCents) * 100 : 0;

      return {
        ...period,
        targetCents,
        spentCents,
        deltaCents,
        percentUsed,
        isOverBudget,
        directCategoryIds: version.directCategoryIds,
      };
    }
  );

  return {
    budgetId: budget.id,
    budgetName: budget.name,
    frequency: activeFrequency,
    frequencyChangeDate,
    periods: resultPeriods,
  };
}

export async function getSpendingReportData(params: {
  startDate: string;
  endDate: string;
  accountId?: string | null;
  grouping?: SpendingGrouping;
}): Promise<SpendingReportData> {
  const user = await requireUser();
  const { startDate, endDate, accountId } = params;
  const grouping: SpendingGrouping = params.grouping === 'direct' ? 'direct' : 'top_level';

  const emptyResult: SpendingReportData = {
    grouping,
    startDate,
    endDate,
    totalSpentCents: 0,
    categories: [],
  };

  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || startDate > endDate) {
    return emptyResult;
  }

  const userAccounts = await db
    .select({
      id: accounts.id,
      excludeFromNetWorth: accounts.excludeFromNetWorth,
    })
    .from(accounts)
    .where(and(eq(accounts.userId, user.id), eq(accounts.isArchived, false)));

  const includedAccountIds = new Set<string>();
  if (accountId) {
    if (!userAccounts.some((a) => a.id === accountId)) {
      return emptyResult;
    }
    includedAccountIds.add(accountId);
  } else {
    for (const acc of userAccounts) {
      if (!acc.excludeFromNetWorth) {
        includedAccountIds.add(acc.id);
      }
    }
  }

  if (includedAccountIds.size === 0) {
    return emptyResult;
  }

  const [txRows, allUserCategories] = await Promise.all([
    db
      .select({
        categoryId: transactions.categoryId,
        amountCents: transactions.amountCents,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, user.id),
          inArray(transactions.accountId, Array.from(includedAccountIds)),
          gte(transactions.date, startDate),
          lte(transactions.date, endDate),
          isNull(transactions.transferId)
        )
      ),
    db
      .select({
        id: categories.id,
        name: categories.name,
        parentId: categories.parentId,
      })
      .from(categories)
      .where(eq(categories.userId, user.id)),
  ]);

  const categoryById = new Map<string, { id: string; name: string; parentId: string | null }>();
  for (const c of allUserCategories) {
    categoryById.set(c.id, c);
  }

  const rootCategoryById = new Map<string, { id: string; name: string; parentId: string | null }>();
  const fullPathById = new Map<string, string>();

  for (const c of allUserCategories) {
    const parts: string[] = [c.name];
    let curr = c;
    const visited = new Set<string>([c.id]);

    while (curr.parentId && categoryById.has(curr.parentId) && !visited.has(curr.parentId)) {
      visited.add(curr.parentId);
      const parent = categoryById.get(curr.parentId)!;
      parts.unshift(parent.name);
      curr = parent;
    }

    rootCategoryById.set(c.id, curr);
    fullPathById.set(c.id, parts.join(' > '));
  }

  const bucketStats = new Map<string, { signedSum: number; transactionCount: number }>();
  let uncategorizedSpentCents = 0;
  let uncategorizedTxCount = 0;

  for (const tx of txRows) {
    if (tx.categoryId && categoryById.has(tx.categoryId)) {
      const bucketId =
        grouping === 'top_level' ? rootCategoryById.get(tx.categoryId)!.id : tx.categoryId;
      const existing = bucketStats.get(bucketId);
      if (existing) {
        existing.signedSum += tx.amountCents;
        existing.transactionCount += 1;
      } else {
        bucketStats.set(bucketId, { signedSum: tx.amountCents, transactionCount: 1 });
      }
    } else if (tx.amountCents < 0) {
      uncategorizedSpentCents += Math.abs(tx.amountCents);
      uncategorizedTxCount += 1;
    }
  }

  const items: SpendingCategoryItem[] = [];
  let totalSpentCents = 0;

  for (const [bucketId, stats] of bucketStats.entries()) {
    const spentCents = Math.max(0, -stats.signedSum);
    if (spentCents <= 0) continue;

    const cat = categoryById.get(bucketId)!;
    const name = cat.name;
    const fullPathName =
      grouping === 'top_level' ? cat.name : (fullPathById.get(bucketId) ?? cat.name);

    items.push({
      categoryId: bucketId,
      name,
      fullPathName,
      spentCents,
      transactionCount: stats.transactionCount,
      isUncategorized: false,
    });
    totalSpentCents += spentCents;
  }

  if (uncategorizedSpentCents > 0) {
    items.push({
      categoryId: UNCATEGORIZED_CATEGORY_ID,
      name: 'Uncategorized',
      fullPathName: 'Uncategorized',
      spentCents: uncategorizedSpentCents,
      transactionCount: uncategorizedTxCount,
      isUncategorized: true,
    });
    totalSpentCents += uncategorizedSpentCents;
  }

  items.sort(
    (a, b) =>
      b.spentCents - a.spentCents ||
      a.fullPathName.localeCompare(b.fullPathName, undefined, { sensitivity: 'base' })
  );

  return {
    grouping,
    startDate,
    endDate,
    totalSpentCents,
    categories: items,
  };
}
