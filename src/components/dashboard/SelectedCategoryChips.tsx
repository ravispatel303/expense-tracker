import { X } from 'lucide-react';
import { formatCurrency } from '../../lib/format';
import { rowKey, type CategoryTotal } from '../../lib/stats';
import { CategoryIcon } from '../CategoryIcon';

interface SelectedCategoryChipsProps {
  selected: CategoryTotal[];
  /** Up-to-date total for a selected row. */
  totalOf: (row: CategoryTotal) => number;
  onRemove: (row: CategoryTotal) => void;
  onClear: () => void;
}

/** One removable chip per category shown on the chart, plus "Clear all" when there are several. */
export function SelectedCategoryChips({ selected, totalOf, onRemove, onClear }: SelectedCategoryChipsProps) {
  if (selected.length === 0) return null;
  return (
    <ul aria-label="Categories shown on the chart" className="mt-2 flex flex-wrap items-center gap-2">
      {selected.map((r) => (
        <li key={rowKey(r)}>
          <button
            type="button"
            onClick={() => onRemove(r)}
            aria-label={`Remove ${r.name} from the chart`}
            className="bg-primary-soft text-primary inline-flex items-center gap-2 rounded-full py-1 pr-2 pl-1 text-sm font-medium transition hover:opacity-80"
          >
            <CategoryIcon icon={r.icon} color={r.color} size="xs" />
            {r.name}
            <span className="text-text-muted tabular-nums">{formatCurrency(totalOf(r))}</span>
            <X className="size-4" />
          </button>
        </li>
      ))}
      {selected.length > 1 && (
        <li>
          <button
            type="button"
            onClick={onClear}
            className="text-primary rounded-full px-2 py-1 text-sm font-semibold hover:underline"
          >
            Clear all
          </button>
        </li>
      )}
    </ul>
  );
}
