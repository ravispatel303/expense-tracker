import type { Budget, Category, CategoryColor, Expense } from '../types';
import { daysInMonth, parseISODate, toISODate } from './dates';

export type BudgetStatus = 'ok' | 'warning' | 'over';

export interface CategoryTotal {
  categoryId: string | null;
  name: string;
  color: CategoryColor | null;
  icon: string;
  total: number;
  count: number;
  /** Share of the month's total, 0–1. */
  share: number;
  /** For a folded "Other" row: the category keys it contains. */
  members?: (string | null)[];
}

export interface DailyTotal {
  date: string;
  day: number;
  total: number;
}

export interface BudgetProgress {
  budgetId: string;
  categoryId: string;
  name: string;
  color: CategoryColor;
  icon: string;
  budget: number;
  spent: number;
  remaining: number;
  /** spent / budget (can exceed 1). */
  ratio: number;
  status: BudgetStatus;
}

export interface MonthSummary {
  total: number;
  count: number;
  byCategory: CategoryTotal[];
  daily: DailyTotal[];
  topCategory: CategoryTotal | null;
  budgets: BudgetProgress[];
  budgetTotal: number;
  /** Total budget minus spending in budgeted categories. */
  budgetLeft: number;
}

/**
 * The category an expense counts toward: its category id, or null when it has none
 * or its category was deleted (shown as "Uncategorized").
 */
export function categoryKeyOf(e: Expense, known: { has: (id: string) => boolean }): string | null {
  return e.category_id && known.has(e.category_id) ? e.category_id : null;
}

/** Expenses belonging to any of the given category keys (null = Uncategorized). */
export function filterByCategories(
  expenses: Expense[],
  keys: (string | null)[],
  categories: Category[],
): Expense[] {
  const known = new Set(categories.map((c) => c.id));
  const wanted = new Set(keys);
  return expenses.filter((e) => wanted.has(categoryKeyOf(e, known)));
}

/** Stable identifier for a breakdown row, usable as a React key or selection id. */
export const rowKey = (row: CategoryTotal) => row.categoryId ?? '__none';

/** Spending at or above this share of a budget is a warning. */
export const BUDGET_WARNING_RATIO = 0.8;

/** Round to cents to avoid floating-point drift when summing money. */
export const roundMoney = (n: number) => Math.round(n * 100) / 100;

export function budgetStatus(ratio: number): BudgetStatus {
  if (ratio > 1) return 'over';
  if (ratio >= BUDGET_WARNING_RATIO) return 'warning';
  return 'ok';
}

