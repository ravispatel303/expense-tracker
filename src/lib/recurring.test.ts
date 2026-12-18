import { describe, expect, it } from 'vitest';
import type { RecurringExpense } from '../types';
import { describeSchedule, monthlyEquivalent, occurrence, upcomingBills } from './recurring';

describe('occurrence', () => {
  it('keeps monthly dates anchored to the start date', () => {
    expect([0, 1, 2, 3].map((n) => occurrence('2026-01-31', 'monthly', n))).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  it('handles weekly, yearly and leap days', () => {
    expect(occurrence('2026-12-28', 'weekly', 1)).toBe('2027-01-04');
    expect(occurrence('2028-02-29', 'yearly', 1)).toBe('2029-02-28');
    expect(occurrence('2028-02-29', 'yearly', 4)).toBe('2032-02-29');
  });
});

describe('describeSchedule', () => {
  it('reads naturally', () => {
    expect(describeSchedule({ frequency: 'monthly', start_date: '2026-01-01' })).toBe('Monthly on the 1st');
    expect(describeSchedule({ frequency: 'monthly', start_date: '2026-01-22' })).toBe('Monthly on the 22nd');
    expect(describeSchedule({ frequency: 'weekly', start_date: '2026-12-14' })).toBe('Weekly on Mondays');
    expect(describeSchedule({ frequency: 'yearly', start_date: '2026-03-15' })).toBe('Yearly on Mar 15');
  });
});

const item = (over: Partial<RecurringExpense>): RecurringExpense => ({
  id: Math.random().toString(),
  note: 'x',
  amount: 10,
  category_id: null,
  payment_method_id: null,
  frequency: 'monthly',
  start_date: '2026-12-01',
  end_date: null,
  next_index: 0,
  next_date: '2026-12-20',
  auto_add: true,
  remind_days: 3,
  created_at: '',
  ...over,
});

describe('upcomingBills', () => {
  const today = new Date(2026, 11, 17);

  it('lists due-soon items, flags reminders that need action, and hides automatic overdue ones', () => {
    const bills = upcomingBills(
      [
        item({ note: 'PG&E', auto_add: false, next_date: '2026-12-15' }), // overdue reminder
        item({ note: 'Rent', next_date: '2027-01-01' }), // 15 days: beyond horizon
        item({ note: 'Netflix', next_date: '2026-12-19' }), // automatic, soon
        item({ note: 'Water', auto_add: false, next_date: '2026-12-25', remind_days: 3 }), // later
        item({ note: 'Old', next_date: '2026-12-16' }), // automatic and past: already added
        item({ note: 'Ended', next_date: '2026-12-18', end_date: '2026-12-01' }),
      ],
      today,
    );
    expect(bills.map((b) => [b.item.note, b.status, b.needsAction])).toEqual([
      ['PG&E', 'overdue', true],
      ['Netflix', 'soon', false],
      ['Water', 'later', false],
    ]);
  });
});

describe('monthlyEquivalent', () => {
  it('converts weekly and yearly amounts', () => {
    expect(monthlyEquivalent({ amount: 12, frequency: 'weekly' })).toBe(52);
    expect(monthlyEquivalent({ amount: 120, frequency: 'yearly' })).toBe(10);
  });
});
