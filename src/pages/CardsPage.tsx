import { ArrowRight, CreditCard, Pencil, Plus, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { PaymentMethodForm } from '../components/payments/PaymentMethodForm';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { useToast } from '../components/ui/useToast';
import { COLOR_BG } from '../config/categories';
import { PAYMENT_KIND_ICON, PAYMENT_KIND_LABEL } from '../config/paymentMethods';
import {
  useDeletePaymentMethod,
  usePaymentMethods,
  useRangeExpenses,
  useSavePaymentMethod,
} from '../hooks/queries';
import { useNow } from '../hooks/useNow';
import { cn } from '../lib/cn';
import { monthKey, monthRange, parseISODate } from '../lib/dates';
import { formatCurrency } from '../lib/format';
import {
  daysBetween,
  previousStatementPeriod,
  statementPeriodFor,
  totalFor,
  type Period,
} from '../lib/statements';
import type { Expense, PaymentMethod, PaymentMethodInput } from '../types';

const short = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(parseISODate(iso));
const periodLabel = (p: Period) => `${short(p.start)} – ${short(p.end)}`;
const expensesLink = (methodId: string, p: Period) =>
  `/expenses?${new URLSearchParams({ from: p.start, to: p.end, pm: methodId })}`;

interface MethodCardProps {
  method: PaymentMethod;
  expenses: Expense[];
  loading: boolean;
  now: Date;
  onEdit: () => void;
}

function MethodCard({ method: m, expenses, loading, now, onEdit }: MethodCardProps) {
  const Icon = PAYMENT_KIND_ICON[m.kind];
  const hasCycle = m.kind === 'credit_card' && m.statement_day !== null;

  let body;
  if (hasCycle) {
    const current = statementPeriodFor(m.statement_day!, now);
    const previous = previousStatementPeriod(m.statement_day!, now);
    const daysLeft = daysBetween(now, parseISODate(current.end));
    const cycleLength = daysBetween(parseISODate(current.start), parseISODate(current.end)) + 1;
    const elapsed = cycleLength - daysLeft;
    body = (
      <>
        <p className="text-text-muted text-xs font-semibold tracking-wide uppercase">Current statement</p>
        <p className="text-text-muted mt-0.5 text-sm">{periodLabel(current)}</p>
        {loading ? (
          <Skeleton className="mt-2 h-8 w-32" />
        ) : (
          <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
            {formatCurrency(totalFor(expenses, m.id, current))}
          </p>
        )}
        <div
          className="bg-surface-muted mt-3 h-1.5 rounded-full"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={cycleLength}
          aria-valuenow={elapsed}
          aria-valuetext={`Day ${elapsed} of ${cycleLength} in this statement`}
        >
          <div
            className="bg-chart-bar h-1.5 rounded-full"
            style={{ width: `${(elapsed / cycleLength) * 100}%` }}
          />
        </div>
        <p className="text-text-muted mt-1.5 text-xs">
          {daysLeft === 0 ? 'Closes today' : `Closes in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}`}
        </p>
        <div className="border-border mt-4 flex items-baseline justify-between gap-2 border-t pt-3 text-sm">
          <span className="text-text-muted">Last statement · {periodLabel(previous)}</span>
          {loading ? (
            <Skeleton className="h-4 w-16" />
          ) : (
            <Link to={expensesLink(m.id, previous)} className="font-semibold tabular-nums hover:underline">
              {formatCurrency(totalFor(expenses, m.id, previous))}
            </Link>
          )}
        </div>
        <Link
          to={expensesLink(m.id, current)}
          className="text-primary mt-3 inline-flex items-center gap-1 text-sm font-semibold hover:underline"
        >
          View statement expenses <ArrowRight className="size-4" />
        </Link>
      </>
    );
  } else {
    const month = monthRange(now);
    body = (
      <>
        <p className="text-text-muted text-xs font-semibold tracking-wide uppercase">This month</p>
        {loading ? (
          <Skeleton className="mt-2 h-8 w-32" />
        ) : (
          <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
            {formatCurrency(totalFor(expenses, m.id, month))}
          </p>
        )}
        {m.kind === 'credit_card' && (
          <p className="text-text-muted mt-1.5 text-xs">
            Add a statement closing day to track spending by statement instead.
          </p>
        )}
        <Link
          to={`/expenses?${new URLSearchParams({ month: monthKey(now), pm: m.id })}`}
          className="text-primary mt-3 inline-flex items-center gap-1 text-sm font-semibold hover:underline"
        >
          View expenses <ArrowRight className="size-4" />
        </Link>
      </>
    );
  }

  return (
    <Card className="flex flex-col">
      <div className="mb-4 flex items-start gap-3">
        <span
          aria-hidden="true"
          className={cn('text-text grid size-10 shrink-0 place-items-center rounded-xl', COLOR_BG[m.color])}
        >
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{m.name}</h2>
          <p className="text-text-muted text-xs">
            {PAYMENT_KIND_LABEL[m.kind]}
            {m.last4 && <> · ••{m.last4}</>}
          </p>
        </div>
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${m.name}`}
          className="text-text-muted hover:bg-surface-muted hover:text-text grid size-8 place-items-center rounded-lg"
        >
          <Pencil className="size-4" />
        </button>
      </div>
      {body}
    </Card>
  );
}

export function CardsPage() {
  const toast = useToast();
  const now = useNow();
  const methods = usePaymentMethods();
  const save = useSavePaymentMethod();
  const remove = useDeletePaymentMethod();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentMethod | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formKey, setFormKey] = useState(0);

  // Fetch one range that covers every card's current and previous statement plus this month.
  const list = methods.data ?? [];
  const periods: Period[] = [monthRange(now)];
  for (const m of list) {
    if (m.kind === 'credit_card' && m.statement_day) {
      periods.push(statementPeriodFor(m.statement_day, now), previousStatementPeriod(m.statement_day, now));
    }
  }
  const range = {
    start: periods.reduce((min, p) => (p.start < min ? p.start : min), periods[0].start),
    end: periods.reduce((max, p) => (p.end > max ? p.end : max), periods[0].end),
  };
  const expenses = useRangeExpenses(list.length ? range : null);

  function openForm(method: PaymentMethod | null) {
    setEditing(method);
    setConfirmDelete(false);
    setFormKey((k) => k + 1);
    setOpen(true);
  }
  const close = () => {
    setOpen(false);
    setConfirmDelete(false);
  };

  function handleSubmit(input: PaymentMethodInput) {
    save.mutate(
      { id: editing?.id, input },
      {
        onSuccess: () => {
          toast(editing ? 'Saved' : `${input.name} added`);
          close();
        },
        onError: (err) =>
          toast(
            err.message.includes('duplicate') ? 'You already have one with that name.' : err.message,
            'error',
          ),
      },
    );
  }

  function handleDelete() {
    if (!editing) return;
    remove.mutate(editing.id, {
      onSuccess: () => {
        toast(`${editing.name} deleted`);
        close();
      },
      onError: (err) => toast(err.message, 'error'),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Cards & accounts</h1>
          <p className="text-text-muted mt-1 text-sm">
            Track how you pay, and what's on each credit card statement.
          </p>
        </div>
        <Button onClick={() => openForm(null)}>
          <Plus className="size-4" />
          Add card or account
        </Button>
      </div>

      {(methods.error ?? expenses.error) && (
        <ErrorState message={(methods.error ?? expenses.error)!.message} />
      )}

      {methods.isPending ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={CreditCard}
            title="No cards or accounts yet"
            message="Add the cards and accounts you pay with. Then pick one when adding an expense to see spending per card, and per statement for credit cards."
            action={
              <Button onClick={() => openForm(null)}>
                <Plus className="size-4" />
                Add card or account
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((m) => (
            <MethodCard
              key={m.id}
              method={m}
              expenses={expenses.data ?? []}
              loading={expenses.isPending}
              now={now}
              onEdit={() => openForm(m)}
            />
          ))}
        </div>
      )}

      <p className="text-text-muted flex items-center gap-2 text-xs">
        <ShieldCheck className="size-4 shrink-0" />
        Only a nickname and, optionally, the last 4 digits are stored. Never full card numbers.
      </p>

      <Modal
        open={open && !confirmDelete}
        onClose={close}
        title={editing ? `Edit ${editing.name}` : 'Add card or account'}
      >
        <PaymentMethodForm
          key={formKey}
          method={editing}
          existingNames={list.map((m) => m.name)}
          saving={save.isPending}
          onSubmit={handleSubmit}
          onDelete={editing ? () => setConfirmDelete(true) : undefined}
          onCancel={close}
        />
      </Modal>
      <ConfirmDialog
        open={open && confirmDelete}
        title={`Delete "${editing?.name}"?`}
        message='Its expenses are kept; their "Paid with" will be cleared, and rules for this card only are removed.'
        busy={remove.isPending}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
