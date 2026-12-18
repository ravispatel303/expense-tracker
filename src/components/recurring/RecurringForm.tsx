import { useState, type FormEvent } from 'react';
import { paymentMethodLabel } from '../../config/paymentMethods';
import { toISODate } from '../../lib/dates';
import { describeSchedule } from '../../lib/recurring';
import { MAX_NOTE_LENGTH, parseAmount } from '../../lib/validation';
import type { Category, Frequency, PaymentMethod, RecurringExpense, RecurringInput } from '../../types';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';

interface RecurringFormProps {
  item: RecurringExpense | null;
  categories: Category[];
  paymentMethods: PaymentMethod[];
  saving: boolean;
  onSubmit: (input: RecurringInput) => void;
  onDelete?: () => void;
  onCancel: () => void;
}

export function RecurringForm({
  item,
  categories,
  paymentMethods,
  saving,
  onSubmit,
  onDelete,
  onCancel,
}: RecurringFormProps) {
  const [note, setNote] = useState(item?.note ?? '');
  const [amount, setAmount] = useState(item ? item.amount.toFixed(2) : '');
  const [categoryId, setCategoryId] = useState(item?.category_id ?? '');
  const [methodId, setMethodId] = useState(item?.payment_method_id ?? '');
  const [frequency, setFrequency] = useState<Frequency>(item?.frequency ?? 'monthly');
  const [nextDate, setNextDate] = useState(() => item?.next_date ?? toISODate(new Date()));
  const [endDate, setEndDate] = useState(item?.end_date ?? '');
  const [mode, setMode] = useState<'auto' | 'remind'>(item && !item.auto_add ? 'remind' : 'auto');
  const [remindDays, setRemindDays] = useState(String(item?.remind_days ?? 3));
  const [errors, setErrors] = useState<Record<string, string | null>>({});

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = parseAmount(amount);
    const next = {
      note: note.trim() ? null : 'Give it a name, e.g. Rent or Netflix.',
      amount: 'error' in parsed ? parsed.error : null,
      date: /^\d{4}-\d{2}-\d{2}$/.test(nextDate) ? null : 'Pick a date.',
      end: endDate && endDate < nextDate ? 'Must be on or after the next due date.' : null,
    };
    setErrors(next);
    if (Object.values(next).some(Boolean) || 'error' in parsed) return;

    // Keep the original schedule when only details change, so "the 31st" stays anchored
    // even if the next due date shows as the 30th. Re-anchor when the date or frequency changes.
    const scheduleChanged = !item || item.next_date !== nextDate || item.frequency !== frequency;
    onSubmit({
      note: note.trim(),
      amount: parsed.value,
      category_id: categoryId || null,
      payment_method_id: methodId || null,
      frequency,
      start_date: scheduleChanged ? nextDate : item.start_date,
      next_index: scheduleChanged ? 0 : item.next_index,
      next_date: nextDate,
      end_date: endDate || null,
      auto_add: mode === 'auto',
      remind_days: Number(remindDays),
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Input
        label="Name"
        placeholder="e.g. Rent, Netflix, PG&E"
        maxLength={MAX_NOTE_LENGTH}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        error={errors.note}
      />
      <Input
        label="Amount"
        prefix="$"
        inputMode="decimal"
        placeholder="0.00"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        error={errors.amount}
        hint={
          mode === 'remind'
            ? 'For bills that vary, use a typical amount. You can edit it when you mark it paid.'
            : undefined
        }
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Repeats" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
          <option value="weekly">Every week</option>
          <option value="monthly">Every month</option>
          <option value="yearly">Every year</option>
        </Select>
        <Input
          label="Next due date"
          type="date"
          value={nextDate}
          onChange={(e) => setNextDate(e.target.value)}
          error={errors.date}
          hint={nextDate ? describeSchedule({ frequency, start_date: nextDate }) : undefined}
        />
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">When it's due</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ['auto', 'Add it automatically', 'For fixed amounts: rent, subscriptions.'],
              ['remind', 'Remind me', "For bills you pay yourself. You'll mark them paid."],
            ] as const
          ).map(([value, title, text]) => (
            <label
              key={value}
              className="border-border has-[:checked]:border-primary has-[:checked]:bg-primary-soft flex cursor-pointer gap-3 rounded-xl border p-3"
            >
              <input
                type="radio"
                name="mode"
                value={value}
                checked={mode === value}
                onChange={() => setMode(value)}
                className="mt-0.5 size-4 accent-[var(--primary)]"
              />
              <span>
                <span className="block text-sm font-semibold">{title}</span>
                <span className="text-text-muted block text-xs">{text}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Uncategorized</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        {paymentMethods.length > 0 && (
          <Select label="Paid with" value={methodId} onChange={(e) => setMethodId(e.target.value)}>
            <option value="">Not set</option>
            {paymentMethods.map((m) => (
              <option key={m.id} value={m.id}>
                {paymentMethodLabel(m)}
              </option>
            ))}
          </Select>
        )}
        <Select label="Remind me" value={remindDays} onChange={(e) => setRemindDays(e.target.value)}>
          {[0, 1, 2, 3, 5, 7, 14].map((d) => (
            <option key={d} value={d}>
              {d === 0 ? 'On the day' : `${d} ${d === 1 ? 'day' : 'days'} before`}
            </option>
          ))}
        </Select>
        <Input
          label="Ends on (optional)"
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          error={errors.end}
        />
      </div>

      <div className="mt-1 flex items-center gap-2">
        {onDelete && (
          <Button variant="danger-ghost" onClick={onDelete} className="mr-auto">
            Delete
          </Button>
        )}
        <Button variant="secondary" onClick={onCancel} className={onDelete ? '' : 'ml-auto'}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : item ? 'Save changes' : 'Add'}
        </Button>
      </div>
    </form>
  );
}
