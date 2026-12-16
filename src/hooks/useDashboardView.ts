import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { monthKey } from '../lib/dates';
import { useNow } from './useNow';

export type DashboardView = 'month' | 'year';

/**
 * Month or year view of the dashboard, kept in the URL:
 *   /                     month view (current month)
 *   /?month=2026-10       month view
 *   /?view=year&year=2025 year view
 */
export function useDashboardView() {
  const [params, setParams] = useSearchParams();
  const view: DashboardView = params.get('view') === 'year' ? 'year' : 'month';
  const thisYear = useNow().getFullYear();
  const rawYear = Number(params.get('year'));
  const year = Number.isInteger(rawYear) && rawYear >= 1970 && rawYear <= 9999 ? rawYear : thisYear;

  const showYear = useCallback(
    (nextYear: number) => {
      const next = new URLSearchParams({ view: 'year' });
      if (nextYear !== new Date().getFullYear()) next.set('year', String(nextYear));
      setParams(next, { replace: true });
    },
    [setParams],
  );

  /** Switch to the month view, optionally for a given month. */
  const showMonth = useCallback(
    (month?: Date) => {
      const next = new URLSearchParams();
      const now = new Date();
      if (month && monthKey(month) !== monthKey(now)) next.set('month', monthKey(month));
      setParams(next);
    },
    [setParams],
  );

  return { view, year, showYear, showMonth };
}
