import { Download, FileText, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { displayNameOf, useAuth } from '../auth/useAuth';
import { CategoryIcon } from '../components/CategoryIcon';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { paymentMethodLabel } from '../config/paymentMethods';
import { useCategories, usePaymentMethods, useRangeExpenses } from '../hooks/queries';
import { useNow } from '../hooks/useNow';
import { addMonths, monthRange, parseISODate, toISODate } from '../lib/dates';
import { downloadText, expensesToCsv } from '../lib/exportCsv';
import { formatCurrency } from '../lib/format';
import { totalsByMethod } from '../lib/statements';
import { summarizeMonth, totalsByMonthKey } from '../lib/stats';

type Preset = 'this-month' | 'last-month' | 'this-year' | 'last-year' | 'custom';

const longDate = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(
    parseISODate(iso),
  );
const monthLabel = (key: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
    new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1),
  );

function presetRange(preset: Preset, now: Date): { start: string; end: string } | null {
  const y = now.getFullYear();
  switch (preset) {
    case 'this-month':
      return monthRange(now);
    case 'last-month':
      return monthRange(addMonths(now, -1));
    case 'this-year':
      return { start: `${y}-01-01`, end: toISODate(now) };
    case 'last-year':
      return { start: `${y - 1}-01-01`, end: `${y - 1}-12-31` };
    default:
      return null;
  }
}

