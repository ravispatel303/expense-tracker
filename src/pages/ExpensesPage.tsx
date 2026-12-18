import { CalendarDays, Download, Plus, Receipt, Search, Upload, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ExpenseRow } from '../components/expenses/ExpenseRow';
import { useExpenseDialog } from '../components/expenses/useExpenseDialog';
import { MonthPicker } from '../components/MonthPicker';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/EmptyState';
import { fieldClass } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { paymentMethodLabel } from '../config/paymentMethods';
import { useCategories, useMonthExpenses, usePaymentMethods, useRangeExpenses } from '../hooks/queries';
import { useMonthParam } from '../hooks/useMonthParam';
import { formatDayHeading, monthRange, parseISODate } from '../lib/dates';
import { formatCurrency } from '../lib/format';
import { groupByDay, roundMoney } from '../lib/stats';

const UNCATEGORIZED = '__none';
const NO_METHOD = '__none';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const shortDay = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(
    parseISODate(iso),
  );

const formatLongDay = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(
    parseISODate(iso),
  );

export function ExpensesPage() {
  const dialog = useExpenseDialog();
  const [month, setMonth] = useMonthParam();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  // Links can preselect a category (?category=), a payment method (?pm=), a single day (?day=),
  // or a date range such as a card statement (?from=&to=).
  const [categoryFilter, setCategoryFilter] = useState(() => params.get('category') ?? '');
  const [methodFilter, setMethodFilter] = useState(() => params.get('pm') ?? '');
  const from = params.get('from');
  const to = params.get('to');
  const period =
    from && to && ISO_DATE.test(from) && ISO_DATE.test(to) && from <= to ? { start: from, end: to } : null;
  const clearPeriod = () =>
    setParams(
      (p) => {
        const copy = new URLSearchParams(p);
        copy.delete('from');
        copy.delete('to');
        return copy;
      },
      { replace: true },
    );
  const range = monthRange(month);
  const rawDay = params.get('day');
  const day =
    !period && rawDay && /^\d{4}-\d{2}-\d{2}$/.test(rawDay) && rawDay >= range.start && rawDay <= range.end
      ? rawDay
      : null;
  const clearDay = () =>
    setParams(
      (p) => {
        const copy = new URLSearchParams(p);
        copy.delete('day');
        return copy;
      },
      { replace: true },
    );

  const categories = useCategories();
  const monthExpenses = useMonthExpenses(month);
  const periodExpenses = useRangeExpenses(period);
  const expenses = period ? periodExpenses : monthExpenses;
  const methods = usePaymentMethods();
  const methodById = useMemo(() => new Map((methods.data ?? []).map((m) => [m.id, m])), [methods.data]);
  const catById = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, c])), [categories.data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (expenses.data ?? []).filter((e) => {
      if (day && e.spent_on !== day) return false;
      const cat = e.category_id ? catById.get(e.category_id) : undefined;
      if (categoryFilter === UNCATEGORIZED && cat) return false;
      if (categoryFilter && categoryFilter !== UNCATEGORIZED && e.category_id !== categoryFilter)
        return false;
      const method = e.payment_method_id ? methodById.get(e.payment_method_id) : undefined;
      if (methodFilter === NO_METHOD && method) return false;
      if (methodFilter && methodFilter !== NO_METHOD && e.payment_method_id !== methodFilter) return false;
      if (!q) return true;
      return (
        (e.note ?? '').toLowerCase().includes(q) ||
        (cat?.name ?? 'uncategorized').toLowerCase().includes(q) ||
        (method?.name ?? '').toLowerCase().includes(q) ||
        e.amount.toFixed(2).includes(q)
      );
    });
  }, [expenses.data, catById, methodById, query, categoryFilter, methodFilter, day]);

  const groups = groupByDay(filtered);
  const total = roundMoney(filtered.reduce((s, e) => s + e.amount, 0));
  const isFiltering = Boolean(query.trim() || categoryFilter || methodFilter || day || period);
  const loading = expenses.isPending || categories.isPending;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div>
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Expenses</h1>
            <div className="flex gap-2">
              <Link
                to="/import"
                className="border-border bg-surface hover:bg-surface-muted inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition"
              >
                <Upload className="size-4" />
                Import CSV
              </Link>
              <Link
                to="/reports"
                className="border-border bg-surface hover:bg-surface-muted inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition"
              >
                <Download className="size-4" />
                Export
              </Link>
            </div>
          </div>
          <div className="mt-3">
            {period ? (
              <button
                type="button"
                onClick={clearPeriod}
                aria-label={`Showing ${shortDay(period.start)} to ${shortDay(period.end)}. Show a month instead`}
                className="bg-primary-soft text-primary inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition hover:opacity-80"
              >
                <CalendarDays className="size-4" />
                {shortDay(period.start)} – {shortDay(period.end)}
                <X className="size-4" />
              </button>
            ) : (
              <MonthPicker month={month} onChange={setMonth} />
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <label htmlFor="expense-search" className="sr-only">
            Search expenses
          </label>
          <Search className="text-text-muted pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
          <input
            id="expense-search"
            type="search"
            placeholder="Search notes, categories or amounts"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={`${fieldClass} pl-10`}
          />
        </div>
        <div className="sm:w-56">
          <Select
            label="Filter by category"
            hideLabel
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">All categories</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value={UNCATEGORIZED}>Uncategorized</option>
          </Select>
        </div>
        {(methods.data ?? []).length > 0 && (
          <div className="sm:w-56">
            <Select
              label="Filter by payment method"
              hideLabel
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
            >
              <option value="">All payment methods</option>
              {(methods.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {paymentMethodLabel(m)}
                </option>
              ))}
              <option value={NO_METHOD}>Not set</option>
            </Select>
          </div>
        )}
      </div>

      {day && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={clearDay}
            aria-label={`Showing ${formatLongDay(day)} only. Show the whole month`}
            className="bg-primary-soft text-primary inline-flex items-center gap-2 rounded-full py-1.5 pr-2.5 pl-3 text-sm font-medium transition hover:opacity-80"
          >
            <CalendarDays className="size-4" />
            {formatLongDay(day)}
            <X className="size-4" />
          </button>
          <button
            type="button"
            onClick={clearDay}
            className="text-primary px-1 text-sm font-semibold hover:underline"
          >
            Show whole month
          </button>
        </div>
      )}

      {expenses.error && <ErrorState message={expenses.error.message} />}

      <Card className="p-3 sm:p-4">
        {loading ? (
          <div className="flex flex-col gap-3 p-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          isFiltering ? (
            <EmptyState
              icon={Search}
              title="No matches"
              message={
                day
                  ? 'No expenses match on this day. Try another category or show the whole month.'
                  : 'Try a different search or category.'
              }
            />
          ) : (
            <EmptyState
              icon={Receipt}
              title="No expenses this month"
              message="Expenses you add will show up here, grouped by day."
              action={
                <Button onClick={() => dialog.open()}>
                  <Plus className="size-4" />
                  Add expense
                </Button>
              }
            />
          )
        ) : (
          <>
            <div className="flex items-baseline justify-between px-2 pt-1 pb-3">
              <p className="text-text-muted text-sm">
                {filtered.length} {filtered.length === 1 ? 'expense' : 'expenses'}
                {isFiltering && ' matching'}
              </p>
              <p className="text-sm">
                Total <span className="font-bold tabular-nums">{formatCurrency(total)}</span>
              </p>
            </div>
            <div className="flex flex-col gap-4">
              {groups.map((g) => (
                <section key={g.date} aria-label={formatDayHeading(g.date)}>
                  <div className="border-border flex items-baseline justify-between border-t px-2 pt-3 pb-1">
                    <h2 className="text-text-muted text-xs font-semibold tracking-wide uppercase">
                      {formatDayHeading(g.date)}
                    </h2>
                    <span className="text-text-muted text-xs font-medium tabular-nums">
                      {formatCurrency(g.total)}
                    </span>
                  </div>
                  <ul>
                    {g.items.map((e) => (
                      <ExpenseRow
                        key={e.id}
                        expense={e}
                        category={e.category_id ? catById.get(e.category_id) : undefined}
                        onClick={() => dialog.open(e)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
