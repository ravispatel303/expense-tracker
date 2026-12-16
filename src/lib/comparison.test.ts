import { describe, expect, it } from 'vitest';
import type { Category, Expense } from '../types';
import { compareCategories, summarizeMonth, upToDayOfMonth } from './stats';

const categories: Category[] = ['food', 'rent', 'fun'].map((id) => ({
  id,
  name: id,
  color: 'mint',
  icon: 'tag',
  created_at: '',
}));
const exp = (category_id: string | null, amount: number, spent_on: string): Expense => ({
  id: `${category_id}-${spent_on}-${amount}`,
  category_id,
  amount,
  spent_on,
  currency: 'USD',
  payment_method_id: null,
  note: null,
  created_at: '',
});

describe('upToDayOfMonth', () => {
  it('keeps expenses on or before the given day', () => {
    const list = [exp('food', 1, '2026-11-02'), exp('food', 1, '2026-11-03'), exp('food', 1, '2026-11-04')];
    expect(upToDayOfMonth(list, 3).map((e) => e.spent_on)).toEqual(['2026-11-02', '2026-11-03']);
  });
});

describe('compareCategories', () => {
  const nov = summarizeMonth(
    new Date(2026, 10, 1),
    [exp('rent', 1850, '2026-11-01'), exp('food', 200, '2026-11-05'), exp('fun', 40, '2026-11-09')],
    categories,
  ).byCategory;
  const dec = summarizeMonth(
    new Date(2026, 11, 1),
    [exp('rent', 1850, '2026-12-01'), exp('food', 245.5, '2026-12-02'), exp(null, 12, '2026-12-03')],
    categories,
  ).byCategory;
  const rows = compareCategories(dec, nov);

  it('includes categories from either month, biggest first', () => {
    expect(rows.map((r) => r.name)).toEqual(['rent', 'food', 'fun', 'Uncategorized']);
  });

  it('computes the change for each category', () => {
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    expect(byName.rent).toMatchObject({ current: 1850, previous: 1850, change: 0 });
    expect(byName.food).toMatchObject({ current: 245.5, previous: 200, change: 45.5 });
    expect(byName.fun).toMatchObject({ current: 0, previous: 40, change: -40 });
    expect(byName.Uncategorized).toMatchObject({ current: 12, previous: 0, change: 12 });
  });
});
