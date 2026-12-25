import { Pencil, Plus, Wand2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { paymentMethodLabel } from '../../config/paymentMethods';
import {
  useApplyCategoryRule,
  useCategories,
  useCategoryRules,
  useDeleteCategoryRule,
  usePaymentMethods,
  useSaveCategoryRule,
} from '../../hooks/queries';
import { normalizePattern, validatePattern } from '../../lib/categoryRules';
import type { Category, CategoryRule, PaymentMethod } from '../../types';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { useToast } from '../ui/useToast';

interface RuleFormProps {
  rule: CategoryRule | null;
  rules: CategoryRule[];
  categories: Category[];
  methods: PaymentMethod[];
  onClose: () => void;
}

function RuleForm({ rule, rules, categories, methods, onClose }: RuleFormProps) {
  const toast = useToast();
  const save = useSaveCategoryRule();
  const remove = useDeleteCategoryRule();
  const apply = useApplyCategoryRule();
  const [pattern, setPattern] = useState(rule?.pattern ?? '');
  const [categoryId, setCategoryId] = useState(rule?.category_id ?? categories[0]?.id ?? '');
  const [methodId, setMethodId] = useState(rule?.payment_method_id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const err = validatePattern(pattern);
    const p = normalizePattern(pattern);
    const clash = rules.find(
      (r) => r.id !== rule?.id && r.pattern === p && (r.payment_method_id ?? '') === methodId,
    );
    const message = err ?? (clash ? 'There is already a rule for this name and card.' : null);
    setError(message);
    if (message || !categoryId) return;
    try {
      await save.mutateAsync({
        id: rule?.id,
        input: { pattern: p, category_id: categoryId, payment_method_id: methodId || null },
      });
      toast(rule ? 'Rule updated' : 'Rule added');
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save', 'error');
    }
  }

  async function handleApply() {
    if (!rule) return;
    try {
      const changed = await apply.mutateAsync({ id: rule.id, overwrite });
      toast(
        changed === 0
          ? 'No past expenses needed changing'
          : `Updated ${changed} past ${changed === 1 ? 'expense' : 'expenses'}`,
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not apply', 'error');
    }
  }

  async function handleDelete() {
    if (!rule) return;
    try {
      await remove.mutateAsync(rule.id);
      toast('Rule deleted');
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete', 'error');
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <Input
        label="When the name contains"
        hint="Matches the start of a word, any letter case. Store numbers don't matter."
        placeholder="e.g. COSTCO GAS"
        maxLength={80}
        value={pattern}
        onChange={(e) => setPattern(e.target.value)}
        error={error}
      />
      <Select label="Set category to" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
      <Select label="For imports from" value={methodId} onChange={(e) => setMethodId(e.target.value)}>
        <option value="">Any card or account</option>
        {methods.map((m) => (
          <option key={m.id} value={m.id}>
            {paymentMethodLabel(m)} only
          </option>
        ))}
      </Select>

      {rule && (
        <div className="bg-surface-muted rounded-xl px-3 py-3">
          <p className="text-sm font-semibold">Apply to past expenses</p>
          <p className="text-text-muted mt-0.5 text-xs">
            Sets {rule.pattern} expenses you already have to this rule's saved category.
          </p>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={overwrite}
              onChange={(e) => setOverwrite(e.target.checked)}
              className="size-4 accent-[var(--primary)]"
            />
            Also change ones that already have a category
          </label>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => void handleApply()}
            disabled={apply.isPending}
          >
            <Wand2 className="size-4" />
            {apply.isPending ? 'Applying…' : 'Apply now'}
          </Button>
        </div>
      )}

      <div className="mt-2 flex items-center gap-2">
        {rule &&
          (confirmDelete ? (
            <Button
              variant="danger"
              onClick={() => void handleDelete()}
              className="mr-auto"
              disabled={remove.isPending}
            >
              Really delete?
            </Button>
          ) : (
            <Button variant="danger-ghost" onClick={() => setConfirmDelete(true)} className="mr-auto">
              Delete
            </Button>
          ))}
        <Button variant="secondary" onClick={onClose} className={rule ? '' : 'ml-auto'}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : rule ? 'Save rule' : 'Add rule'}
        </Button>
      </div>
    </form>
  );
}

/** The household's category rules: what CSV import uses to fill in categories. */
export function RulesCard() {
  const rules = useCategoryRules();
  const categories = useCategories();
  const methods = usePaymentMethods();
  const [editing, setEditing] = useState<CategoryRule | null>(null);
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);

  const cats = categories.data ?? [];
  const pms = methods.data ?? [];
  const list = rules.data ?? [];
  const catName = (id: string) => cats.find((c) => c.id === id)?.name ?? '—';
  const methodName = (id: string | null) => {
    const m = id ? pms.find((x) => x.id === id) : undefined;
    return m ? paymentMethodLabel(m) : 'Any card';
  };

  const openForm = (rule: CategoryRule | null) => {
    setEditing(rule);
    setFormKey((k) => k + 1);
    setOpen(true);
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <Wand2 className="text-primary size-5" />
            Rules
          </h2>
          <p className="text-text-muted mt-1 text-sm">
            CSV import uses these to fill in categories. A card-only rule beats an "any card" rule, and a
            longer name beats a shorter one.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => openForm(null)} disabled={cats.length === 0}>
          <Plus className="size-4" />
          Add rule
        </Button>
      </div>

      {rules.isPending ? null : list.length === 0 ? (
        <p className="text-text-muted mt-4 text-sm">
          No rules yet. When you change a merchant's category during a CSV import, it's saved here.
        </p>
      ) : (
        <ul className="divide-border mt-4 divide-y">
          {list.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => openForm(r)}
                aria-label={`Edit rule ${r.pattern}`}
                className="group hover:bg-surface-muted -mx-2 grid w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-lg px-2 py-2.5 text-left text-sm sm:grid-cols-[minmax(0,1fr)_10rem_9rem_1rem]"
              >
                <span className="truncate font-mono text-xs font-semibold">{r.pattern}</span>
                <span className="text-text-muted hidden truncate text-xs sm:block">
                  {methodName(r.payment_method_id)}
                </span>
                <span className="truncate text-right sm:text-left">{catName(r.category_id)}</span>
                <Pencil className="text-text-muted hidden size-4 opacity-0 transition group-hover:opacity-100 sm:block" />
                <span className="text-text-muted col-span-2 truncate text-xs sm:hidden">
                  {methodName(r.payment_method_id)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit rule' : 'Add rule'}>
        <RuleForm
          key={formKey}
          rule={editing}
          rules={list}
          categories={cats}
          methods={pms}
          onClose={() => setOpen(false)}
        />
      </Modal>
    </Card>
  );
}