/** Simple table used for every section of the report. */
function ReportTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-border text-text-muted border-b text-left text-xs">
          {head.map((h, i) => (
            <th key={h} className={`py-2 font-medium ${i >= head.length - 2 ? 'text-right' : ''}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-border border-b last:border-0 print:break-inside-avoid">
            {r.map((c, j) => (
              <td key={j} className={`py-2 ${j >= r.length - 2 ? 'text-right tabular-nums' : ''}`}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ReportsPage() {
  const now = useNow();
  const { user } = useAuth();
  const [preset, setPreset] = useState<Preset>('this-month');
  const [from, setFrom] = useState(() => monthRange(now).start);
  const [to, setTo] = useState(() => toISODate(now));
  const [methodId, setMethodId] = useState('');

  const range =
    preset === 'custom'
      ? from && to && from <= to
        ? { start: from, end: to }
        : null
      : presetRange(preset, now);
  const expenses = useRangeExpenses(range);
  const categories = useCategories();
  const methods = usePaymentMethods();
  const cats = useMemo(() => categories.data ?? [], [categories.data]);
  const pms = useMemo(() => methods.data ?? [], [methods.data]);

  const list = useMemo(
    () => (expenses.data ?? []).filter((e) => !methodId || e.payment_method_id === methodId),
    [expenses.data, methodId],
  );
  // Only the category totals are used here, so the month passed in doesn't matter.
  const summary = summarizeMonth(now, list, cats);
  const months = totalsByMonthKey(list);
  const byMethod = totalsByMethod(list, pms);
  const catById = new Map(cats.map((c) => [c.id, c]));
  const pmById = new Map(pms.map((m) => [m.id, m]));
  const method = methodId ? pmById.get(methodId) : undefined;
  const loading = expenses.isPending || categories.isPending;
  const sorted = [...list].sort((a, b) => a.spent_on.localeCompare(b.spent_on));

  const periodText = range ? `${longDate(range.start)} – ${longDate(range.end)}` : '';
  const fileBase = range
    ? `expenses-${range.start}-to-${range.end}${method ? `-${method.name}` : ''}`
    : 'expenses';

  return (
    <div className="flex flex-col gap-6">
      <div className="print:hidden">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Reports & exports</h1>
        <p className="text-text-muted mt-1 text-sm">
          Pick a period, then download a spreadsheet or print a summary (choose "Save as PDF" in the print
          window).
        </p>
      </div>

      <Card className="print:hidden">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Select label="Period" value={preset} onChange={(e) => setPreset(e.target.value as Preset)}>
            <option value="this-month">This month</option>
            <option value="last-month">Last month</option>
            <option value="this-year">This year so far</option>
            <option value="last-year">Last year</option>
            <option value="custom">Custom dates</option>
          </Select>
          {preset === 'custom' && (
            <>
              <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              <Input
                label="To"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                error={from && to && from > to ? 'Must be after "From".' : null}
              />
            </>
          )}
          {pms.length > 0 && (
            <Select label="Paid with" value={methodId} onChange={(e) => setMethodId(e.target.value)}>
              <option value="">All cards and accounts</option>
              {pms.map((m) => (
                <option key={m.id} value={m.id}>
                  {paymentMethodLabel(m)}
                </option>
              ))}
            </Select>
          )}
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button
            onClick={() => downloadText(`${fileBase}.csv`, expensesToCsv(list, cats, pms))}
            disabled={!range || loading || list.length === 0}
          >
            <Download className="size-4" />
            Download CSV ({list.length})
          </Button>
          <Button
            variant="secondary"
            onClick={() => window.print()}
            disabled={!range || loading || list.length === 0}
          >
            <Printer className="size-4" />
            Print or save as PDF
          </Button>
        </div>
        <p className="text-text-muted mt-3 text-xs">The CSV opens in Excel, Numbers and Google Sheets.</p>
      </Card>

      {expenses.error && <ErrorState message={expenses.error.message} />}

      {/* The report itself: this is what prints. */}
      <Card className="print:border-0 print:p-0 print:shadow-none">
        <header className="border-border flex flex-wrap items-start justify-between gap-2 border-b pb-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Expense report</h2>
            <p className="text-text-muted mt-0.5 text-sm">
              {periodText}
              {method && <> · {paymentMethodLabel(method)}</>}
            </p>
          </div>
          <p className="text-text-muted text-right text-xs">
            {displayNameOf(user)}
            <br />
            Generated {longDate(toISODate(now))}
          </p>
        </header>

        {!range ? (
          <p className="text-text-muted py-8 text-center text-sm">Choose a valid date range.</p>
        ) : loading ? (
          <div className="mt-4 flex flex-col gap-3">
            <Skeleton className="h-16" />
            <Skeleton className="h-40" />
          </div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No expenses in this period"
            message="Pick another period or card."
          />
        ) : (
          <div className="mt-5 flex flex-col gap-8">
            <section aria-label="Totals" className="grid grid-cols-3 gap-4">
              {[
                ['Total spent', formatCurrency(summary.total)],
                ['Expenses', String(summary.count)],
                [
                  months.length > 1 ? 'Average per month' : 'Average per expense',
                  formatCurrency(
                    months.length > 1 ? summary.total / months.length : summary.total / summary.count,
                  ),
                ],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="bg-surface-muted print:border-border rounded-xl px-4 py-3 print:border print:bg-transparent"
                >
                  <p className="text-text-muted text-xs">{label}</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
                </div>
              ))}
            </section>

            <section className="print:break-inside-avoid">
              <h3 className="mb-2 font-semibold print:break-after-avoid">By category</h3>
              <ReportTable
                head={['Category', 'Expenses', 'Share', 'Amount']}
                rows={summary.byCategory.map((c) => [
                  c.name,
                  c.count,
                  `${Math.round(c.share * 100)}%`,
                  formatCurrency(c.total),
                ])}
              />
            </section>

            {months.length > 1 && (
              <section className="print:break-inside-avoid">
                <h3 className="mb-2 font-semibold print:break-after-avoid">By month</h3>
                <ReportTable
                  head={['Month', 'Expenses', 'Amount']}
                  rows={months.map((m) => [monthLabel(m.key), m.count, formatCurrency(m.total)])}
                />
              </section>
            )}

            {pms.length > 0 && !methodId && (
              <section className="print:break-inside-avoid">
                <h3 className="mb-2 font-semibold print:break-after-avoid">By payment method</h3>
                <ReportTable
                  head={['Paid with', 'Expenses', 'Share', 'Amount']}
                  rows={byMethod.map((r) => [
                    r.method ? paymentMethodLabel(r.method) : 'Not set',
                    r.count,
                    `${Math.round(r.share * 100)}%`,
                    formatCurrency(r.total),
                  ])}
                />
              </section>
            )}

            <section>
              <h3 className="mb-2 font-semibold print:break-after-avoid">All expenses</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-border text-text-muted border-b text-left text-xs">
                    <th className="py-2 font-medium">Date</th>
                    <th className="py-2 font-medium">Description</th>
                    <th className="py-2 font-medium">Category</th>
                    <th className="hidden py-2 font-medium sm:table-cell print:table-cell">Paid with</th>
                    <th className="py-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((e) => {
                    const c = e.category_id ? catById.get(e.category_id) : undefined;
                    const m = e.payment_method_id ? pmById.get(e.payment_method_id) : undefined;
                    return (
                      <tr
                        key={e.id}
                        className="border-border border-b last:border-0 print:break-inside-avoid"
                      >
                        <td className="py-2 whitespace-nowrap tabular-nums">{longDate(e.spent_on)}</td>
                        <td className="max-w-56 truncate py-2 pr-2">{e.note || '—'}</td>
                        <td className="py-2 pr-2">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="print:hidden">
                              <CategoryIcon icon={c?.icon} color={c?.color} size="xs" />
                            </span>
                            {c?.name ?? 'Uncategorized'}
                          </span>
                        </td>
                        <td className="text-text-muted hidden py-2 pr-2 sm:table-cell print:table-cell">
                          {m ? paymentMethodLabel(m) : '—'}
                        </td>
                        <td className="py-2 text-right whitespace-nowrap tabular-nums">
                          {formatCurrency(e.amount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-border border-t-2 font-semibold">
                    <td className="py-2" colSpan={3}>
                      Total
                    </td>
                    <td className="hidden sm:table-cell print:table-cell" />
                    <td className="py-2 text-right tabular-nums">{formatCurrency(summary.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </section>
          </div>
        )}
      </Card>
    </div>
  );
}
