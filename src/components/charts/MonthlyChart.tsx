import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CHART_MARGIN, dayIndexAt, Y_AXIS_WIDTH } from '../../lib/chartTicks';
import { cn } from '../../lib/cn';
import { formatCurrency } from '../../lib/format';
import type { MonthTotal } from '../../lib/stats';

const compactCurrency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const shortMonth = (m: number) =>
  new Intl.DateTimeFormat('en-US', { month: 'short' }).format(new Date(2000, m, 1));
const longMonth = (key: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
    new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1),
  );

interface TooltipProps {
  clickable?: boolean;
  active?: boolean;
  payload?: { payload: MonthTotal }[];
}

function ChartTooltip({ active, payload, clickable }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="border-border bg-surface rounded-xl border px-3 py-2 text-sm shadow-lg">
      <p className="text-text-muted text-xs">{longMonth(point.key)}</p>
      <p className="font-semibold tabular-nums">{formatCurrency(point.total)}</p>
      {clickable && <p className="text-primary mt-0.5 text-xs">Click to open this month</p>}
    </div>
  );
}

interface MonthlyChartProps {
  data: MonthTotal[];
  /** What the chart shows, for screen readers. */
  label?: string;
  emptyMessage?: string;
  /** Called with the clicked month ("YYYY-MM"). */
  onMonthClick?: (key: string) => void;
}

/** Spending per month for one year: a single series, so the card title names it and no legend is needed. */
export function MonthlyChart({
  data,
  label = 'all categories',
  emptyMessage = 'No spending this year yet.',
  onMonthClick,
}: MonthlyChartProps) {
  const total = data.reduce((s, d) => s + d.total, 0);
  if (total === 0) {
    return (
      <p className="border-border bg-surface-muted/50 text-text-muted grid h-56 place-items-center rounded-xl border border-dashed text-sm">
        {emptyMessage}
      </p>
    );
  }
  return (
    <figure className="m-0">
      <div
        className={cn('h-56', onMonthClick && 'cursor-pointer')}
        role="img"
        aria-label={`Monthly spending chart for ${label}, ${formatCurrency(total)} in total`}
        onClick={(e) => {
          if (!onMonthClick) return;
          // Work out the month from where the click landed, so taps and short bars work too.
          const rect = e.currentTarget.getBoundingClientRect();
          const index = dayIndexAt(e.clientX - rect.left, rect.width, data.length);
          if (index !== null) onMonthClick(data[index].key);
        }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={CHART_MARGIN} barCategoryGap="20%">
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="month"
              tickLine={false}
              axisLine={false}
              interval={0}
              tickFormatter={(m: number) => shortMonth(m)}
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={Y_AXIS_WIDTH}
              allowDecimals={false}
              tickFormatter={(v: number) => compactCurrency.format(v)}
              tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
            />
            <Tooltip
              content={<ChartTooltip clickable={Boolean(onMonthClick)} />}
              cursor={{ fill: 'var(--surface-muted)', radius: 4 }}
              isAnimationActive={false}
            />
            <Bar dataKey="total" fill="var(--chart-bar)" radius={[4, 4, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Spending per month</caption>
        <thead>
          <tr>
            <th>Month</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <td>{longMonth(d.key)}</td>
              <td>{formatCurrency(d.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
