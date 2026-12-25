export const CATEGORY_COLORS = ['lavender', 'mint', 'peach', 'sky', 'rose', 'butter'] as const;
export type CategoryColor = (typeof CATEGORY_COLORS)[number];

export interface Category {
  id: string;
  name: string;
  color: CategoryColor;
  icon: string;
  created_at: string;
}

export interface Expense {
  id: string;
  /** Who added it (shown when a household has more than one member). */
  user_id?: string | null;
  category_id: string | null;
  payment_method_id: string | null;
  /** Set when the expense was created from a recurring expense. */
  recurring_id?: string | null;
  amount: number;
  currency: string;
  /** Local calendar date, "YYYY-MM-DD". */
  spent_on: string;
  note: string | null;
  created_at: string;
}

export interface Budget {
  id: string;
  category_id: string;
  /** First day of the month, "YYYY-MM-01". */
  month: string;
  amount: number;
}

export interface ExpenseInput {
  amount: number;
  category_id: string | null;
  payment_method_id: string | null;
  spent_on: string;
  note: string | null;
}

export interface CategoryInput {
  name: string;
  color: CategoryColor;
  icon: string;
}

export const PAYMENT_KINDS = [
  'credit_card',
  'debit_card',
  'cash',
  'bank_transfer',
  'digital_wallet',
  'other',
] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export interface PaymentMethod {
  id: string;
  name: string;
  kind: PaymentKind;
  /** Last 4 digits only; full card numbers are never stored. */
  last4: string | null;
  color: CategoryColor;
  /** Day of the month the statement closes (credit cards), or null. */
  statement_day: number | null;
  created_at: string;
}

export interface PaymentMethodInput {
  name: string;
  kind: PaymentKind;
  last4: string | null;
  color: CategoryColor;
  statement_day: number | null;
}

export const FREQUENCIES = ['weekly', 'monthly', 'yearly'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export interface RecurringExpense {
  id: string;
  note: string;
  amount: number;
  category_id: string | null;
  payment_method_id: string | null;
  frequency: Frequency;
  /** First due date; later dates are calculated from it. */
  start_date: string;
  end_date: string | null;
  next_index: number;
  next_date: string;
  /** true: added automatically when due. false: reminder only. */
  auto_add: boolean;
  remind_days: number;
  created_at: string;
}

export type RecurringInput = Omit<RecurringExpense, 'id' | 'created_at'>;

// ---------- Shared households ----------

export type HouseholdRole = 'owner' | 'member';

export interface Household {
  id: string;
  name: string;
  /** The signed-in user's role in this household. */
  role: HouseholdRole;
}

export interface HouseholdMember {
  user_id: string;
  role: HouseholdRole;
  email: string | null;
  joined_at: string;
}

export interface HouseholdInvite {
  id: string;
  token: string;
  email: string | null;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
}

export interface InviteInfo {
  household_name: string;
  invited_by: string | null;
  member_count: number;
  expires_at: string;
}

// ---------- Category rules ----------

export interface CategoryRule {
  id: string;
  /** Upper-case merchant name, e.g. "COSTCO GAS". */
  pattern: string;
  category_id: string;
  /** Null: any card. */
  payment_method_id: string | null;
  created_at: string;
}

export interface CategoryRuleInput {
  pattern: string;
  category_id: string;
  payment_method_id: string | null;
}
