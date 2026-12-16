import { describe, expect, it } from 'vitest';
import type { Budget, Category, Expense } from '../types';
import { biggestOneOffs, budgetRecord, monthlyTotals, upToDateOfYear } from './stats';

const categories: Category[] = ['food', 'fun'].map((id) => ({
  id,
  name: id,
  color: 'mint',
  icon: 'tag',
  created_at: '',
}));
let n = 0;
const exp = (category_id: string | null, amount: number, spent_on: string): Expense => ({
  id: String(n++),
  category_id,
  amount,
  spent_on,
  currency: 'USD',
  payment_method_id: null,
  note: null,
  created_at: '',
});

describe('monthlyTotals', () => {
  it('sums each month without floating-point drift and ignores other years', () => {
    const totals = monthlyTotals(2026, [
      exp('food', 0.1, '2026-01-05'),
      exp('food', 0.2, '2026-01-20'),
      exp('food', 50, '2026-12-31'),
      exp('food', 999, '2025-12-31'),
    ]);
    expect(totals).toHaveLength(12);
    expect(totals[0]).toEqual({ month: 0, key: '2026-01', total: 0.3 });
    expect(totals[11].total).toBe(50);
    expect(totals[5].total).toBe(0);
  });
});

describe('upToDateOfYear', () => {
  it('keeps expenses on or before the same month and day', () => {
    const list = [exp('food', 1, '2025-03-01'), exp('food', 1, '2025-12-15'), exp('food', 1, '2025-12-16')];
    expect(upToDateOfYear(list, '12-15').map((e) => e.spent_on)).toEqual(['2025-03-01', '2025-12-15']);
  });
});

describe('budgetRecord', () => {
  const budgets: Budget[] = [
    { id: 'a', category_id: 'food', month: '2026-01-01', amount: 100 },
    { id: 'b', category_id: 'food', month: '2026-02-01', amount: 100 },
    { id: 'c', category_id: 'food', month: '2026-03-01', amount: 100 },
    { id: 'd', category_id: 'fun', month: '2026-01-01', amount: 50 },
  ];
  const expenses = [
    exp('food', 100, '2026-01-10'), // exactly on budget: kept
    exp('food', 120, '2026-02-10'), // over
    exp('fun', 10, '2026-01-02'),
  ];

  it('counts months kept within budget, ignoring months after the cut-off', () => {
    const rows = budgetRecord(expenses, categories, budgets, 1); // Jan–Feb only
    expect(rows.find((r) => r.name === 'food')).toMatchObject({ months: 2, kept: 1 });
    expect(rows.find((r) => r.name === 'fun')).toMatchObject({ months: 1, kept: 1 });
  });

  it('lists the categories with the worst record first', () => {
    expect(budgetRecord(expenses, categories, budgets, 11).map((r) => r.name)).toEqual(['food', 'fun']);
  });
});

describe('biggestOneOffs', () => {
  it('leaves out payments that repeat in 3+ months and keeps the largest one-offs', () => {
    const list = [
      exp('food', 1850, '2026-01-01'),
      exp('food', 1850, '2026-02-01'),
      exp('food', 1850, '2026-03-01'), // same category/amount/note in 3 months: recurring
      exp('fun', 900, '2026-07-12'),
      exp('fun', 15.99, '2026-01-07'),
      exp('fun', 15.99, '2026-02-07'), // only 2 months: still counts as one-off
      exp('food', 40, '2026-05-05'),
    ];
    expect(biggestOneOffs(list, 3).map((e) => e.amount)).toEqual([900, 40, 15.99]);
  });
});
