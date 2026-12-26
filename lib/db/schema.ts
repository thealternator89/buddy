import { relations } from 'drizzle-orm';
import {
  AnyPgColumn,
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('sessions_user_id_idx').on(table.userId)]
);

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  accountGroups: many(accountGroups),
  accounts: many(accounts),
  categories: many(categories),
  payees: many(payees),
  payeeRules: many(payeeRules),
  transactions: many(transactions),
  scheduledTransactions: many(scheduledTransactions),
  budgets: many(budgets),
  budgetVersions: many(budgetVersions),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const accountGroups = pgTable(
  'account_groups',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    icon: text('icon'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('account_groups_user_id_idx').on(table.userId)]
);

export const accountGroupsRelations = relations(accountGroups, ({ one, many }) => ({
  user: one(users, {
    fields: [accountGroups.userId],
    references: [users.id],
  }),
  accounts: many(accounts),
}));

export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    groupId: text('group_id').references(() => accountGroups.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    type: text('type', {
      enum: ['checking', 'savings', 'credit', 'cash', 'investment', 'loan', 'other'],
    })
      .notNull()
      .default('checking'),
    icon: text('icon'),
    sortOrder: integer('sort_order').notNull().default(0),
    excludeFromNetWorth: boolean('exclude_from_net_worth').notNull().default(false),
    creditLimitCents: integer('credit_limit_cents'),
    balanceDisplayMode: text('balance_display_mode', { enum: ['actual', 'available'] })
      .notNull()
      .default('actual'),
    isArchived: boolean('is_archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('accounts_user_id_idx').on(table.userId)]
);

export const accountsRelations = relations(accounts, ({ one, many }) => ({
  user: one(users, {
    fields: [accounts.userId],
    references: [users.id],
  }),
  group: one(accountGroups, {
    fields: [accounts.groupId],
    references: [accountGroups.id],
  }),
  transactions: many(transactions),
}));

export const categories = pgTable(
  'categories',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    parentId: text('parent_id').references((): AnyPgColumn => categories.id, {
      onDelete: 'cascade',
    }),
    name: text('name').notNull(),
    isArchived: boolean('is_archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('categories_user_id_idx').on(table.userId)]
);

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  user: one(users, {
    fields: [categories.userId],
    references: [users.id],
  }),
  parent: one(categories, {
    fields: [categories.parentId],
    references: [categories.id],
    relationName: 'categoryHierarchy',
  }),
  children: many(categories, {
    relationName: 'categoryHierarchy',
  }),
  transactions: many(transactions),
  payeeRules: many(payeeRules),
  budgetVersionCategories: many(budgetVersionCategories),
}));

export const payees = pgTable(
  'payees',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    defaultCategoryId: text('default_category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    priority: integer('priority').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('payees_user_id_idx').on(table.userId),
    uniqueIndex('payees_user_id_name_idx').on(table.userId, table.name),
  ]
);

export const payeeRules = pgTable(
  'payee_rules',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    payeeId: text('payee_id')
      .notNull()
      .references(() => payees.id, { onDelete: 'cascade' }),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    operator: text('operator', { enum: ['lte', 'gte', 'income', 'outgoing'] }).notNull(),
    amountCents: integer('amount_cents').notNull().default(0),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('payee_rules_user_id_idx').on(table.userId),
    index('payee_rules_payee_id_idx').on(table.payeeId),
  ]
);

export const payeeRulesRelations = relations(payeeRules, ({ one }) => ({
  user: one(users, {
    fields: [payeeRules.userId],
    references: [users.id],
  }),
  payee: one(payees, {
    fields: [payeeRules.payeeId],
    references: [payees.id],
  }),
  category: one(categories, {
    fields: [payeeRules.categoryId],
    references: [categories.id],
  }),
}));

export const payeesRelations = relations(payees, ({ one, many }) => ({
  user: one(users, {
    fields: [payees.userId],
    references: [users.id],
  }),
  defaultCategory: one(categories, {
    fields: [payees.defaultCategoryId],
    references: [categories.id],
  }),
  transactions: many(transactions),
  rules: many(payeeRules),
}));

