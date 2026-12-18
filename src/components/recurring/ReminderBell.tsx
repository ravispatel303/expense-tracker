import { Bell } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { NavLink } from 'react-router';
import { useProcessDueRecurring, useRecurring } from '../../hooks/queries';
import { useNow } from '../../hooks/useNow';
import { toISODate } from '../../lib/dates';
import { upcomingBills } from '../../lib/recurring';
import { useToast } from '../ui/useToast';

/**
 * Header bell: shows how many bill reminders need attention, and, once per visit, adds any
 * automatic recurring expenses that have come due since the app was last opened.
 */
export function ReminderBell() {
  const now = useNow();
  const toast = useToast();
  const recurring = useRecurring();
  const process = useProcessDueRecurring();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    process.mutate(toISODate(new Date()), {
      onSuccess: (added) => {
        if (added > 0) toast(`Added ${added} recurring ${added === 1 ? 'expense' : 'expenses'}`);
      },
      // Quietly ignore: e.g. the database script for this feature hasn't been run yet.
      onError: () => {},
    });
  }, [process, toast]);

  const count = upcomingBills(recurring.data ?? [], now, 30).filter((b) => b.needsAction).length;
  const label = count
    ? `${count} ${count === 1 ? 'bill needs' : 'bills need'} attention`
    : 'Bills and reminders';

  return (
    <NavLink
      to="/recurring"
      aria-label={label}
      title={label}
      className="text-text-muted hover:bg-surface-muted hover:text-text relative grid size-10 place-items-center rounded-xl transition"
    >
      <Bell className="size-5" />
      {count > 0 && (
        <span className="bg-danger text-surface absolute top-1.5 right-1.5 grid min-w-4 place-items-center rounded-full px-1 text-[10px] leading-4 font-bold">
          {count}
        </span>
      )}
    </NavLink>
  );
}
