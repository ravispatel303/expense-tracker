import { describe, expect, it } from 'vitest';
import type { Category, Expense, PaymentMethod } from '../types';
import { csvCell, expensesToCsv } from './exportCsv';
import { totalsByMonthKey } from './stats';

describe('csvCell', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('Shell, San Jose')).toBe('"Shell, San Jose"');
    expect(csvCell('6" sub')).toBe('"6"" sub"');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
  });

  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("http://evil")')).toBe('"\'=HYPERLINK(""http://evil"")"');
    expect(csvCell('+1 refund')).toBe("'+1 refund");
    expect(csvCell('@sum')).toBe("'@sum");
  });

  it('leaves numbers alone', () => {
    expect(csvCell(-12.5)).toBe('-12.5');
  });
});

describe('expensesToCsv', () => {
  const categories: Category[] = [{ id: 'g', name: 'Groceries', color: 'mint', icon: 'tag', created_at: '' }];
  const methods: PaymentMethod[] = [
    {
      id: 'c',
      name: 'Chase',
      kind: 'credit_card',
      last4: '1234',
      color: 'sky',
      statement_day: 20,
      created_at: '',
    },
  ];
  const exp = (id: string, spent_on: string, amount: number, extra: Partial<Expense> = {}): Expense => ({
    id,
    spent_on,
    amount,
    category_id: null,
    payment_method_id: null,
    currency: 'USD',
    note: null,
    created_at: '',
    ...extra,
  });

  it('writes a header and one row per expense, oldest first', () => {
    const csv = expensesToCsv(
      [
        exp('2', '2026-12-02', 5, { note: 'Coffee, large' }),
        exp('1', '2026-12-01', 86.4, { category_id: 'g', payment_method_id: 'c', note: "Trader Joe's" }),
      ],
      categories,
      methods,
    );
    expect(csv.split('\r\n')).toEqual([
      '\uFEFFDate,Description,Category,Paid with,Amount,Currency',
      "2026-12-01,Trader Joe's,Groceries,Chase (1234),86.40,USD",
      '2026-12-02,"Coffee, large",Uncategorized,,5.00,USD',
      '',
    ]);
  });
});

describe('totalsByMonthKey', () => {
  it('groups across years in order', () => {
    const e = (spent_on: string, amount: number) => ({ spent_on, amount }) as Expense;
    expect(totalsByMonthKey([e('2027-01-03', 1), e('2026-12-01', 0.1), e('2026-12-31', 0.2)])).toEqual([
      { key: '2026-12', total: 0.3, count: 2 },
      { key: '2027-01', total: 1, count: 1 },
    ]);
  });
});
