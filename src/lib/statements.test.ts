import { describe, expect, it } from 'vitest';
import type { Expense, PaymentMethod } from '../types';
import {
  closingDate,
  daysBetween,
  previousStatementPeriod,
  statementPeriodFor,
  totalFor,
  totalsByMethod,
} from './statements';

describe('statement periods', () => {
  it('runs from the day after one closing date to the next', () => {
    // Closes on the 20th; Dec 15 is in the Nov 21 – Dec 20 statement.
    expect(statementPeriodFor(20, new Date(2026, 11, 15))).toEqual({
      start: '2026-11-21',
      end: '2026-12-20',
    });
    // The closing day itself belongs to the statement that closes that day.
    expect(statementPeriodFor(20, new Date(2026, 11, 20))).toEqual({
      start: '2026-11-21',
      end: '2026-12-20',
    });
    // The day after starts the next statement, crossing into the new year.
    expect(statementPeriodFor(20, new Date(2026, 11, 21))).toEqual({
      start: '2026-12-21',
      end: '2027-01-20',
    });
  });

  it('uses the last day of short months when the closing day does not exist', () => {
    expect(closingDate(2026, 1, 31)).toEqual(new Date(2026, 1, 28)); // Feb 2026
    expect(closingDate(2028, 1, 30)).toEqual(new Date(2028, 1, 29)); // leap year
    expect(statementPeriodFor(31, new Date(2026, 2, 10))).toEqual({ start: '2026-03-01', end: '2026-03-31' });
    expect(statementPeriodFor(30, new Date(2026, 2, 1))).toEqual({ start: '2026-03-01', end: '2026-03-30' });
  });

  it('finds the previous statement', () => {
    expect(previousStatementPeriod(20, new Date(2026, 11, 15))).toEqual({
      start: '2026-10-21',
      end: '2026-11-20',
    });
    expect(statementPeriodFor(1, new Date(2026, 0, 1))).toEqual({ start: '2025-12-02', end: '2026-01-01' });
    expect(previousStatementPeriod(1, new Date(2026, 0, 1))).toEqual({
      start: '2025-11-02',
      end: '2025-12-01',
    });
  });

  it('counts days until a date', () => {
    expect(daysBetween(new Date(2026, 11, 15, 22), new Date(2026, 11, 20))).toBe(5);
    expect(daysBetween(new Date(2026, 11, 20), new Date(2026, 11, 20))).toBe(0);
  });
});

const method = (id: string, name: string): PaymentMethod => ({
  id,
  name,
  kind: 'credit_card',
  last4: null,
  color: 'sky',
  statement_day: 20,
  created_at: '',
});
let n = 0;
const exp = (payment_method_id: string | null, amount: number, spent_on: string): Expense => ({
  id: String(n++),
  category_id: null,
  payment_method_id,
  amount,
  spent_on,
  currency: 'USD',
  note: null,
  created_at: '',
});

describe('totals by payment method', () => {
  const methods = [method('chase', 'Chase'), method('amex', 'Amex')];
  const list = [
    exp('chase', 0.1, '2026-11-21'),
    exp('chase', 0.2, '2026-12-20'),
    exp('chase', 99, '2026-12-21'), // next statement
    exp('amex', 50, '2026-12-01'),
    exp(null, 10, '2026-12-02'),
    exp('deleted-card', 5, '2026-12-03'),
  ];

  it('sums one card within a statement period', () => {
    expect(totalFor(list, 'chase', { start: '2026-11-21', end: '2026-12-20' })).toBe(0.3);
  });

  it('groups spending by method, with unknown methods as "Not set"', () => {
    const rows = totalsByMethod(list, methods);
    expect(rows.map((r) => [r.method?.name ?? 'Not set', r.total, r.count])).toEqual([
      ['Chase', 99.3, 3],
      ['Amex', 50, 1],
      ['Not set', 15, 2],
    ]);
  });
});
