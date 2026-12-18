import type { Frequency, RecurringExpense } from '../types';
import { parseISODate, toISODate } from './dates';
import { daysBetween } from './statements';

/**
 * The n-th due date of a schedule (0 = the start date). Mirrors the database function
 * recurring_occurrence: monthly and yearly dates are counted from the start date, so the
 * 31st becomes the last day of shorter months without drifting, and Feb 29 becomes Feb 28.
 */
export function occurrence(start: string, frequency: Frequency, n: number): string {
  const d = parseISODate(start);
  if (frequency === 'weekly') return toISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n));
  const months = frequency === 'monthly' ? n : 12 * n;
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return toISODate(new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), lastDay)));
}

const ordinal = (n: number) => {
  const mod100 = n % 100;
  const suffix =
    mod100 >= 11 && mod100 <= 13
      ? 'th'
      : n % 10 === 1
        ? 'st'
        : n % 10 === 2
          ? 'nd'
          : n % 10 === 3
            ? 'rd'
            : 'th';
  return `${n}${suffix}`;
};

/** "Monthly on the 1st", "Weekly on Mondays", "Yearly on Mar 15". */
export function describeSchedule(item: Pick<RecurringExpense, 'frequency' | 'start_date'>): string {
  const d = parseISODate(item.start_date);
  if (item.frequency === 'weekly') {
    return `Weekly on ${new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(d)}s`;
  }
  if (item.frequency === 'monthly') return `Monthly on the ${ordinal(d.getDate())}`;
  return `Yearly on ${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(d)}`;
}

export type BillStatus = 'overdue' | 'today' | 'soon' | 'later';

export interface UpcomingBill {
  item: RecurringExpense;
  date: string;
  /** Negative when overdue. */
  daysUntil: number;
  status: BillStatus;
  /** Reminder-only items that are due, overdue or inside their reminder window. */
  needsAction: boolean;
}

/** Active items due within `horizonDays` (plus overdue reminders), soonest first. */
export function upcomingBills(items: RecurringExpense[], today: Date, horizonDays = 14): UpcomingBill[] {
  const bills: UpcomingBill[] = [];
  for (const item of items) {
    if (item.end_date && item.next_date > item.end_date) continue; // finished
    const daysUntil = daysBetween(today, parseISODate(item.next_date));
    if (daysUntil > horizonDays) continue;
    if (daysUntil < 0 && item.auto_add) continue; // automatic items are added, never overdue
    const status: BillStatus =
      daysUntil < 0
        ? 'overdue'
        : daysUntil === 0
          ? 'today'
          : daysUntil <= item.remind_days
            ? 'soon'
            : 'later';
    bills.push({
      item,
      date: item.next_date,
      daysUntil,
      status,
      needsAction: !item.auto_add && status !== 'later',
    });
  }
  return bills.sort((a, b) => a.daysUntil - b.daysUntil || b.item.amount - a.item.amount);
}

/** Total a recurring item costs per month, for a "fixed costs" summary. */
export function monthlyEquivalent(item: Pick<RecurringExpense, 'amount' | 'frequency'>): number {
  const perMonth =
    item.frequency === 'weekly'
      ? (item.amount * 52) / 12
      : item.frequency === 'yearly'
        ? item.amount / 12
        : item.amount;
  return Math.round(perMonth * 100) / 100;
}

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(
    parseISODate(iso),
  );

/** "Due tomorrow", "Adds Mon, Dec 21 · in 4 days", "Overdue · was due Tue, Dec 15". */
export function dueText(bill: UpcomingBill): string {
  if (bill.status === 'overdue') return `Overdue · was due ${shortDate(bill.date)}`;
  if (bill.daysUntil === 0) return bill.item.auto_add ? 'Adding today' : 'Due today';
  if (bill.daysUntil === 1) return bill.item.auto_add ? 'Adds tomorrow' : 'Due tomorrow';
  return `${bill.item.auto_add ? 'Adds' : 'Due'} ${shortDate(bill.date)} · in ${bill.daysUntil} days`;
}