export const transactions = pgTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    payeeId: text('payee_id').references(() => payees.id, { onDelete: 'set null' }),
    categoryId: text('category_id').references(() => categories.id, { onDelete: 'set null' }),
    amountCents: integer('amount_cents').notNull(), // Negative = Outflow, Positive = Inflow
    date: text('date').notNull(), // YYYY-MM-DD
    notes: text('notes'),
    isCleared: boolean('is_cleared').notNull().default(true),
    excludeFromBudgets: boolean('exclude_from_budgets').notNull().default(false),
    transferId: text('transfer_id'), // Paired transaction id for inter-account transfers
    scheduledTransactionId: text('scheduled_transaction_id').references(
      () => scheduledTransactions.id,
      { onDelete: 'set null' }
    ),
    scheduledCycleDate: text('scheduled_cycle_date'), // YYYY-MM-DD
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('transactions_user_id_date_idx').on(table.userId, table.date),
    index('transactions_user_id_account_id_idx').on(table.userId, table.accountId),
    index('transactions_user_id_scheduled_tx_id_idx').on(
      table.userId,
      table.scheduledTransactionId
    ),
  ]
);

export const transactionsRelations = relations(transactions, ({ one }) => ({
  user: one(users, {
    fields: [transactions.userId],
    references: [users.id],
  }),
  account: one(accounts, {
    fields: [transactions.accountId],
    references: [accounts.id],
  }),
  payee: one(payees, {
    fields: [transactions.payeeId],
    references: [payees.id],
  }),
  category: one(categories, {
    fields: [transactions.categoryId],
    references: [categories.id],
  }),
  scheduledTransaction: one(scheduledTransactions, {
    fields: [transactions.scheduledTransactionId],
    references: [scheduledTransactions.id],
  }),
}));

export const scheduledTransactions = pgTable(
  'scheduled_transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    transferAccountId: text('transfer_account_id').references(() => accounts.id, {
      onDelete: 'cascade',
    }),
    payeeId: text('payee_id').references(() => payees.id, { onDelete: 'set null' }),
    categoryId: text('category_id').references(() => categories.id, { onDelete: 'set null' }),
    scheduleType: text('schedule_type', {
      enum: ['recurring', 'deadline', 'approximate'],
    })
      .notNull()
      .default('recurring'),
    direction: text('direction', {
      enum: ['expense', 'income', 'transfer'],
    })
      .notNull()
      .default('expense'),
    amountCents: integer('amount_cents'), // Negative = Outflow/Transfer, Positive = Inflow, null = unset (approximate only)
    frequency: text('frequency', {
      enum: ['once', 'weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly'],
    }).notNull(),
    startDate: text('start_date').notNull(), // YYYY-MM-DD
    nextDueDate: text('next_due_date').notNull(), // YYYY-MM-DD
    reminderDaysBefore: integer('reminder_days_before').notNull().default(5),
    skippedCycles: text('skipped_cycles').notNull().default('[]'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('scheduled_tx_user_id_due_date_idx').on(table.userId, table.nextDueDate),
    index('scheduled_tx_user_id_account_id_idx').on(table.userId, table.accountId),
  ]
);

export const scheduledTransactionsRelations = relations(scheduledTransactions, ({ one, many }) => ({
  user: one(users, {
    fields: [scheduledTransactions.userId],
    references: [users.id],
  }),
  account: one(accounts, {
    fields: [scheduledTransactions.accountId],
    references: [accounts.id],
  }),
  transferAccount: one(accounts, {
    fields: [scheduledTransactions.transferAccountId],
    references: [accounts.id],
  }),
  payee: one(payees, {
    fields: [scheduledTransactions.payeeId],
    references: [payees.id],
  }),
  category: one(categories, {
    fields: [scheduledTransactions.categoryId],
    references: [categories.id],
  }),
  linkedTransactions: many(transactions),
}));

