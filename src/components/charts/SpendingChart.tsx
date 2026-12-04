import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency } from '../../lib/format';
import { parseISODate } from '../../lib/dates';
import { CHART_MARGIN, dayIndexAt, dayTicks, Y_AXIS_WIDTH } from '../../lib/chartTicks';
import { cn } from '../../lib/cn';
import type { DailyTotal } from '../../lib/stats';

const compactCurrency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

interface TooltipProps {
  clickable?: boolean;
  active?: boolean;
  payload?: { payload: DailyTotal }[];
}

function ChartTooltip({ active, payload, clickable }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  const label = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(
    parseISODate(point.date),
  );
  return (
    <div className="border-border bg-surface rounded-xl border px-3 py-2 text-sm shadow-lg">
      <p className="text-text-muted text-xs">{label}</p>
      <p className="font-semibold tabular-nums">{formatCurrency(point.total)}</p>
      {clickable && point.total > 0 && <p className="text-primary mt-0.5 text-xs">Click to see expenses</p>}
    </div>
  );
}

/** Daily spending for one month: a single series, so the card title names it and no legend is needed. */
interface SpendingChartProps {
  data: DailyTotal[];
  /** What the chart shows, for screen readers, e.g. "Housing". Defaults to all spending. */
  label?: string;
  emptyMessage?: string;
  /** Called with the date ("YYYY-MM-DD") of a clicked day that has spending. */
  onDayClick?: (date: string) => void;
}

export function SpendingChart({
  data,
  label = 'all categories',
  emptyMessage = 'No spending this month yet.',
  onDayClick,
}: SpendingChartProps) {
  const total = data.reduce((s, d) => s + d.total, 0);
  // Width of the plot area, measured so we know whether every day label fits.
  const [plotWidth, setPlotWidth] = useState(0);
  const ticks = dayTicks(data.length, plotWidth - Y_AXIS_WIDTH);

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
        className={cn('h-56', onDayClick && 'cursor-pointer')}
        role="img"
        aria-label={`Daily spending chart for ${label}, ${formatCurrency(total)} in total`}
        onClick={(e) => {
          if (!onDayClick) return;
          // Work out the day from where the click landed, so a click anywhere in a day's column
          // (or a tap on a phone) opens it, even on short bars.
          const rect = e.currentTarget.getBoundingClientRect();
          const index = dayIndexAt(e.clientX - rect.left, rect.width, data.length);
          const point = index === null ? undefined : data[index];
          if (point && point.total > 0) onDayClick(point.date);
        }}
      >
        <ResponsiveContainer width="100%" height="100%" onResize={(width) => setPlotWidth(width)}>
          <BarChart data={data} margin={CHART_MARGIN} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="day"
              tickLine={false}
              axisLine={false}
              ticks={ticks}
              interval={0}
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
              content={<ChartTooltip clickable={Boolean(onDayClick)} />}
              cursor={{ fill: 'var(--surface-muted)', radius: 4 }}
              isAnimationActive={false}
            />
            <Bar dataKey="total" fill="var(--chart-bar)" radius={[4, 4, 0, 0]} maxBarSize={16} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* Screen-reader table view of the same data */}
      <table className="sr-only">
        <caption>Spending per day</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {data
            .filter((d) => d.total > 0)
            .map((d) => (
              <tr key={d.date}>
                <td>{d.date}</td>
                <td>{formatCurrency(d.total)}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </figure>
  );
}
