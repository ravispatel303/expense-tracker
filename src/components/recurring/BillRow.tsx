import { CircleAlert, Clock, Repeat } from 'lucide-react';
import { formatCurrency } from '../../lib/format';
import { dueText, type UpcomingBill } from '../../lib/recurring';
import { cn } from '../../lib/cn';
import type { Category } from '../../types';
import { CategoryIcon } from '../CategoryIcon';
import { Button } from '../ui/Button';

interface BillRowProps {
  bill: UpcomingBill;
  category: Category | undefined;
  busy?: boolean;
  onPaid: () => void;
  onSkip: () => void;
}

/** One upcoming bill. Reminders that are due get "Mark paid" and "Skip". */
export function BillRow({ bill, category, busy, onPaid, onSkip }: BillRowProps) {
  const overdue = bill.status === 'overdue';
  return (
    <div className="flex flex-wrap items-center gap-3">
      <CategoryIcon icon={category?.icon} color={category?.color} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="truncate font-medium">{bill.item.note}</span>
          <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(bill.item.amount)}</span>
        </div>
        <p
          className={cn(
            'mt-0.5 flex items-center gap-1 text-xs',
            overdue ? 'text-danger font-semibold' : 'text-text-muted',
          )}
        >
          {overdue ? (
            <CircleAlert className="size-3.5" />
          ) : bill.item.auto_add ? (
            <Repeat className="size-3.5" />
          ) : (
            <Clock className="size-3.5" />
          )}
          {dueText(bill)}
        </p>
      </div>
      {bill.needsAction && (
        <div className="flex w-full gap-2 pl-11">
          <Button size="sm" onClick={onPaid} disabled={busy}>
            Mark paid
          </Button>
          <Button size="sm" variant="ghost" onClick={onSkip} disabled={busy}>
            Skip
          </Button>
        </div>
      )}
    </div>
  );
}
