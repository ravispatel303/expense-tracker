import { Pencil, Plus, Repeat } from 'lucide-react';
import { useState } from 'react';
import { CategoryIcon } from '../components/CategoryIcon';
import { BillRow } from '../components/recurring/BillRow';
import { RecurringForm } from '../components/recurring/RecurringForm';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { useToast } from '../components/ui/useToast';
import { paymentMethodLabel } from '../config/paymentMethods';
import {
  useAdvanceRecurring,
  useCategories,
  useDeleteRecurring,
  usePaymentMethods,
  useRecurring,
  useSaveRecurring,
} from '../hooks/queries';
import { useNow } from '../hooks/useNow';
import { parseISODate, toISODate } from '../lib/dates';
import { formatCurrency } from '../lib/format';
import { describeSchedule, monthlyEquivalent, upcomingBills } from '../lib/recurring';
import type { RecurringExpense, RecurringInput } from '../types';

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(
    parseISODate(iso),
  );

export function RecurringPage() {
  const toast = useToast();
  const now = useNow();
  const recurring = useRecurring();
  const categories = useCategories();
  const methods = usePaymentMethods();
  const save = useSaveRecurring();
  const remove = useDeleteRecurring();
  const advance = useAdvanceRecurring();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringExpense | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formKey, setFormKey] = useState(0);

  const items = recurring.data ?? [];
  const catById = new Map((categories.data ?? []).map((c) => [c.id, c]));
  const pmById = new Map((methods.data ?? []).map((m) => [m.id, m]));
  const active = items.filter((i) => !(i.end_date && i.next_date > i.end_date));
  const ended = items.filter((i) => i.end_date && i.next_date > i.end_date);
  const bills = upcomingBills(active, now, 30);
  const perMonth = active.reduce((s, i) => s + monthlyEquivalent(i), 0);

  function openForm(item: RecurringExpense | null) {
    setEditing(item);
    setConfirmDelete(false);
    setFormKey((k) => k + 1);
    setOpen(true);
  }
  const close = () => {
    setOpen(false);
    setConfirmDelete(false);
  };

  function handleSubmit(input: RecurringInput) {
    save.mutate(
      { id: editing?.id, input },
      {
        onSuccess: () => {
          toast(editing ? 'Saved' : `${input.note} added`);
          close();
        },
        onError: (err) => toast(err.message, 'error'),
      },
    );
  }

  const markPaid = (item: RecurringExpense, paid: boolean) =>
    advance.mutate(
      { id: item.id, paidOn: paid ? toISODate(new Date()) : null },
      {
        onSuccess: () => toast(paid ? `${item.note} marked paid` : `Skipped this ${item.note}`),
        onError: (err) => toast(err.message, 'error'),
      },
    );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Recurring & bills</h1>
          <p className="text-text-muted mt-1 text-sm">
            Rent, subscriptions and bills that repeat. Add them automatically or get a reminder.
          </p>
        </div>
        <Button onClick={() => openForm(null)}>
          <Plus className="size-4" />
          Add recurring
        </Button>
      </div>

      {recurring.error && <ErrorState message={recurring.error.message} />}

      {recurring.isPending ? (
        <Skeleton className="h-48" />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={Repeat}
            title="Nothing recurring yet"
            message="Add rent, subscriptions or bills once. They'll be added for you when due, or you'll get a reminder here and on the dashboard."
            action={
              <Button onClick={() => openForm(null)}>
                <Plus className="size-4" />
                Add recurring
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <h2 className="font-semibold">Coming up in the next 30 days</h2>
              {bills.length === 0 ? (
                <p className="text-text-muted mt-3 text-sm">Nothing due in the next 30 days.</p>
              ) : (
                <ul className="mt-4 flex flex-col gap-4">
                  {bills.map((b) => (
                    <li key={b.item.id}>
                      <BillRow
                        bill={b}
                        category={b.item.category_id ? catById.get(b.item.category_id) : undefined}
                        busy={advance.isPending}
                        onPaid={() => markPaid(b.item, true)}
                        onSkip={() => markPaid(b.item, false)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <p className="text-text-muted text-sm">Recurring costs, per month</p>
              <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
                {formatCurrency(perMonth)}
              </p>
              <p className="text-text-muted mt-1 text-xs">
                {active.length} active · weekly and yearly items converted to a monthly amount
              </p>
            </Card>
          </div>

          <Card className="py-2">
            <ul>
              {[...active, ...ended].map((i) => {
                const cat = i.category_id ? catById.get(i.category_id) : undefined;
                const pm = i.payment_method_id ? pmById.get(i.payment_method_id) : undefined;
                const isEnded = ended.includes(i);
                return (
                  <li key={i.id} className="border-border border-t first:border-t-0">
                    <button
                      type="button"
                      onClick={() => openForm(i)}
                      aria-label={`Edit ${i.note}`}
                      className="group flex w-full items-center gap-3 py-3 text-left"
                    >
                      <CategoryIcon icon={cat?.icon} color={cat?.color} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{i.note}</span>
                        <span className="text-text-muted block truncate text-xs">
                          {describeSchedule(i)}
                          {' · '}
                          {isEnded ? `Ended ${shortDate(i.end_date!)}` : `Next ${shortDate(i.next_date)}`}
                          {' · '}
                          {i.auto_add ? 'Added automatically' : 'Reminder'}
                          {pm && <> · {paymentMethodLabel(pm)}</>}
                        </span>
                      </span>
                      <span className="text-sm font-semibold tabular-nums">{formatCurrency(i.amount)}</span>
                      <Pencil className="text-text-muted size-4 opacity-0 transition group-hover:opacity-100" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      )}

      <Modal
        open={open && !confirmDelete}
        onClose={close}
        title={editing ? `Edit ${editing.note}` : 'Add recurring'}
      >
        <RecurringForm
          key={formKey}
          item={editing}
          categories={categories.data ?? []}
          paymentMethods={methods.data ?? []}
          saving={save.isPending}
          onSubmit={handleSubmit}
          onDelete={editing ? () => setConfirmDelete(true) : undefined}
          onCancel={close}
        />
      </Modal>
      <ConfirmDialog
        open={open && confirmDelete}
        title={`Delete "${editing?.note}"?`}
        message="It won't be added or reminded again. Expenses already recorded are kept."
        busy={remove.isPending}
        onConfirm={() =>
          editing &&
          remove.mutate(editing.id, {
            onSuccess: () => {
              toast(`${editing.note} deleted`);
              close();
            },
            onError: (err) => toast(err.message, 'error'),
          })
        }
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
