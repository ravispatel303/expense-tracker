import { useState, type FormEvent } from 'react';
import { COLOR_BG, COLOR_LABEL } from '../../config/categories';
import { HAS_CARD_NUMBER, PAYMENT_KIND_ICON, PAYMENT_KIND_LABEL } from '../../config/paymentMethods';
import { cn } from '../../lib/cn';
import { validateCategoryName, validateLast4 } from '../../lib/validation';
import {
  CATEGORY_COLORS,
  PAYMENT_KINDS,
  type CategoryColor,
  type PaymentKind,
  type PaymentMethod,
  type PaymentMethodInput,
} from '../../types';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';

interface PaymentMethodFormProps {
  method: PaymentMethod | null;
  existingNames: string[];
  saving: boolean;
  onSubmit: (input: PaymentMethodInput) => void;
  onDelete?: () => void;
  onCancel: () => void;
}

const ordinal = (n: number) => {
  const mod100 = n % 100;
  const suffix =
    mod100 >= 11 && mod100 <= 13
      ? 'th'
      : n % 10 === 1
        ? 'st'
        : n % 10 === 2
          ? 'nd'
          : n % 10 === 3
            ? 'rd'
            : 'th';
  return `${n}${suffix}`;
};

export function PaymentMethodForm({
  method,
  existingNames,
  saving,
  onSubmit,
  onDelete,
  onCancel,
}: PaymentMethodFormProps) {
  const [name, setName] = useState(method?.name ?? '');
  const [kind, setKind] = useState<PaymentKind>(method?.kind ?? 'credit_card');
  const [last4, setLast4] = useState(method?.last4 ?? '');
  const [statementDay, setStatementDay] = useState(method?.statement_day ? String(method.statement_day) : '');
  const [color, setColor] = useState<CategoryColor>(method?.color ?? 'sky');
  const [nameError, setNameError] = useState<string | null>(null);
  const [last4Error, setLast4Error] = useState<string | null>(null);

  const hasNumber = HAS_CARD_NUMBER.includes(kind);
  const isCredit = kind === 'credit_card';
  const Icon = PAYMENT_KIND_ICON[kind];

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const nErr = validateCategoryName(
      name,
      existingNames.filter((n) => n !== method?.name),
    );
    const lErr = hasNumber ? validateLast4(last4) : null;
    setNameError(nErr);
    setLast4Error(lErr);
    if (nErr || lErr) return;
    onSubmit({
      name: name.trim(),
      kind,
      last4: hasNumber && last4.trim() ? last4.trim() : null,
      statement_day: isCredit && statementDay ? Number(statementDay) : null,
      color,
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex items-end gap-3">
        <span
          aria-hidden="true"
          className={cn('text-text grid size-10 shrink-0 place-items-center rounded-xl', COLOR_BG[color])}
        >
          <Icon className="size-5" />
        </span>
        <div className="flex-1">
          <Input
            label="Name"
            placeholder="e.g. Chase Sapphire"
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={nameError}
          />
        </div>
      </div>

      <Select label="Type" value={kind} onChange={(e) => setKind(e.target.value as PaymentKind)}>
        {PAYMENT_KINDS.map((k) => (
          <option key={k} value={k}>
            {PAYMENT_KIND_LABEL[k]}
          </option>
        ))}
      </Select>

      {hasNumber && (
        <Input
          label="Last 4 digits (optional)"
          inputMode="numeric"
          autoComplete="off"
          placeholder="1234"
          value={last4}
          onChange={(e) => setLast4(e.target.value)}
          error={last4Error}
          hint="Only to tell your cards apart. Never enter the full card number."
        />
      )}

      {isCredit && (
        <Select
          label="Statement closes on (optional)"
          value={statementDay}
          onChange={(e) => setStatementDay(e.target.value)}
        >
          <option value="">Not set: show calendar months</option>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>
              The {ordinal(d)} of each month{d >= 29 ? ' (or last day)' : ''}
            </option>
          ))}
        </Select>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Color</legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLORS.map((c) => (
            <label key={c} className="cursor-pointer">
              <input
                type="radio"
                name="method-color"
                value={c}
                checked={color === c}
                onChange={() => setColor(c)}
                className="peer sr-only"
              />
              <span
                title={COLOR_LABEL[c]}
                className={cn(
                  'peer-checked:border-primary peer-focus-visible:ring-primary-soft block size-9 rounded-xl border-2 border-transparent transition peer-focus-visible:ring-4',
                  COLOR_BG[c],
                )}
              />
              <span className="sr-only">{COLOR_LABEL[c]}</span>
            </label>
          ))}
        </div>
      </fieldset>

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
          {saving ? 'Saving…' : method ? 'Save changes' : 'Add'}
        </Button>
      </div>
    </form>
  );
}
