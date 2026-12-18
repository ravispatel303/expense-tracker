import { Link } from 'react-router';
import { useAdvanceRecurring, useCategories, useRecurring } from '../../hooks/queries';
import { useNow } from '../../hooks/useNow';
import { toISODate } from '../../lib/dates';
import { upcomingBills } from '../../lib/recurring';
import { BillRow } from '../recurring/BillRow';
import { Card } from '../ui/Card';
import { useToast } from '../ui/useToast';

/** Dashboard card: bills and recurring expenses due in the next 14 days. Hidden when there are none. */
export function UpcomingBills() {
  const now = useNow();
  const toast = useToast();
  const recurring = useRecurring();
  const categories = useCategories();
  const advance = useAdvanceRecurring();
  const bills = upcomingBills(recurring.data ?? [], now, 14).slice(0, 5);
  if (!recurring.data?.length) return null;
  const catById = new Map((categories.data ?? []).map((c) => [c.id, c]));

  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">Upcoming bills</h2>
        <Link to="/recurring" className="text-primary text-sm font-semibold hover:underline">
          All
        </Link>
      </div>
      {bills.length === 0 ? (
        <p className="text-text-muted mt-3 text-sm">Nothing due in the next 2 weeks.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-4">
          {bills.map((b) => (
            <li key={b.item.id}>
              <BillRow
                bill={b}
                category={b.item.category_id ? catById.get(b.item.category_id) : undefined}
                busy={advance.isPending}
                onPaid={() =>
                  advance.mutate(
                    { id: b.item.id, paidOn: toISODate(new Date()) },
                    {
                      onSuccess: () => toast(`${b.item.note} marked paid`),
                      onError: (e) => toast(e.message, 'error'),
                    },
                  )
                }
                onSkip={() =>
                  advance.mutate(
                    { id: b.item.id, paidOn: null },
                    {
                      onSuccess: () => toast(`Skipped this ${b.item.note}`),
                      onError: (e) => toast(e.message, 'error'),
                    },
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
