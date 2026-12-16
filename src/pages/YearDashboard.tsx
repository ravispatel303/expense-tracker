import { totalsByMethod } from '../lib/statements';
import { usePaymentMethods } from '../hooks/queries';
import { PaymentMethodBreakdown } from '../components/charts/PaymentMethodBreakdown';
import {
  CalendarRange,
  CircleAlert,
  CircleCheck,
  PiggyBank,
  Receipt,
  Tag,
  TriangleAlert,
  Wallet,
} from 'lucide-react';
import { cn } from '../lib/cn';
import { CategoryBreakdown } from '../components/charts/CategoryBreakdown';
import { MonthComparison } from '../components/charts/MonthComparison';
import { MonthlyChart } from '../components/charts/MonthlyChart';
import { CategoryIcon } from '../components/CategoryIcon';
import { DashboardHeader } from '../components/dashboard/DashboardHeader';
import { SelectedCategoryChips } from '../components/dashboard/SelectedCategoryChips';
import { Change, Stat } from '../components/dashboard/Stat';
import { ExpenseRow } from '../components/expenses/ExpenseRow';
import { useExpenseDialog } from '../components/expenses/useExpenseDialog';
import { Card } from '../components/ui/Card';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/EmptyState';
import { YearPicker } from '../components/YearPicker';
import { useCategories, useYearBudgets, useYearExpenses } from '../hooks/queries';
import { useCategorySelection } from '../hooks/useCategorySelection';
import { useDashboardView } from '../hooks/useDashboardView';
import { useNow } from '../hooks/useNow';
import { formatCurrency } from '../lib/format';
import {
  biggestOneOffs,
  budgetRecord,
  compareCategories,
  monthlyTotals,
  percentChange,
  rowKey,
  summarizeMonth,
  upToDateOfYear,
  type BudgetRecord,
  type CategoryTotal,
} from '../lib/stats';

const monthName = (m: number) =>
  new Intl.DateTimeFormat('en-US', { month: 'long' }).format(new Date(2000, m, 1));
const shortDate = (d: Date) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(d);

/** "Groceries · 9 of 12 months" with a bar and a status in colour, icon and words. */
function BudgetRecordRow({ record: r }: { record: BudgetRecord }) {
  const missed = r.months - r.kept;
  const style =
    missed === 0
      ? { bar: 'bg-success', text: 'text-success', icon: CircleCheck, label: 'Kept every month' }
      : r.kept >= missed
        ? {
            bar: 'bg-warning',
            text: 'text-warning',
            icon: TriangleAlert,
            label: `Over in ${missed} ${missed === 1 ? 'month' : 'months'}`,
          }
        : {
            bar: 'bg-danger',
            text: 'text-danger',
            icon: CircleAlert,
            label: `Over in ${missed} of ${r.months} months`,
          };
  const Icon = style.icon;
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2 text-sm">
        <CategoryIcon icon={r.icon} color={r.color} size="xs" />
        <span className="flex-1 truncate font-medium">{r.name}</span>
        <span className="font-semibold tabular-nums">
          {r.kept} of {r.months}
        </span>
      </div>
      <div
        className="bg-surface-muted h-2 rounded-full"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={r.months}
        aria-valuenow={r.kept}
        aria-valuetext={`Within budget ${r.kept} of ${r.months} months`}
      >
        <div
          className={cn('h-2 rounded-full', style.bar)}
          style={{ width: `${(r.kept / r.months) * 100}%` }}
        />
      </div>
      <p className={cn('mt-1.5 flex items-center gap-1 text-xs font-semibold', style.text)}>
        <Icon className="size-3.5" />
        {style.label}
      </p>
    </div>
  );
}