export const budgetGroups = pgTable(
  'budget_groups',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('budget_groups_user_id_idx').on(table.userId)]
);

export const budgets = pgTable(
  'budgets',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    groupId: text('group_id').references(() => budgetGroups.id, { onDelete: 'set null' }),
    isOverview: boolean('is_overview').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('budgets_user_id_idx').on(table.userId)]
);

export const budgetGroupsRelations = relations(budgetGroups, ({ one, many }) => ({
  user: one(users, {
    fields: [budgetGroups.userId],
    references: [users.id],
  }),
  budgets: many(budgets),
}));

export const budgetsRelations = relations(budgets, ({ one, many }) => ({
  user: one(users, {
    fields: [budgets.userId],
    references: [users.id],
  }),
  group: one(budgetGroups, {
    fields: [budgets.groupId],
    references: [budgetGroups.id],
  }),
  versions: many(budgetVersions),
}));

export const budgetVersions = pgTable(
  'budget_versions',
  {
    id: text('id').primaryKey(),
    budgetId: text('budget_id')
      .notNull()
      .references(() => budgets.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull().default(1),
    frequency: text('frequency', { enum: ['weekly', 'monthly', 'yearly'] }).notNull(),
    amountCents: integer('amount_cents').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    effectiveFrom: timestamp('effective_from', { withTimezone: true }).notNull().defaultNow(),
    effectiveTo: timestamp('effective_to', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('budget_versions_budget_id_idx').on(table.budgetId),
    index('budget_versions_user_id_active_idx').on(table.userId, table.isActive),
  ]
);

export const budgetVersionsRelations = relations(budgetVersions, ({ one, many }) => ({
  budget: one(budgets, {
    fields: [budgetVersions.budgetId],
    references: [budgets.id],
  }),
  user: one(users, {
    fields: [budgetVersions.userId],
    references: [users.id],
  }),
  categories: many(budgetVersionCategories),
}));

export const budgetVersionCategories = pgTable(
  'budget_version_categories',
  {
    id: text('id').primaryKey(),
    budgetVersionId: text('budget_version_id')
      .notNull()
      .references(() => budgetVersions.id, { onDelete: 'cascade' }),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
  },
  (table) => [
    index('budget_version_categories_version_id_idx').on(table.budgetVersionId),
    index('budget_version_categories_category_id_idx').on(table.categoryId),
  ]
);

export const budgetVersionCategoriesRelations = relations(
  budgetVersionCategories,
  ({ one }) => ({
    budgetVersion: one(budgetVersions, {
      fields: [budgetVersionCategories.budgetVersionId],
      references: [budgetVersions.id],
    }),
    category: one(categories, {
      fields: [budgetVersionCategories.categoryId],
      references: [categories.id],
    }),
  })
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;
export type AccountGroup = typeof accountGroups.$inferSelect;
export type NewAccountGroup = typeof accountGroups.$inferInsert;
export type Account = typeof accounts.$inferSelect;
export type NewAccount = typeof accounts.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type Payee = typeof payees.$inferSelect;
export type PayeeRule = typeof payeeRules.$inferSelect;
export type NewPayeeRule = typeof payeeRules.$inferInsert;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type ScheduledTransaction = typeof scheduledTransactions.$inferSelect;
export type NewScheduledTransaction = typeof scheduledTransactions.$inferInsert;
export type Budget = typeof budgets.$inferSelect;
export type NewBudget = typeof budgets.$inferInsert;
export type BudgetVersion = typeof budgetVersions.$inferSelect;
export type NewBudgetVersion = typeof budgetVersions.$inferInsert;
export type BudgetVersionCategory = typeof budgetVersionCategories.$inferSelect;
export type NewBudgetVersionCategory = typeof budgetVersionCategories.$inferInsert;
export type BudgetFrequency = 'weekly' | 'monthly' | 'yearly';
export type BalanceDisplayMode = 'actual' | 'available';
export type ScheduleType = 'recurring' | 'deadline' | 'approximate';
export type ScheduledDirection = 'expense' | 'income' | 'transfer';
