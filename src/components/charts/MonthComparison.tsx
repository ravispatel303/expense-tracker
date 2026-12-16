import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { useState } from 'react';
import { formatCurrency } from '../../lib/format';
import type { CategoryComparison } from '../../lib/stats';
import { CategoryIcon } from '../CategoryIcon';

const COLLAPSED_ROWS = 6;

interface MonthComparisonProps {
  rows: CategoryComparison[];
  /** e.g. "Dec" */
  currentLabel: string;
  /** e.g. "Nov" or "Nov 1–3" */
  previousLabel: string;
  /** Used in "New this month" / "New this year". */
  period?: 'month' | 'year';
}

function ChangeText({
  row,
  previousLabel,
  period,
}: {
  row: CategoryComparison;
  previousLabel: string;
  period: 'month' | 'year';
}) {
  if (row.previous === 0) return <span>New this {period}</span>;
  if (row.current === 0)
    return (
      <span>
        None yet · {formatCurrency(row.previous)} in {previousLabel}
      </span>
    );
  if (row.change === 0) {
    return (
      <span className="inline-flex items-center gap-1">
        <Minus className="size-3.5" aria-hidden="true" />
        Same as {previousLabel}
      </span>
    );
  }
  const up = row.change > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="size-3.5" aria-hidden="true" />
      {formatCurrency(Math.abs(row.change))} {up ? 'more' : 'less'} than {previousLabel}
    </span>
  );
}

/**
 * Bullet-style comparison: the filled bar is this period, the tick marks the previous one.
 * One colour plus a neutral tick, with the change spelled out in words for each row.
 */
export function MonthComparison({
  rows,
  currentLabel,
  previousLabel,
  period = 'month',
}: MonthComparisonProps) {
  const [expanded, setExpanded] = useState(false);
  const max = Math.max(...rows.flatMap((r) => [r.current, r.previous]), 0);
  const visible = expanded ? rows : rows.slice(0, COLLAPSED_ROWS);
  const pct = (value: number) => (max ? (value / max) * 100 : 0);

  return (
    <div>
      <div className="text-text-muted flex items-center gap-4 text-xs" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5">
          <span className="bg-chart-bar h-2 w-4 rounded-full" />
          {currentLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="bg-text h-3 w-0.5 rounded-full" />
          {previousLabel}
        </span>
      </div>

      <ul className="mt-4 grid gap-x-10 gap-y-4 md:grid-cols-2">
        {visible.map((r) => (
          <li
            key={r.key}
            className="flex items-center gap-3"
            aria-label={`${r.name}: ${formatCurrency(r.current)} in ${currentLabel}, ${formatCurrency(
              r.previous,
            )} in ${previousLabel}`}
          >
            <CategoryIcon icon={r.icon} color={r.color} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate font-medium">{r.name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(r.current)}</span>
              </div>
              <div className="bg-surface-muted relative mt-1.5 h-2 rounded-full">
                {r.current > 0 && (
                  <div
                    className="bg-chart-bar h-2 rounded-full"
                    style={{ width: `${Math.max(pct(r.current), 1.5)}%` }}
                  />
                )}
                {r.previous > 0 && (
                  <div
                    className="bg-text ring-surface absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full ring-2"
                    style={{ left: `${pct(r.previous)}%` }}
                  />
                )}
              </div>
              <p className="text-text-muted mt-1 text-xs tabular-nums">
                <ChangeText row={r} previousLabel={previousLabel} period={period} />
              </p>
            </div>
          </li>
        ))}
      </ul>

      {rows.length > COLLAPSED_ROWS && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="text-primary mt-4 text-sm font-semibold hover:underline"
        >
          {expanded ? 'Show fewer' : `Show all ${rows.length} categories`}
        </button>
      )}
    </div>
  );
}
