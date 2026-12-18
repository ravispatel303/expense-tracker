import type { Category, Expense, PaymentMethod } from '../types';

/**
 * Spreadsheet-safe CSV export.
 *
 * Text that starts with = + - @ (or a tab/carriage return) is prefixed with an apostrophe so
 * Excel and Google Sheets show it as text instead of running it as a formula ("CSV injection").
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  let s = value;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  // BOM so Excel opens UTF-8 (e.g. "Café") correctly; CRLF line endings per RFC 4180.
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Expenses as CSV, oldest first: Date, Description, Category, Paid with, Amount, Currency. */
export function expensesToCsv(expenses: Expense[], categories: Category[], methods: PaymentMethod[]): string {
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const pm = new Map(methods.map((m) => [m.id, m.last4 ? `${m.name} (${m.last4})` : m.name]));
  const sorted = [...expenses].sort(
    (a, b) => a.spent_on.localeCompare(b.spent_on) || a.created_at.localeCompare(b.created_at),
  );
  return toCsv([
    ['Date', 'Description', 'Category', 'Paid with', 'Amount', 'Currency'],
    ...sorted.map((e) => [
      e.spent_on,
      e.note ?? '',
      (e.category_id && cat.get(e.category_id)) || 'Uncategorized',
      (e.payment_method_id && pm.get(e.payment_method_id)) || '',
      e.amount.toFixed(2),
      e.currency,
    ]),
  ]);
}

/** Save text as a file in the browser. */
export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
