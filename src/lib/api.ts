import type {
  Budget,
  Category,
  CategoryInput,
  Expense,
  ExpenseInput,
  PaymentMethod,
  PaymentMethodInput,
  RecurringExpense,
  RecurringInput,
} from '../types';
import { supabase } from './supabase';

/**
 * Thin, typed wrapper around Supabase. Row-Level Security on the database
 * guarantees each query only ever sees the signed-in user's rows.
 */

function db() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

function check<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}

// Postgres numeric columns can arrive as strings; normalise to numbers.
const toExpense = (row: Expense): Expense => ({ ...row, amount: Number(row.amount) });
const toBudget = (row: Budget): Budget => ({ ...row, amount: Number(row.amount) });

const EXPENSE_COLUMNS =
  'id, category_id, payment_method_id, recurring_id, amount, currency, spent_on, note, created_at';

// ---------- Categories ----------

export async function listCategories(): Promise<Category[]> {
  return check(await db().from('categories').select('id, name, color, icon, created_at').order('name'));
}

export async function createCategory(input: CategoryInput): Promise<Category> {
  return check(await db().from('categories').insert(input).select().single());
}

export async function updateCategory(id: string, input: Partial<CategoryInput>): Promise<Category> {
  return check(await db().from('categories').update(input).eq('id', id).select().single());
}

export async function deleteCategory(id: string): Promise<void> {
  check(await db().from('categories').delete().eq('id', id));
}

// ---------- Payment methods ----------

const PAYMENT_COLUMNS = 'id, name, kind, last4, color, statement_day, created_at';

export async function listPaymentMethods(): Promise<PaymentMethod[]> {
  return check(await db().from('payment_methods').select(PAYMENT_COLUMNS).order('name'));
}

export async function createPaymentMethod(input: PaymentMethodInput): Promise<PaymentMethod> {
  return check(await db().from('payment_methods').insert(input).select(PAYMENT_COLUMNS).single());
}

export async function updatePaymentMethod(id: string, input: PaymentMethodInput): Promise<PaymentMethod> {
  return check(
    await db().from('payment_methods').update(input).eq('id', id).select(PAYMENT_COLUMNS).single(),
  );
}

export async function deletePaymentMethod(id: string): Promise<void> {
  check(await db().from('payment_methods').delete().eq('id', id));
}

// ---------- Expenses ----------

export async function listExpenses(range: { start: string; end: string }): Promise<Expense[]> {
  const rows: Expense[] = check(
    await db()
      .from('expenses')
      .select(EXPENSE_COLUMNS)
      .gte('spent_on', range.start)
      .lte('spent_on', range.end)
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false }),
  );
  return rows.map(toExpense);
}

export async function createExpense(input: ExpenseInput): Promise<Expense> {
  return toExpense(check(await db().from('expenses').insert(input).select(EXPENSE_COLUMNS).single()));
}

/** Insert many expenses at once (CSV import), in chunks to keep each request small. */
export async function createExpenses(inputs: ExpenseInput[]): Promise<number> {
  const CHUNK = 500;
  for (let i = 0; i < inputs.length; i += CHUNK) {
    check(
      await db()
        .from('expenses')
        .insert(inputs.slice(i, i + CHUNK)),
    );
  }
  return inputs.length;
}

export async function updateExpense(id: string, input: ExpenseInput): Promise<Expense> {
  return toExpense(
    check(await db().from('expenses').update(input).eq('id', id).select(EXPENSE_COLUMNS).single()),
  );
}

export async function deleteExpense(id: string): Promise<void> {
  check(await db().from('expenses').delete().eq('id', id));
}

// ---------- Recurring expenses ----------

const RECURRING_COLUMNS =
  'id, note, amount, category_id, payment_method_id, frequency, start_date, end_date, next_index, next_date, auto_add, remind_days, created_at';
const toRecurring = (row: RecurringExpense): RecurringExpense => ({ ...row, amount: Number(row.amount) });

export async function listRecurring(): Promise<RecurringExpense[]> {
  const rows: RecurringExpense[] = check(
    await db().from('recurring_expenses').select(RECURRING_COLUMNS).order('next_date'),
  );
  return rows.map(toRecurring);
}

export async function saveRecurring(id: string | undefined, input: RecurringInput): Promise<void> {
  if (id) check(await db().from('recurring_expenses').update(input).eq('id', id));
  else check(await db().from('recurring_expenses').insert(input));
}

export async function deleteRecurring(id: string): Promise<void> {
  check(await db().from('recurring_expenses').delete().eq('id', id));
}

/** Add every automatic recurring expense that is due by `today` (local date). Returns how many were added. */
export async function processDueRecurring(today: string): Promise<number> {
  return check(await db().rpc('process_due_recurring', { today })) as number;
}

/** Move a recurring item to its next due date; with `paidOn`, also record the expense. */
export async function advanceRecurring(id: string, paidOn: string | null): Promise<void> {
  check(await db().rpc('advance_recurring', { rid: id, paid_on: paidOn }));
}

// ---------- Budgets ----------

export async function listBudgets(month: string): Promise<Budget[]> {
  const rows: Budget[] = check(
    await db().from('budgets').select('id, category_id, month, amount').eq('month', month),
  );
  return rows.map(toBudget);
}

/** All budgets whose month falls in a date range, e.g. a whole year. */
export async function listBudgetsBetween(range: { start: string; end: string }): Promise<Budget[]> {
  const rows: Budget[] = check(
    await db()
      .from('budgets')
      .select('id, category_id, month, amount')
      .gte('month', range.start)
      .lte('month', range.end),
  );
  return rows.map(toBudget);
}

/** Create or update the budget for one category in one month. */
export async function upsertBudget(input: {
  userId: string;
  category_id: string;
  month: string;
  amount: number;
}): Promise<Budget> {
  const { userId, ...rest } = input;
  return toBudget(
    check(
      await db()
        .from('budgets')
        .upsert({ ...rest, user_id: userId }, { onConflict: 'user_id,category_id,month' })
        .select('id, category_id, month, amount')
        .single(),
    ),
  );
}

export async function deleteBudget(id: string): Promise<void> {
  check(await db().from('budgets').delete().eq('id', id));
}