export function summarizeMonth(
  month: Date,
  expenses: Expense[],
  categories: Category[],
  budgets: Budget[] = [],
): MonthSummary {
  const catById = new Map(categories.map((c) => [c.id, c]));

  let totalCents = 0;
  const perCategory = new Map<string | null, { cents: number; count: number }>();
  const perDay = new Map<string, number>();

  for (const e of expenses) {
    const cents = Math.round(e.amount * 100);
    totalCents += cents;
    // Expenses whose category was deleted count as uncategorized.
    const key = categoryKeyOf(e, catById);
    const entry = perCategory.get(key) ?? { cents: 0, count: 0 };
    entry.cents += cents;
    entry.count += 1;
    perCategory.set(key, entry);
    perDay.set(e.spent_on, (perDay.get(e.spent_on) ?? 0) + cents);
  }

  const total = totalCents / 100;

  const byCategory: CategoryTotal[] = [...perCategory.entries()]
    .map(([id, { cents, count }]) => {
      const cat = id ? catById.get(id) : undefined;
      return {
        categoryId: id,
        name: cat?.name ?? 'Uncategorized',
        color: cat?.color ?? null,
        icon: cat?.icon ?? 'tag',
        total: cents / 100,
        count,
        share: totalCents ? cents / totalCents : 0,
      };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const daily: DailyTotal[] = [];
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  for (let d = 1; d <= daysInMonth(first); d++) {
    const iso = toISODate(new Date(first.getFullYear(), first.getMonth(), d));
    daily.push({ date: iso, day: d, total: (perDay.get(iso) ?? 0) / 100 });
  }

  const budgetRows: BudgetProgress[] = budgets
    .filter((b) => catById.has(b.category_id))
    .map((b) => {
      const cat = catById.get(b.category_id)!;
      const spent = (perCategory.get(b.category_id)?.cents ?? 0) / 100;
      const ratio = b.amount > 0 ? spent / b.amount : 0;
      return {
        budgetId: b.id,
        categoryId: b.category_id,
        name: cat.name,
        color: cat.color,
        icon: cat.icon,
        budget: b.amount,
        spent,
        remaining: roundMoney(b.amount - spent),
        ratio,
        status: budgetStatus(ratio),
      };
    })
    .sort((a, b) => b.ratio - a.ratio);

  const budgetTotal = roundMoney(budgetRows.reduce((s, b) => s + b.budget, 0));
  const budgetedSpent = roundMoney(budgetRows.reduce((s, b) => s + b.spent, 0));

  return {
    total,
    count: expenses.length,
    byCategory,
    daily,
    topCategory: byCategory[0] ?? null,
    budgets: budgetRows,
    budgetTotal,
    budgetLeft: roundMoney(budgetTotal - budgetedSpent),
  };
}

/** Percentage change from previous to current; null when there is no baseline. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

/** Group expenses by date (newest first), keeping the input order inside each day. */
export function groupByDay(expenses: Expense[]): { date: string; total: number; items: Expense[] }[] {
  const groups = new Map<string, Expense[]>();
  for (const e of expenses) {
    const list = groups.get(e.spent_on) ?? [];
    list.push(e);
    groups.set(e.spent_on, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => parseISODate(b).getTime() - parseISODate(a).getTime())
    .map(([date, items]) => ({
      date,
      items,
      total: roundMoney(items.reduce((s, e) => s + e.amount, 0)),
    }));
}

const MAX_CATEGORY_ROWS = 6;

/** Top categories folded into "Other" beyond six rows. */
export function foldCategories(rows: CategoryTotal[], max = MAX_CATEGORY_ROWS): CategoryTotal[] {
  if (rows.length <= max) return rows;
  const head = rows.slice(0, max - 1);
  const tail = rows.slice(max - 1);
  return [
    ...head,
    {
      categoryId: '__other',
      name: `Other (${tail.length})`,
      color: null,
      icon: 'tag',
      total: tail.reduce((s, r) => s + r.total, 0),
      count: tail.reduce((s, r) => s + r.count, 0),
      share: tail.reduce((s, r) => s + r.share, 0),
      members: tail.map((r) => r.categoryId),
    },
  ];
}

/** Expenses dated on or before the given day of their month (for like-for-like comparisons). */
export function upToDayOfMonth(expenses: Expense[], day: number): Expense[] {
  return expenses.filter((e) => Number(e.spent_on.slice(8, 10)) <= day);
}

export interface CategoryComparison {
  key: string;
  name: string;
  color: CategoryColor | null;
  icon: string;
  current: number;
  previous: number;
  /** current - previous, rounded to cents. */
  change: number;
}

/**
 * Pair up each category's spending in two periods. Categories present in either period
 * are included; sorted by the larger of the two amounts, biggest first.
 */
export function compareCategories(current: CategoryTotal[], previous: CategoryTotal[]): CategoryComparison[] {
  const rows = new Map<string, CategoryComparison>();
  const add = (r: CategoryTotal, field: 'current' | 'previous') => {
    const key = rowKey(r);
    const row = rows.get(key) ?? {
      key,
      name: r.name,
      color: r.color,
      icon: r.icon,
      current: 0,
      previous: 0,
      change: 0,
    };
    row[field] = r.total;
    rows.set(key, row);
  };
  current.forEach((r) => add(r, 'current'));
  previous.forEach((r) => add(r, 'previous'));
  return [...rows.values()]
    .map((r) => ({ ...r, change: roundMoney(r.current - r.previous) }))
    .sort(
      (a, b) =>
        Math.max(b.current, b.previous) - Math.max(a.current, a.previous) || a.name.localeCompare(b.name),
    );
}

// ---------- Year view ----------

export interface MonthTotal {
  /** 0 = January */
  month: number;
  /** "YYYY-MM" */
  key: string;
  total: number;
}

/** Spending per calendar month for a year (always 12 entries). */
export function monthlyTotals(year: number, expenses: Expense[]): MonthTotal[] {
  const cents = new Array<number>(12).fill(0);
  for (const e of expenses) {
    if (Number(e.spent_on.slice(0, 4)) !== year) continue;
    cents[Number(e.spent_on.slice(5, 7)) - 1] += Math.round(e.amount * 100);
  }
  return cents.map((c, month) => ({
    month,
    key: `${year}-${String(month + 1).padStart(2, '0')}`,
    total: c / 100,
  }));
}

/** Expenses dated on or before a month and day ("MM-DD") of their year, for like-for-like years. */
export function upToDateOfYear(expenses: Expense[], monthDay: string): Expense[] {
  return expenses.filter((e) => e.spent_on.slice(5, 10) <= monthDay);
}

export interface BudgetRecord {
  categoryId: string;
  name: string;
  color: CategoryColor;
  icon: string;
  /** Months that had a budget for this category (up to the last counted month). */
  months: number;
  /** Of those, months where spending stayed within the budget. */
  kept: number;
}

/**
 * How often each category stayed within its monthly budget during a year.
 * Only months up to `lastMonth` (0-based, inclusive) count, so future months are ignored.
 */
export function budgetRecord(
  expenses: Expense[],
  categories: Category[],
  budgets: Budget[],
  lastMonth: number,
): BudgetRecord[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const spent = new Map<string, number>(); // "categoryId|YYYY-MM" -> cents
  for (const e of expenses) {
    const key = categoryKeyOf(e, catById);
    if (!key) continue;
    const k = `${key}|${e.spent_on.slice(0, 7)}`;
    spent.set(k, (spent.get(k) ?? 0) + Math.round(e.amount * 100));
  }
  const records = new Map<string, BudgetRecord>();
  for (const b of budgets) {
    const cat = catById.get(b.category_id);
    if (!cat || Number(b.month.slice(5, 7)) - 1 > lastMonth) continue;
    const rec = records.get(cat.id) ?? {
      categoryId: cat.id,
      name: cat.name,
      color: cat.color,
      icon: cat.icon,
      months: 0,
      kept: 0,
    };
    rec.months += 1;
    if ((spent.get(`${cat.id}|${b.month.slice(0, 7)}`) ?? 0) <= Math.round(b.amount * 100)) rec.kept += 1;
    records.set(cat.id, rec);
  }
  return [...records.values()].sort(
    (a, b) => a.kept / a.months - b.kept / b.months || a.name.localeCompare(b.name),
  );
}

/** A payment counts as recurring when the same category, amount and note show up in this many months. */
const RECURRING_MIN_MONTHS = 3;

/**
 * The largest expenses that aren't regular repeating payments (rent, subscriptions, etc.).
 * Without this, a year's "biggest expenses" would just be twelve rent payments.
 */
export function biggestOneOffs(expenses: Expense[], limit: number): Expense[] {
  const signature = (e: Expense) =>
    `${e.category_id}|${e.amount.toFixed(2)}|${(e.note ?? '').trim().toLowerCase()}`;
  const months = new Map<string, Set<string>>();
  for (const e of expenses) {
    const set = months.get(signature(e)) ?? new Set<string>();
    set.add(e.spent_on.slice(0, 7));
    months.set(signature(e), set);
  }
  return expenses
    .filter((e) => (months.get(signature(e))?.size ?? 0) < RECURRING_MIN_MONTHS)
    .sort((a, b) => b.amount - a.amount || b.spent_on.localeCompare(a.spent_on))
    .slice(0, limit);
}

/** Spending per calendar month for any date range (e.g. a report spanning two years), oldest first. */
export function totalsByMonthKey(expenses: Expense[]): { key: string; total: number; count: number }[] {
  const map = new Map<string, { cents: number; count: number }>();
  for (const e of expenses) {
    const key = e.spent_on.slice(0, 7);
    const m = map.get(key) ?? { cents: 0, count: 0 };
    m.cents += Math.round(e.amount * 100);
    m.count += 1;
    map.set(key, m);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, m]) => ({ key, total: m.cents / 100, count: m.count }));
}
