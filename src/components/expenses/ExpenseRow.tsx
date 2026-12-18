import { Repeat } from 'lucide-react';
import { paymentMethodLabel } from '../../config/paymentMethods';
import { useAuth } from '../../auth/useAuth';
import { useMembers } from '../../hooks/household';
import { usePaymentMethods } from '../../hooks/queries';
import { memberLabel, useHousehold } from '../../household/useHousehold';
import { parseISODate } from '../../lib/dates';
import { formatCurrency } from '../../lib/format';
import type { Category, Expense } from '../../types';
import { CategoryIcon } from '../CategoryIcon';

interface ExpenseRowProps {
  expense: Expense;
  category: Category | undefined;
  onClick: () => void;
  showDate?: boolean;
}

export function ExpenseRow({ expense, category, onClick, showDate }: ExpenseRowProps) {
  // Cached query: every row shares one request.
  const { data: methods } = usePaymentMethods();
  const { user } = useAuth();
  const { current } = useHousehold();
  const { data: members } = useMembers(current.id);
  // In a shared household, show who added each expense.
  const addedBy =
    members && members.length > 1 && expense.user_id
      ? memberLabel(
          members.find((m) => m.user_id === expense.user_id) ?? { user_id: '', email: null },
          user?.id,
        )
      : null;
  const method = expense.payment_method_id
    ? methods?.find((m) => m.id === expense.payment_method_id)
    : undefined;
  const title = expense.note || category?.name || 'Uncategorized';
  const subtitle = [
    expense.note ? (category?.name ?? 'Uncategorized') : null,
    showDate
      ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(
          parseISODate(expense.spent_on),
        )
      : null,
    method ? paymentMethodLabel(method) : null,
    addedBy ? `by ${addedBy}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-label={`Edit ${title}, ${formatCurrency(expense.amount, expense.currency)}`}
        className="hover:bg-surface-muted flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition"
      >
        <CategoryIcon icon={category?.icon} color={category?.color} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 truncate text-sm font-semibold">
            {title}
            {expense.recurring_id && (
              <Repeat className="text-text-muted size-3.5 shrink-0" aria-label="Recurring" />
            )}
          </span>
          {subtitle && <span className="text-text-muted block truncate text-xs">{subtitle}</span>}
        </span>
        <span className="text-sm font-semibold tabular-nums">
          {formatCurrency(expense.amount, expense.currency)}
        </span>
      </button>
    </li>
  );
}
