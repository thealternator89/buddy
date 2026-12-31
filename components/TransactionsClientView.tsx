'use client';

import { useState, useMemo } from 'react';
import { TransactionTable } from './TransactionTable';
import { TransactionModal } from './TransactionModal';
import { CsvImportModal } from './CsvImportModal';
import { AccountIcon } from './AccountIcon';
import { TransactionWithDetails } from '@/lib/actions/transactions';
import { AccountWithBalance } from '@/lib/actions/accounts';
import { CategoryNode, CategoryFlatItem } from '@/lib/category-utils';
import { PayeeWithRules } from '@/lib/actions/payees';
import { formatCurrency } from '@/lib/utils/currency';
import { cn } from '@/lib/utils';
import { PlusCircle, Upload, Wallet } from 'lucide-react';

interface TransactionsClientViewProps {
  transactions: TransactionWithDetails[];
  pagination?: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
  };
  accounts: AccountWithBalance[];
  categories: (CategoryNode | CategoryFlatItem)[];
  payees: PayeeWithRules[];
  selectedAccountId?: string;
  selectedCategoryId?: string;
  selectedCategoryIds?: string[];
  uncategorized?: boolean;
  exactCategory?: boolean;
  selectedPayeeId?: string;
  initialSearch?: string;
  startDate?: string;
  endDate?: string;
  budgetOnly?: boolean;
}

export function TransactionsClientView({
  transactions,
  pagination,
  accounts,
  categories,
  payees,
  selectedAccountId,
  selectedCategoryId,
  selectedCategoryIds,
  uncategorized,
  exactCategory,
  selectedPayeeId,
  initialSearch,
  startDate,
  endDate,
  budgetOnly,
}: TransactionsClientViewProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const {
    selectedAccount,
    currentBalanceCents,
    excludedAccountCount,
    availableBalanceCents,
    showAvailable,
  } = useMemo(() => {
    const selected = selectedAccountId
      ? accounts.find((a) => a.id === selectedAccountId)
      : undefined;

    let netWorthCents = 0;
    let excludedCount = 0;
    for (const acc of accounts) {
      if (acc.excludeFromNetWorth) {
        excludedCount += 1;
      } else {
        netWorthCents += acc.balanceCents;
      }
    }

    const hasCreditLimit =
      selected !== undefined &&
      selected.creditLimitCents !== null &&
      selected.creditLimitCents !== undefined &&
      selected.creditLimitCents > 0;
    const isAvailableMode =
      hasCreditLimit && selected.balanceDisplayMode === 'available';
    const availCents = hasCreditLimit
      ? (selected.availableBalanceCents ?? selected.creditLimitCents! + selected.balanceCents)
      : null;
    const balanceCents = selected
      ? isAvailableMode
        ? availCents!
        : selected.balanceCents
      : netWorthCents;

    return {
      selectedAccount: selected,
      currentBalanceCents: balanceCents,
      excludedAccountCount: excludedCount,
      availableBalanceCents: availCents,
      showAvailable: isAvailableMode,
    };
  }, [accounts, selectedAccountId]);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 truncate">
            Transactions
          </h1>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            onClick={() => setIsImportModalOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 sm:gap-2 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 text-xs sm:text-sm font-semibold text-zinc-700 shadow-2xs hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-50 transition-colors"
            title="Import CSV"
          >
            <Upload className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
            <span>Import CSV</span>
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-xl bg-emerald-600 px-2.5 py-1.5 sm:px-4 sm:py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 transition-colors shrink-0"
            title="Add transaction"
          >
            <PlusCircle className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
            <span className="sm:hidden">Add</span>
            <span className="hidden sm:inline">Add Transaction</span>
          </button>
        </div>
      </div>

      {/* Current Balance Banner */}
      <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-3 sm:px-5 sm:py-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
            {selectedAccount ? (
              <AccountIcon
                icon={selectedAccount.icon}
                type={selectedAccount.type}
                className="h-4 w-4 sm:h-5 sm:w-5"
              />
            ) : (
              <Wallet className="h-4 w-4 sm:h-5 sm:w-5 text-zinc-600 dark:text-zinc-300" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Current Balance
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
              {selectedAccount ? (
                <>
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    {selectedAccount.name}
                  </span>
                  {selectedAccount.excludeFromNetWorth && (
                    <span className="text-amber-600 dark:text-amber-400 font-medium">
                      {' '}
                      • Excluded from net worth
                    </span>
                  )}
                </>
              ) : excludedAccountCount > 0 ? (
                `Excludes ${excludedAccountCount} non-net-worth ${
                  excludedAccountCount === 1 ? 'account' : 'accounts'
                }`
              ) : (
                'All accounts'
              )}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div
            className={cn(
              'text-xl sm:text-2xl font-bold tracking-tight tabular-nums',
              currentBalanceCents < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-zinc-900 dark:text-zinc-50'
            )}
          >
            {formatCurrency(currentBalanceCents)}
          </div>
          {availableBalanceCents !== null && selectedAccount?.creditLimitCents && (
            <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
              {showAvailable ? (
                <>
                  Actual:{' '}
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    {formatCurrency(selectedAccount.balanceCents)}
                  </span>
                </>
              ) : (
                <>
                  Avail:{' '}
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(availableBalanceCents)}
                  </span>
                </>
              )}{' '}
              • Limit: {formatCurrency(selectedAccount.creditLimitCents)}
            </div>
          )}
        </div>
      </div>

      <TransactionTable
        initialTransactions={transactions}
        pagination={pagination}
        accounts={accounts}
        categories={categories}
        payees={payees}
        selectedAccountId={selectedAccountId}
        selectedCategoryId={selectedCategoryId}
        selectedCategoryIds={selectedCategoryIds}
        uncategorized={uncategorized}
        exactCategory={exactCategory}
        selectedPayeeId={selectedPayeeId}
        initialSearch={initialSearch}
        startDate={startDate}
        endDate={endDate}
        budgetOnly={budgetOnly}
      />

      {isModalOpen && (
        <TransactionModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          accounts={accounts}
          categories={categories}
          payees={payees}
          defaultAccountId={selectedAccountId}
        />
      )}

      {isImportModalOpen && (
        <CsvImportModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          accounts={accounts}
          categories={categories}
          payees={payees}
        />
      )}
    </div>
  );
}