export function YearDashboard() {
  const dialog = useExpenseDialog();
  const now = useNow();
  const { year, showYear, showMonth } = useDashboardView();
  const selection = useCategorySelection();
  const { selected, filtering, chartRef } = selection;

  const categories = useCategories();
  const expenses = useYearExpenses(year);
  const previous = useYearExpenses(year - 1);
  const budgets = useYearBudgets(year);
  const methods = usePaymentMethods();
  const methodRows = totalsByMethod(expenses.data ?? [], methods.data ?? []);

  const cats = categories.data ?? [];
  const list = expenses.data ?? [];
  const loading = categories.isPending || expenses.isPending;
  const error = categories.error ?? expenses.error ?? budgets.error;

  const isCurrentYear = year === now.getFullYear();
  const isFutureYear = year > now.getFullYear();
  // Months that have started: all 12 for past years, January..now for this year.
  const monthsElapsed = isCurrentYear ? now.getMonth() + 1 : isFutureYear ? 0 : 12;

  // Reuse the month summary for whole-year totals by category.
  const summary = summarizeMonth(new Date(year, 0, 1), list, cats);
  const monthly = monthlyTotals(year, list);
  const biggestMonth = monthly.reduce((a, b) => (b.total > a.total ? b : a), monthly[0]);
  const average = monthsElapsed ? summary.total / monthsElapsed : 0;

  // Compare like with like: for this year, count last year only up to today's date.
  const monthDay = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const prevComparable = isCurrentYear
    ? upToDateOfYear(previous.data ?? [], monthDay)
    : (previous.data ?? []);
  const prevTotal = prevComparable.reduce((s, e) => s + e.amount, 0);
  const currentLabel = isCurrentYear ? `${year} to ${shortDate(now)}` : String(year);
  const previousLabel = isCurrentYear ? `${year - 1} to ${shortDate(now)}` : String(year - 1);
  const comparison = compareCategories(
    summary.byCategory,
    summarizeMonth(new Date(year - 1, 0, 1), prevComparable, cats).byCategory,
  );

  const chartMonthly = filtering ? monthlyTotals(year, selection.apply(list, cats)) : monthly;
  const chartTotal = chartMonthly.reduce((s, m) => s + m.total, 0);
  const currentTotal = (row: CategoryTotal) =>
    summary.byCategory.find((c) => rowKey(c) === rowKey(row))?.total ?? row.total;

  const lastCountedMonth = isCurrentYear ? now.getMonth() : isFutureYear ? -1 : 11;
  const records = budgetRecord(list, cats, budgets.data ?? [], lastCountedMonth);
  const biggest = biggestOneOffs(list, 6);
  const catById = new Map(cats.map((c) => [c.id, c]));

  const setYear = (next: number) => {
    selection.clear();
    showYear(next);
  };
  const openMonth = (key: string) =>
    showMonth(new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1));

  return (
    <div className="flex flex-col gap-6">
      <DashboardHeader
        view="year"
        onViewChange={(v) =>
          v === 'month' && showMonth(isCurrentYear ? undefined : new Date(year, isFutureYear ? 0 : 11, 1))
        }
        picker={<YearPicker year={year} onChange={setYear} />}
      />

      {error && <ErrorState message={error.message} />}

      <section aria-label="Summary" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          label={isCurrentYear ? `Spent in ${year} so far` : `Spent in ${year}`}
          value={formatCurrency(summary.total)}
          icon={Wallet}
          tint="bg-lavender"
          loading={loading}
          detail={
            previous.isSuccess && (
              <Change value={percentChange(summary.total, prevTotal)} against={previousLabel} />
            )
          }
        />
        <Stat
          label="Average per month"
          value={monthsElapsed ? formatCurrency(average) : '—'}
          icon={CalendarRange}
          tint="bg-mint"
          loading={loading}
          detail={
            monthsElapsed ? `Over ${monthsElapsed} ${monthsElapsed === 1 ? 'month' : 'months'}` : undefined
          }
        />
        <Stat
          label="Biggest month"
          value={biggestMonth.total > 0 ? monthName(biggestMonth.month) : '—'}
          icon={Receipt}
          tint="bg-peach"
          loading={loading}
          detail={biggestMonth.total > 0 ? formatCurrency(biggestMonth.total) : undefined}
        />
        <Stat
          label="Top category"
          value={summary.topCategory?.name ?? '—'}
          icon={Tag}
          tint="bg-sky"
          loading={loading}
          detail={
            summary.topCategory
              ? `${formatCurrency(summary.topCategory.total)} · ${Math.round(summary.topCategory.share * 100)}%`
              : undefined
          }
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="scroll-mt-24 lg:col-span-2" ref={chartRef}>
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Spending per month</h2>
            {filtering && (
              <p className="text-text-muted text-sm">
                {selected.length === 1 ? 'Total' : `${selected.length} categories`}{' '}
                <span className="text-text font-semibold tabular-nums">{formatCurrency(chartTotal)}</span>
              </p>
            )}
          </div>
          <SelectedCategoryChips
            selected={selected}
            totalOf={currentTotal}
            onRemove={selection.toggle}
            onClear={selection.clear}
          />
          <div className="mt-4">
            {loading ? (
              <Skeleton className="h-56 w-full" />
            ) : (
              <MonthlyChart
                data={chartMonthly}
                label={filtering ? selection.names : undefined}
                onMonthClick={openMonth}
                emptyMessage={
                  filtering ? `No ${selection.names} spending in ${year}.` : `No spending in ${year} yet.`
                }
              />
            )}
          </div>
        </Card>
        <Card>
          <h2 className="font-semibold">By category</h2>
          {summary.byCategory.length > 0 && (
            <p className="text-text-muted mt-0.5 text-xs">
              Click categories to show them on the chart. Pick more than one to combine them.
            </p>
          )}
          <div className="mt-4">
            {loading ? (
              <Skeleton className="h-56 w-full" />
            ) : summary.byCategory.length ? (
              <CategoryBreakdown
                rows={summary.byCategory}
                selectedKeys={selection.keys}
                onToggle={selection.toggle}
              />
            ) : (
              <p className="text-text-muted grid h-56 place-items-center text-center text-sm">
                No spending in {year} yet.
              </p>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">
            {currentLabel} vs {previousLabel}
          </h2>
          <p className="text-text-muted text-xs">
            {isCurrentYear ? 'Same dates in each year, so the comparison is fair.' : 'Spending by category.'}
          </p>
        </div>
        <div className="mt-4">
          {loading || previous.isPending ? (
            <Skeleton className="h-40 w-full" />
          ) : comparison.length ? (
            <MonthComparison
              rows={comparison}
              currentLabel={currentLabel}
              previousLabel={previousLabel}
              period="year"
            />
          ) : (
            <p className="text-text-muted py-8 text-center text-sm">No spending in either year yet.</p>
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="font-semibold">Biggest one-off expenses</h2>
          <p className="text-text-muted mt-0.5 text-xs">
            Leaves out payments that repeat every month, like rent.
          </p>
          {loading ? (
            <div className="mt-4 flex flex-col gap-3">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : biggest.length ? (
            <ul className="-mx-2 mt-2">
              {biggest.map((e) => (
                <ExpenseRow
                  key={e.id}
                  expense={e}
                  category={e.category_id ? catById.get(e.category_id) : undefined}
                  onClick={() => dialog.open(e)}
                  showDate
                />
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={Receipt}
              title="No expenses yet"
              message={`Expenses you add in ${year} will show up here.`}
            />
          )}
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <h2 className="font-semibold">Budget track record</h2>
            {records.length ? (
              <>
                <p className="text-text-muted mt-0.5 text-xs">Months each budget was kept.</p>
                <ul className="mt-4 flex flex-col gap-4">
                  {records.map((r) => (
                    <li key={r.categoryId}>
                      <BudgetRecordRow record={r} />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="text-text-muted mt-4 flex items-start gap-3 text-sm">
                <PiggyBank className="size-5 shrink-0" />
                <p>Set monthly budgets to see how often you stay within them across the year.</p>
              </div>
            )}
          </Card>
          <PaymentMethodBreakdown
            rows={methodRows}
            methods={methods.data ?? []}
            loading={loading || methods.isPending}
            linkFor={(id) =>
              `/expenses?${new URLSearchParams({ from: `${year}-01-01`, to: `${year}-12-31`, pm: id ?? '__none' })}`
            }
          />
        </div>
      </div>
    </div>
  );
}
