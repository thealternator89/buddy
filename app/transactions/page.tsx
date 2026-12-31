import { requireUser } from '@/lib/auth';
import { getPaginatedTransactions } from '@/lib/actions/transactions';
import { getAccountsWithBalances } from '@/lib/actions/accounts';
import { getFlatCategories } from '@/lib/actions/categories';
import { getPayees } from '@/lib/actions/payees';
import { TransactionsClientView } from '@/components/TransactionsClientView';
import { isValidIsoDate } from '@/lib/utils/reports';

export const metadata = {
  title: 'Transactions | Buddy',
};

interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function TransactionsPage({ searchParams }: PageProps) {
  await requireUser();

  const resolvedParams = await searchParams;
  const accountId = typeof resolvedParams.account === 'string' ? resolvedParams.account : undefined;
  const categoryId = typeof resolvedParams.category === 'string' ? resolvedParams.category : undefined;
  const categoriesParam = typeof resolvedParams.categories === 'string' ? resolvedParams.categories : undefined;
  const selectedCategoryIds = categoriesParam
    ? categoriesParam.split(',').map((id) => id.trim()).filter(Boolean)
    : undefined;
  const payeeId = typeof resolvedParams.payee === 'string' ? resolvedParams.payee : undefined;
  const search = typeof resolvedParams.search === 'string' ? resolvedParams.search : undefined;
  const startDate =
    typeof resolvedParams.startDate === 'string' && isValidIsoDate(resolvedParams.startDate)
      ? resolvedParams.startDate
      : undefined;
  const endDate =
    typeof resolvedParams.endDate === 'string' && isValidIsoDate(resolvedParams.endDate)
      ? resolvedParams.endDate
      : undefined;
  const budgetOnly = resolvedParams.budgetOnly === '1';
  const uncategorized = resolvedParams.uncategorized === '1';
  const exactCategory = resolvedParams.exactCategory === '1';
  const pageParam = typeof resolvedParams.page === 'string' ? parseInt(resolvedParams.page, 10) : 1;
  const page = isNaN(pageParam) || pageParam < 1 ? 1 : pageParam;
  const pageSize = 100;

  const [paginatedData, accounts, categories, payees] = await Promise.all([
    getPaginatedTransactions({
      accountId,
      categoryId,
      categoryIds: selectedCategoryIds && selectedCategoryIds.length > 0 ? selectedCategoryIds : undefined,
      uncategorized,
      exactCategory,
      payeeId,
      startDate,
      endDate,
      excludeFromBudgets: budgetOnly ? false : undefined,
      search,
      page,
      pageSize,
    }),
    getAccountsWithBalances(),
    getFlatCategories(),
    getPayees(),
  ]);

  return (
    <TransactionsClientView
      transactions={paginatedData.transactions}
      pagination={paginatedData.pagination}
      accounts={accounts}
      categories={categories}
      payees={payees}
      selectedAccountId={accountId}
      selectedCategoryId={categoryId}
      selectedCategoryIds={selectedCategoryIds}
      uncategorized={uncategorized}
      exactCategory={exactCategory}
      selectedPayeeId={payeeId}
      initialSearch={search}
      startDate={startDate}
      endDate={endDate}
      budgetOnly={budgetOnly}
    />
  );
}
