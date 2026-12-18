import Papa from 'papaparse';
import type { Category, Expense } from '../types';
import { MAX_NOTE_LENGTH } from './validation';

/**
 * Turning a bank or card statement export (CSV) into expenses.
 * Everything here is pure, so it is unit-tested without a browser or a database.
 */

export const MAX_IMPORT_ROWS = 5000;

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

/** Parse CSV text. The first non-empty row is treated as the header row. */
export function parseCsv(text: string): ParsedCsv {
  const result = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' });
  const [headers = [], ...rows] = result.data.map((r) => r.map((c) => (c ?? '').trim()));
  return { headers, rows: rows.filter((r) => r.some((c) => c !== '')) };
}

// ---------- Columns ----------

export interface ColumnMapping {
  date: number;
  description: number;
  /** Single signed amount column, or -1 when the file uses separate debit/credit columns. */
  amount: number;
  debit: number;
  credit: number;
  /** The bank's own category column, if any (-1 if none). */
  category: number;
}

const find = (headers: string[], patterns: RegExp[], exclude: number[] = []) => {
  for (const p of patterns) {
    const i = headers.findIndex((h, idx) => !exclude.includes(idx) && p.test(h.trim().toLowerCase()));
    if (i !== -1) return i;
  }
  return -1;
};

/** Guess which column is which from the header names used by common US banks and card issuers. */
export function detectColumns(headers: string[]): ColumnMapping {
  const date = find(headers, [
    /^(transaction|trans\.?|txn) ?date$/,
    /^date$/,
    /^posted date$/,
    /^post(ing)? date$/,
    /date/,
  ]);
  const description = find(
    headers,
    [
      /^description$/,
      /^merchant( name)?$/,
      /^payee$/,
      /^name$/,
      /^details$/,
      /^memo$/,
      /description|merchant|payee/,
    ],
    [date],
  );
  const debit = find(headers, [/^debit( amount)?$/, /^withdrawals?$/, /^charges?$/, /^money out$/]);
  const credit = find(headers, [/^credit( amount)?$/, /^deposits?$/, /^payments?$/, /^money in$/]);
  const amount = debit !== -1 && credit !== -1 ? -1 : find(headers, [/^amount$/, /amount/]);
  const category = find(headers, [/^category$/, /category/]);
  return { date, description, amount, debit, credit, category };
}

// ---------- Values ----------

/** "$1,234.56", "-12.30", "(12.30)", "12.30-" -> number. Returns null when not a number. */
export function parseMoney(raw: string): number | null {
  let s = raw.trim().replace(/[$,\s]/g, '');
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith('-')) {
    negative = !negative;
    s = s.slice(0, -1);
  }
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const value = Math.round(Number(s) * 100) / 100;
  return negative ? -value : value;
}

export type DateFormat = 'MDY' | 'DMY' | 'YMD';

/** Look at the date column and pick the format that parses every value (US month/day first when ambiguous). */
export function detectDateFormat(values: string[]): DateFormat {
  const sample = values.filter(Boolean).slice(0, 200);
  for (const format of ['YMD', 'MDY', 'DMY'] as const) {
    if (sample.length && sample.every((v) => parseDate(v, format) !== null)) return format;
  }
  return 'MDY';
}

