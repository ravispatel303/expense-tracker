import { describe, expect, it } from 'vitest';
import type { Category, Expense } from '../types';
import { filterByCategories, foldCategories, rowKey, summarizeMonth } from './stats';

const cat = (id: string): Category => ({ id, name: id, color: 'mint', icon: 'tag', created_at: '' });
const exp = (id: string, category_id: string | null, amount = 10): Expense => ({
  id,
  category_id,
  amount,
  spent_on: '2026-11-05',
  currency: 'USD',
  payment_method_id: null,
  note: null,
  created_at: '',
});

const categories = ['housing', 'food', 'fun'].map(cat);
const expenses = [
  exp('1', 'housing', 1850),
  exp('2', 'food'),
  exp('3', null),
  exp('4', 'deleted-category'),
  exp('5', 'housing', 50),
];

describe('filterByCategories', () => {
  it('keeps only the chosen category', () => {
    expect(filterByCategories(expenses, ['housing'], categories).map((e) => e.id)).toEqual(['1', '5']);
  });

  it('treats no category and deleted categories as Uncategorized (null)', () => {
    expect(filterByCategories(expenses, [null], categories).map((e) => e.id)).toEqual(['3', '4']);
  });

  it('supports several categories at once (the folded "Other" row)', () => {
    expect(filterByCategories(expenses, ['food', null], categories).map((e) => e.id)).toEqual([
      '2',
      '3',
      '4',
    ]);
  });
});

describe('foldCategories', () => {
  it('records which categories the "Other" row contains', () => {
    const rows = summarizeMonth(new Date(2026, 10, 1), expenses, categories).byCategory;
    const folded = foldCategories(rows, 2);
    const other = folded[1];
    expect(rowKey(other)).toBe('__other');
    expect(other.members?.sort()).toEqual(['food', null].sort());
    expect(rowKey(folded[0])).toBe('housing');
  });
});

describe('combining several categories', () => {
  it('adds up the selected categories day by day', () => {
    const picked = filterByCategories(expenses, ['housing', 'food'], categories);
    const daily = summarizeMonth(new Date(2026, 10, 1), picked, categories).daily;
    expect(daily[4].total).toBe(1910); // Nov 5: 1850 + 50 housing + 10 food
  });
});
