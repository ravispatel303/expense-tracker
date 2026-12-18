import { describe, expect, it } from 'vitest';
import type { Category } from '../types';
import {
  buildRows,
  detectColumns,
  detectDateFormat,
  detectPurchaseSign,
  findDuplicates,
  guessCategory,
  parseCsv,
  parseDate,
  parseMoney,
} from './csvImport';

// Shaped like a Chase credit card export: purchases negative, payments positive.
const CHASE = `\uFEFFTransaction Date,Post Date,Description,Category,Type,Amount,Memo
12/14/2026,12/15/2026,TRADER JOE'S #123,Groceries,Sale,-86.40,
12/13/2026,12/14/2026,"SHELL OIL 5744, SAN JOSE",Gas,Sale,-45.00,
12/12/2026,12/13/2026,NETFLIX.COM,Entertainment,Sale,-15.99,
12/10/2026,12/10/2026,AUTOMATIC PAYMENT - THANK,,Payment,1250.00,
12/09/2026,12/10/2026,AMAZON MKTPL,Shopping,Return,23.50,
`;

// Shaped like an Amex export: charges positive, payments negative.
const AMEX = `Date,Description,Amount
2026-12-01,STARBUCKS STORE 123,6.25
2026-12-02,ONLINE PAYMENT - THANK YOU,-500.00
2026-12-03,WHOLE FOODS MARKET,54.30
`;

// Bank account export with separate debit and credit columns.
const BANK = `Posting Date,Description,Debit,Credit,Balance
01/12/2026,PG&E WEB ONLINE,120.35,,5000.00
02/12/2026,PAYROLL,,4200.00,9200.00
`;

const categories: Category[] = [
  'Groceries',
  'Transport',
  'Entertainment',
  'Shopping',
  'Food & Dining',
  'Bills & Utilities',
].map((name, i) => ({ id: `c${i}`, name, color: 'mint', icon: 'tag', created_at: '' }));

describe('parseCsv', () => {
  it('handles a byte-order mark, quoted commas and blank lines', () => {
    const csv = parseCsv(CHASE);
    expect(csv.headers[0]).toBe('Transaction Date');
    expect(csv.rows).toHaveLength(5);
    expect(csv.rows[1][2]).toBe('SHELL OIL 5744, SAN JOSE');
  });
});

describe('detectColumns', () => {
  it('finds Chase columns', () => {
    expect(detectColumns(parseCsv(CHASE).headers)).toEqual({
      date: 0,
      description: 2,
      amount: 5,
      debit: -1,
      credit: -1,
      category: 3,
    });
  });

  it('prefers separate debit and credit columns when present', () => {
    const map = detectColumns(parseCsv(BANK).headers);
    expect(map).toMatchObject({ date: 0, description: 1, amount: -1, debit: 2, credit: 3, category: -1 });
  });
});

describe('parseMoney', () => {
  it.each([
    ['$1,234.56', 1234.56],
    ['-12.30', -12.3],
    ['(12.30)', -12.3],
    ['12.30-', -12.3],
    ['+5', 5],
  ])('%s -> %f', (raw, value) => {
    expect(parseMoney(raw)).toBe(value);
  });

  it.each(['', 'abc', '1.2.3'])('rejects %s', (raw) => {
    expect(parseMoney(raw)).toBeNull();
  });
});

describe('dates', () => {
  it('detects US, ISO and day-first formats', () => {
    expect(detectDateFormat(['12/14/2026', '01/02/2026'])).toBe('MDY');
    expect(detectDateFormat(['2026-12-01'])).toBe('YMD');
    expect(detectDateFormat(['25/12/2026', '01/02/2026'])).toBe('DMY');
  });

  it('rejects impossible dates and expands two-digit years', () => {
    expect(parseDate('02/30/2026', 'MDY')).toBeNull();
    expect(parseDate('3/7/26', 'MDY')).toBe('2026-03-07');
    expect(parseDate('2026-12-01 10:30:00', 'YMD')).toBe('2026-12-01');
  });
});

describe('buildRows', () => {
  it('turns Chase rows into positive purchases and flags payments and refunds as credits', () => {
    const csv = parseCsv(CHASE);
    const map = detectColumns(csv.headers);
    expect(detectPurchaseSign(csv.rows, map.amount)).toBe('negative');
    const rows = buildRows(csv, map, { dateFormat: 'MDY', purchasesAre: 'negative' });
    expect(rows.map((r) => [r.date, r.amount, r.kind])).toEqual([
      ['2026-12-14', 86.4, 'expense'],
      ['2026-12-13', 45, 'expense'],
      ['2026-12-12', 15.99, 'expense'],
      ['2026-12-10', 1250, 'credit'],
      ['2026-12-09', 23.5, 'credit'],
    ]);
    expect(rows[0]).toMatchObject({ line: 2, bankCategory: 'Groceries', error: null });
  });

  it('handles Amex (charges positive) and debit/credit bank files', () => {
    const amex = parseCsv(AMEX);
    const amexMap = detectColumns(amex.headers);
    expect(detectPurchaseSign(amex.rows, amexMap.amount)).toBe('positive');
    expect(
      buildRows(amex, amexMap, { dateFormat: 'YMD', purchasesAre: 'positive' }).map((r) => r.kind),
    ).toEqual(['expense', 'credit', 'expense']);

    const bank = parseCsv(BANK);
    const rows = buildRows(bank, detectColumns(bank.headers), {
      dateFormat: 'DMY',
      purchasesAre: 'positive',
    });
    expect(rows.map((r) => [r.date, r.amount, r.kind])).toEqual([
      ['2026-12-01', 120.35, 'expense'],
      ['2026-12-02', 4200, 'credit'],
    ]);
  });

  it('reports rows it cannot read', () => {
    const csv = parseCsv('Date,Description,Amount\nnot a date,Coffee,5\n12/01/2026,Tea,\n');
    const rows = buildRows(csv, detectColumns(csv.headers), { dateFormat: 'MDY', purchasesAre: 'positive' });
    expect(rows.map((r) => r.error)).toEqual(['Unreadable date', 'No amount']);
  });
});

describe('guessCategory', () => {
  it("uses the bank's category, a name mapping, or merchant keywords", () => {
    expect(guessCategory({ description: 'X', bankCategory: 'Groceries' }, categories)).toBe('c0');
    expect(guessCategory({ description: 'X', bankCategory: 'Gas' }, categories)).toBe('c1');
    expect(guessCategory({ description: 'X', bankCategory: 'Food & Drink' }, categories)).toBe('c4');
    expect(guessCategory({ description: 'NETFLIX.COM', bankCategory: '' }, categories)).toBe('c2');
    expect(guessCategory({ description: 'UNKNOWN SHOP 42', bankCategory: '' }, categories)).toBe('');
  });
});

describe('findDuplicates', () => {
  it('matches same date and amount one-to-one', () => {
    const rows = buildRows(
      parseCsv('Date,Description,Amount\n12/01/2026,Coffee,5\n12/01/2026,Coffee,5\n12/02/2026,Tea,4\n'),
      { date: 0, description: 1, amount: 2, debit: -1, credit: -1, category: -1 },
      { dateFormat: 'MDY', purchasesAre: 'positive' },
    );
    const dupes = findDuplicates(rows, [{ spent_on: '2026-12-01', amount: 5 }]);
    expect([...dupes]).toEqual([2]);
  });
});
