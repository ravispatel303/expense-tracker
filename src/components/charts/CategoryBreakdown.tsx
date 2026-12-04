import { Check } from 'lucide-react';
import { cn } from '../../lib/cn';
import { formatCurrency } from '../../lib/format';
import { foldCategories, rowKey, type CategoryTotal } from '../../lib/stats';
import { CategoryIcon } from '../CategoryIcon';

interface CategoryBreakdownProps {
  rows: CategoryTotal[];
  /** Keys of the selected rows (see rowKey). Empty when nothing is selected. */
  selectedKeys?: string[];
  /** Called with the clicked row to add it to, or remove it from, the selection. */
  onToggle?: (row: CategoryTotal) => void;
}

/**
 * Ranked horizontal bars. Bars share one colour; the pastel icon carries category identity.
 * Each row is a toggle button; selected rows are combined on the spending chart.
 */
export function CategoryBreakdown({ rows, selectedKeys = [], onToggle }: CategoryBreakdownProps) {
  const folded = foldCategories(rows);
  const max = Math.max(...folded.map((r) => r.total), 0);
  return (
    <ul className="-mx-2 flex flex-col gap-1">
      {folded.map((r) => {
        const key = rowKey(r);
        const selected = selectedKeys.includes(key);
        const dimmed = selectedKeys.length > 0 && !selected;
        return (
          <li key={key}>
            <button
              type="button"
              aria-pressed={selected}
              aria-label={`${r.name}, ${formatCurrency(r.total)}, ${Math.round(r.share * 100)}%. ${
                selected ? 'Shown on chart. Click to remove.' : 'Add to chart.'
              }`}
              onClick={() => onToggle?.(r)}
              className={cn(
                'flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition',
                selected ? 'bg-primary-soft' : 'hover:bg-surface-muted',
                dimmed && 'opacity-50 hover:opacity-100',
              )}
            >
              <span className="relative">
                <CategoryIcon icon={r.icon} color={r.color} size="sm" />
                {selected && (
                  <span className="bg-primary text-on-primary ring-surface absolute -top-1 -right-1 grid size-4 place-items-center rounded-full ring-2">
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{r.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {formatCurrency(r.total)}
                    <span className="text-text-muted ml-1.5 text-xs font-normal">
                      {Math.round(r.share * 100)}%
                    </span>
                  </span>
                </span>
                <span className="bg-surface-muted mt-1.5 block h-2 rounded-full">
                  <span
                    className="bg-chart-bar block h-2 rounded-full"
                    style={{ width: `${max ? Math.max((r.total / max) * 100, 2) : 0}%` }}
                  />
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