/** Parse a date in the given order into "YYYY-MM-DD", or null if it isn't a real date. */
export function parseDate(raw: string, format: DateFormat): string | null {
  const parts = raw
    .trim()
    .split(/[\s T]/)[0]
    .split(/[/.-]/);
  if (parts.length !== 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  let [y, m, d] =
    format === 'YMD'
      ? parts
      : format === 'MDY'
        ? [parts[2], parts[0], parts[1]]
        : [parts[2], parts[1], parts[0]];
  if (format === 'YMD' && y.length !== 4) return null;
  if (y.length === 2) y = `20${y}`;
  if (y.length !== 4) return null;
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

// ---------- Rows ----------

export interface ImportOptions {
  dateFormat: DateFormat;
  /** With a single amount column: are purchases shown as negative (Chase) or positive (Amex)? */
  purchasesAre: 'negative' | 'positive';
}

export interface ImportRow {
  /** Line number in the file (header is line 1). */
  line: number;
  date: string | null;
  /** Purchase amount, always positive; null when the amount couldn't be read. */
  amount: number | null;
  description: string;
  bankCategory: string;
  /** "expense" for purchases; "credit" for payments, refunds and other money coming back. */
  kind: 'expense' | 'credit';
  error: string | null;
}

/** For a single amount column, purchases usually make up most rows, so the majority sign is the purchase sign. */
export function detectPurchaseSign(rows: string[][], amountCol: number): 'negative' | 'positive' {
  let neg = 0;
  let pos = 0;
  for (const r of rows) {
    const v = parseMoney(r[amountCol] ?? '');
    if (v === null || v === 0) continue;
    if (v < 0) neg++;
    else pos++;
  }
  return neg > pos ? 'negative' : 'positive';
}

export function buildRows(csv: ParsedCsv, map: ColumnMapping, options: ImportOptions): ImportRow[] {
  return csv.rows.slice(0, MAX_IMPORT_ROWS).map((r, i) => {
    const cell = (idx: number) => (idx >= 0 ? (r[idx] ?? '') : '');
    const date = parseDate(cell(map.date), options.dateFormat);
    let amount: number | null = null;
    let kind: ImportRow['kind'] = 'expense';

    if (map.amount >= 0) {
      const v = parseMoney(cell(map.amount));
      if (v !== null && v !== 0) {
        const isPurchase = options.purchasesAre === 'negative' ? v < 0 : v > 0;
        kind = isPurchase ? 'expense' : 'credit';
        amount = Math.abs(v);
      }
    } else {
      const debit = parseMoney(cell(map.debit));
      const credit = parseMoney(cell(map.credit));
      if (debit) {
        amount = Math.abs(debit);
      } else if (credit) {
        amount = Math.abs(credit);
        kind = 'credit';
      }
    }

    const description = cell(map.description).replace(/\s+/g, ' ').slice(0, MAX_NOTE_LENGTH);
    const error = !date ? 'Unreadable date' : amount === null ? 'No amount' : null;
    return { line: i + 2, date, amount, description, bankCategory: cell(map.category), kind, error };
  });
}

// ---------- Categories ----------

/** Bank category names -> this app's starter category names. */
const BANK_CATEGORY_MAP: [RegExp, string][] = [
  [/groceri|supermarket/, 'Groceries'],
  [/food|drink|dining|restaurant/, 'Food & Dining'],
  [/gas|fuel|automotive|transport|parking|transit/, 'Transport'],
  [/bill|utilit|phone|internet|insurance/, 'Bills & Utilities'],
  [/shopping|merchandise|retail/, 'Shopping'],
  [/entertain|recreation/, 'Entertainment'],
  [/health|wellness|medical|pharmac|personal care/, 'Health'],
  [/travel|airline|lodging|hotel/, 'Travel'],
  [/home|rent|mortgage/, 'Housing'],
];

/** Merchant keywords -> starter category names, for files without a category column. */
const MERCHANT_RULES: [RegExp, string][] = [
  [
    /safeway|trader joe|whole foods|costco|kroger|aldi|sprouts|grocery|market\b|walmart grocery|instacart|99 ranch|patel brothers/,
    'Groceries',
  ],
  [
    /uber|lyft|shell|chevron|arco|exxon|76 |valero|caltrain|bart|clipper|parking|fastrak|tesla supercharger/,
    'Transport',
  ],
  [
    /netflix|spotify|hulu|disney|hbo|youtube|apple\.com\/bill|steam|amc|cinemark|ticketmaster/,
    'Entertainment',
  ],
  [
    /pg&e|pge|comcast|xfinity|verizon|at&t|t-mobile|utilit|water|insurance|geico|state farm/,
    'Bills & Utilities',
  ],
  [
    /doordash|ubereats|uber eats|grubhub|starbucks|coffee|cafe|restaurant|pizza|chipotle|mcdonald|taco|sushi|bar & grill/,
    'Food & Dining',
  ],
  [/amazon|amzn|target|best buy|ikea|macy|nordstrom|etsy|ebay/, 'Shopping'],
  [/cvs|walgreens|pharmacy|kaiser|dental|clinic|hospital|gym|fitness/, 'Health'],
  [
    /airline|airlines|united|delta|alaska air|southwest|jetblue|hotel|marriott|hilton|airbnb|expedia|booking\.com/,
    'Travel',
  ],
  [/rent|apartment|property|mortgage|hoa/, 'Housing'],
];

/**
 * Suggest a category id: the bank's own category if it matches one of yours, then a mapping of
 * common bank category names, then merchant keywords in the description. "" when unsure.
 */
export function guessCategory(
  row: Pick<ImportRow, 'description' | 'bankCategory'>,
  categories: Category[],
): string {
  const byName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
  const bank = row.bankCategory.trim().toLowerCase();
  if (bank) {
    if (byName.has(bank)) return byName.get(bank)!;
    for (const [pattern, name] of BANK_CATEGORY_MAP) {
      if (pattern.test(bank) && byName.has(name.toLowerCase())) return byName.get(name.toLowerCase())!;
    }
  }
  const desc = row.description.toLowerCase();
  for (const [pattern, name] of MERCHANT_RULES) {
    if (pattern.test(desc) && byName.has(name.toLowerCase())) return byName.get(name.toLowerCase())!;
  }
  return '';
}

// ---------- Duplicates ----------

/**
 * Mark rows that look like expenses you already have: same date and same amount.
 * Matching is one-to-one, so two identical $5 coffees in the file only match two existing ones.
 */
export function findDuplicates(
  rows: ImportRow[],
  existing: Pick<Expense, 'spent_on' | 'amount'>[],
): Set<number> {
  const pool = new Map<string, number>();
  for (const e of existing) {
    const key = `${e.spent_on}|${Math.round(e.amount * 100)}`;
    pool.set(key, (pool.get(key) ?? 0) + 1);
  }
  const dupes = new Set<number>();
  for (const r of rows) {
    if (!r.date || r.amount === null) continue;
    const key = `${r.date}|${Math.round(r.amount * 100)}`;
    const left = pool.get(key) ?? 0;
    if (left > 0) {
      dupes.add(r.line);
      pool.set(key, left - 1);
    }
  }
  return dupes;
}
