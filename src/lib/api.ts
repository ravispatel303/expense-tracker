import type {
  Budget,
  Category,
  CategoryInput,
  CategoryRule,
  CategoryRuleInput,
  Expense,
  ExpenseInput,
  PaymentMethod,
  PaymentMethodInput,
  RecurringExpense,
  RecurringInput,
  Household,
  HouseholdInvite,
  HouseholdMember,
  HouseholdRole,
  InviteInfo,
} from '../types';
import { currentHousehold as hid } from './household';
import { supabase } from './supabase';

/**
 * Thin, typed wrapper around Supabase. Every read is scoped to the current
 * household; Row-Level Security on the database guarantees nobody outside that
 * household can see or change its rows.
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
  'id, user_id, category_id, payment_method_id, recurring_id, amount, currency, spent_on, note, created_at';

// ---------- Categories ----------

export async function listCategories(): Promise<Category[]> {
  return check(
    await db()
      .from('categories')
      .select('id, name, color, icon, created_at')
      .eq('household_id', hid())
      .order('name'),
  );
}

export async function createCategory(input: CategoryInput): Promise<Category> {
  return check(
    await db()
      .from('categories')
      .insert({ ...input, household_id: hid() })
      .select()
      .single(),
  );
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
  return check(
    await db().from('payment_methods').select(PAYMENT_COLUMNS).eq('household_id', hid()).order('name'),
  );
}

export async function createPaymentMethod(input: PaymentMethodInput): Promise<PaymentMethod> {
  return check(
    await db()
      .from('payment_methods')
      .insert({ ...input, household_id: hid() })
      .select(PAYMENT_COLUMNS)
      .single(),
  );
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
      .eq('household_id', hid())
      .gte('spent_on', range.start)
      .lte('spent_on', range.end)
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false }),
  );
  return rows.map(toExpense);
}

export async function createExpense(input: ExpenseInput): Promise<Expense> {
  return toExpense(
    check(
      await db()
        .from('expenses')
        .insert({ ...input, household_id: hid() })
        .select(EXPENSE_COLUMNS)
        .single(),
    ),
  );
}

/** Insert many expenses at once (CSV import), in chunks to keep each request small. */
export async function createExpenses(inputs: ExpenseInput[]): Promise<number> {
  const CHUNK = 500;
  const household_id = hid();
  for (let i = 0; i < inputs.length; i += CHUNK) {
    check(
      await db()
        .from('expenses')
        .insert(inputs.slice(i, i + CHUNK).map((input) => ({ ...input, household_id }))),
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
    await db()
      .from('recurring_expenses')
      .select(RECURRING_COLUMNS)
      .eq('household_id', hid())
      .order('next_date'),
  );
  return rows.map(toRecurring);
}

export async function saveRecurring(id: string | undefined, input: RecurringInput): Promise<void> {
  if (id) check(await db().from('recurring_expenses').update(input).eq('id', id));
  else
    check(
      await db()
        .from('recurring_expenses')
        .insert({ ...input, household_id: hid() }),
    );
}

export async function deleteRecurring(id: string): Promise<void> {
  check(await db().from('recurring_expenses').delete().eq('id', id));
}

/**
 * Add every automatic recurring expense that is due by `today` (local date), in all
 * of the user's households. Returns how many were added.
 */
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
    await db()
      .from('budgets')
      .select('id, category_id, month, amount')
      .eq('household_id', hid())
      .eq('month', month),
  );
  return rows.map(toBudget);
}

/** All budgets whose month falls in a date range, e.g. a whole year. */
export async function listBudgetsBetween(range: { start: string; end: string }): Promise<Budget[]> {
  const rows: Budget[] = check(
    await db()
      .from('budgets')
      .select('id, category_id, month, amount')
      .eq('household_id', hid())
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
        .upsert(
          { ...rest, user_id: userId, household_id: hid() },
          { onConflict: 'household_id,category_id,month' },
        )
        .select('id, category_id, month, amount')
        .single(),
    ),
  );
}

export async function deleteBudget(id: string): Promise<void> {
  check(await db().from('budgets').delete().eq('id', id));
}

// ---------- Households ----------

export async function listMyHouseholds(userId: string): Promise<Household[]> {
  const rows = check(
    await db()
      .from('household_members')
      .select('role, joined_at, households(id, name)')
      .eq('user_id', userId)
      .order('joined_at'),
  ) as unknown as { role: HouseholdRole; households: { id: string; name: string } | null }[];
  return rows.filter((r) => r.households).map((r) => ({ ...r.households!, role: r.role }));
}

export async function listMembers(householdId: string): Promise<HouseholdMember[]> {
  return check(
    await db()
      .from('household_members')
      .select('user_id, role, email, joined_at')
      .eq('household_id', householdId)
      .order('joined_at'),
  );
}

export async function renameHousehold(householdId: string, name: string): Promise<void> {
  check(await db().from('households').update({ name }).eq('id', householdId));
}

export async function removeMember(householdId: string, userId: string): Promise<void> {
  check(await db().from('household_members').delete().eq('household_id', householdId).eq('user_id', userId));
}

const INVITE_COLUMNS = 'id, token, email, created_at, expires_at, accepted_at';

export async function listInvites(householdId: string): Promise<HouseholdInvite[]> {
  return check(
    await db()
      .from('household_invites')
      .select(INVITE_COLUMNS)
      .eq('household_id', householdId)
      .is('accepted_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false }),
  );
}

export async function createInvite(householdId: string, email: string | null): Promise<HouseholdInvite> {
  return check(
    await db()
      .from('household_invites')
      .insert({ household_id: householdId, email })
      .select(INVITE_COLUMNS)
      .single(),
  );
}

export async function deleteInvite(id: string): Promise<void> {
  check(await db().from('household_invites').delete().eq('id', id));
}

export async function inviteInfo(token: string): Promise<InviteInfo | null> {
  const rows = check(await db().rpc('household_invite_info', { invite_token: token })) as InviteInfo[];
  return rows[0] ?? null;
}

/** Join the household behind an invite link. Returns its id. */
export async function acceptInvite(token: string): Promise<string> {
  return check(await db().rpc('accept_household_invite', { invite_token: token })) as string;
}

// ---------- Category rules ----------

const RULE_COLUMNS = 'id, pattern, category_id, payment_method_id, created_at';

export async function listCategoryRules(): Promise<CategoryRule[]> {
  return check(
    await db().from('category_rules').select(RULE_COLUMNS).eq('household_id', hid()).order('pattern'),
  );
}

export async function saveCategoryRule(id: string | undefined, input: CategoryRuleInput): Promise<void> {
  if (id) check(await db().from('category_rules').update(input).eq('id', id));
  else
    check(
      await db()
        .from('category_rules')
        .insert({ ...input, household_id: hid() }),
    );
}

/** Create rules, or update the category of ones with the same name and card. */
export async function upsertCategoryRules(inputs: CategoryRuleInput[]): Promise<void> {
  if (inputs.length === 0) return;
  const household_id = hid();
  check(
    await db()
      .from('category_rules')
      .upsert(
        inputs.map((input) => ({ ...input, household_id })),
        { onConflict: 'household_id,pattern,payment_method_id' },
      ),
  );
}

export async function deleteCategoryRule(id: string): Promise<void> {
  check(await db().from('category_rules').delete().eq('id', id));
}

/** Set the rule's category on matching past expenses. Returns how many changed. */
export async function applyCategoryRule(id: string, overwrite: boolean): Promise<number> {
  return check(await db().rpc('apply_category_rule', { rule_id: id, overwrite })) as number;
}
