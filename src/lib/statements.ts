import type { Expense, PaymentMethod } from '../types';
import { parseISODate, toISODate } from './dates';
import { roundMoney } from './stats';

/**
 * Credit card statement cycles.
 *
 * A card with statement_day = 20 closes on the 20th of each month, so a statement covers
 * the 21st of one month to the 20th of the next. A closing day that doesn't exist in a
 * month (e.g. 31 in April) falls on that month's last day, which is what card issuers do.
 */

export interface Period {
  /** "YYYY-MM-DD", inclusive */
  start: string;
  /** "YYYY-MM-DD", inclusive */
  end: string;
}

/** The closing date of the statement in a given month. */
export function closingDate(year: number, month: number, statementDay: number): Date {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(statementDay, lastDay));
}

const dayAfter = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

/** The statement period that contains `date`. */
export function statementPeriodFor(statementDay: number, date: Date): Period {
  const today = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const thisClose = closingDate(today.getFullYear(), today.getMonth(), statementDay);
  const end =
    today <= thisClose ? thisClose : closingDate(today.getFullYear(), today.getMonth() + 1, statementDay);
  const prevClose = closingDate(end.getFullYear(), end.getMonth() - 1, statementDay);
  return { start: toISODate(dayAfter(prevClose)), end: toISODate(end) };
}

/** The statement period just before the one containing `date`. */
export function previousStatementPeriod(statementDay: number, date: Date): Period {
  const current = statementPeriodFor(statementDay, date);
  const start = parseISODate(current.start);
  return statementPeriodFor(
    statementDay,
    new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1),
  );
}

/** Whole days from `from` until `to` (0 when `to` is today). */
export function daysBetween(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86_400_000);
}

/** Total spent with one payment method between two dates (inclusive). */
export function totalFor(expenses: Expense[], methodId: string, period: Period): number {
  let cents = 0;
  for (const e of expenses) {
    if (e.payment_method_id === methodId && e.spent_on >= period.start && e.spent_on <= period.end) {
      cents += Math.round(e.amount * 100);
    }
  }
  return cents / 100;
}

export interface MethodTotal {
  /** Payment method id, or null for expenses with no payment method set. */
  methodId: string | null;
  method: PaymentMethod | null;
  total: number;
  count: number;
  share: number;
}

/** Spending per payment method, largest first. Unknown or deleted methods count as "Not set". */
export function totalsByMethod(expenses: Expense[], methods: PaymentMethod[]): MethodTotal[] {
  const byId = new Map(methods.map((m) => [m.id, m]));
  const groups = new Map<string | null, { cents: number; count: number }>();
  let all = 0;
  for (const e of expenses) {
    const key = e.payment_method_id && byId.has(e.payment_method_id) ? e.payment_method_id : null;
    const g = groups.get(key) ?? { cents: 0, count: 0 };
    const cents = Math.round(e.amount * 100);
    g.cents += cents;
    g.count += 1;
    all += cents;
    groups.set(key, g);
  }
  return [...groups.entries()]
    .map(([methodId, g]) => ({
      methodId,
      method: methodId ? byId.get(methodId)! : null,
      total: roundMoney(g.cents / 100),
      count: g.count,
      share: all ? g.cents / all : 0,
    }))
    .sort((a, b) => b.total - a.total);
}
