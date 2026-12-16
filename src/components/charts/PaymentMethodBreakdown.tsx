import { CreditCard, HelpCircle } from 'lucide-react';
import { Link } from 'react-router';
import { COLOR_BG } from '../../config/categories';
import { PAYMENT_KIND_ICON } from '../../config/paymentMethods';
import { cn } from '../../lib/cn';
import { formatCurrency } from '../../lib/format';
import type { MethodTotal } from '../../lib/statements';
import type { PaymentMethod } from '../../types';
import { Card } from '../ui/Card';
import { Skeleton } from '../ui/EmptyState';

interface PaymentMethodBreakdownProps {
  rows: MethodTotal[];
  methods: PaymentMethod[];
  loading: boolean;
  /** Link to the Expenses page filtered to a method (null = "Not set"). */
  linkFor: (methodId: string | null) => string;
}

/** "By payment method" dashboard card. Shows a prompt to add cards when there are none. */
export function PaymentMethodBreakdown({ rows, methods, loading, linkFor }: PaymentMethodBreakdownProps) {
  if (!loading && methods.length === 0) {
    return (
      <Card>
        <h2 className="font-semibold">By payment method</h2>
        <div className="text-text-muted mt-3 flex items-start gap-3 text-sm">
          <CreditCard className="size-5 shrink-0" />
          <p>
            <Link to="/cards" className="text-primary font-semibold hover:underline">
              Add your cards and accounts
            </Link>{' '}
            to see how much you spend with each, and what's on each credit card statement.
          </p>
        </div>
      </Card>
    );
  }
  const max = Math.max(...rows.map((r) => r.total), 0);
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">By payment method</h2>
        <Link to="/cards" className="text-primary text-sm font-semibold hover:underline">
          Cards
        </Link>
      </div>
      {loading ? (
        <div className="mt-4 flex flex-col gap-3">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
      ) : rows.length === 0 ? (
        <p className="text-text-muted mt-3 text-sm">No spending in this period.</p>
      ) : (
        <ul className="-mx-2 mt-3 flex flex-col gap-1">
          {rows.map((r) => {
            const Icon = r.method ? PAYMENT_KIND_ICON[r.method.kind] : HelpCircle;
            // Name only: the column is narrow, and the Cards page shows the last 4 digits.
            const name = r.method ? r.method.name : 'Not set';
            return (
              <li key={r.methodId ?? 'none'}>
                <Link
                  to={linkFor(r.methodId)}
                  aria-label={`${name}: ${formatCurrency(r.total)}, ${Math.round(r.share * 100)}%. See expenses`}
                  className="hover:bg-surface-muted flex items-center gap-3 rounded-xl px-2 py-2 transition"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'text-text grid size-8 shrink-0 place-items-center rounded-xl',
                      r.method ? COLOR_BG[r.method.color] : 'bg-surface-muted',
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="truncate font-medium">{name}</span>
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
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
