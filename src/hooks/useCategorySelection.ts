import { useRef, useState } from 'react';
import { filterByCategories, rowKey, type CategoryTotal } from '../lib/stats';
import type { Category, Expense } from '../types';

/**
 * Categories picked in "By category". The chart then shows only their combined spending.
 * `chartRef` should be attached to the chart's card so phones can scroll to it.
 */
export function useCategorySelection() {
  const [selected, setSelected] = useState<CategoryTotal[]>([]);
  const chartRef = useRef<HTMLDivElement>(null);

  const toggle = (row: CategoryTotal) => {
    const key = rowKey(row);
    const adding = !selected.some((r) => rowKey(r) === key);
    setSelected(adding ? [...selected, row] : selected.filter((r) => rowKey(r) !== key));
    // On narrow screens the list sits below the chart, so bring the chart into view.
    if (adding && window.matchMedia?.('(max-width: 1023px)').matches) {
      chartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const clear = () => setSelected([]);

  /** The expenses that belong to the selection (all of them when nothing is selected). */
  const apply = (expenses: Expense[], categories: Category[]) =>
    selected.length
      ? filterByCategories(
          expenses,
          selected.flatMap((r) => r.members ?? [r.categoryId]),
          categories,
        )
      : expenses;

  return {
    selected,
    filtering: selected.length > 0,
    keys: selected.map(rowKey),
    names: selected.map((r) => r.name).join(', '),
    toggle,
    clear,
    apply,
    chartRef,
  };
}
