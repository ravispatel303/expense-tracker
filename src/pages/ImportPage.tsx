import { AlertTriangle, FileUp, ShieldCheck, Upload, Wand2 } from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ErrorState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Select';
import { useToast } from '../components/ui/useToast';
import { paymentMethodLabel } from '../config/paymentMethods';
import {
  useCategories,
  useCategoryRules,
  useImportExpenses,
  usePaymentMethods,
  useRangeExpenses,
  useUpsertCategoryRules,
} from '../hooks/queries';
import { findRule, merchantKey } from '../lib/categoryRules';
import { cn } from '../lib/cn';
import {
  buildRows,
  detectColumns,
  detectDateFormat,
  detectPurchaseSign,
  findDuplicates,
  guessCategory,
  MAX_IMPORT_ROWS,
  parseCsv,
  type ColumnMapping,
  type DateFormat,
  type ParsedCsv,
} from '../lib/csvImport';
import { parseISODate } from '../lib/dates';
import { formatCurrency } from '../lib/format';
import type { ExpenseInput } from '../types';

type Source = { kind: 'rule'; pattern: string } | { kind: 'guess' } | { kind: 'none' };
interface RememberChoice {
  categoryId: string;
  cardOnly: boolean;
  on: boolean;
}
const MIXED = '__mixed';

function SourceBadge({ source, chosen }: { source: Source; chosen: boolean }) {
  if (chosen) return <span className="text-text-muted text-xs">You chose</span>;
  if (source.kind === 'rule')
    return (
      <span className="bg-mint text-text inline-flex max-w-full items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-xs">
        <Wand2 className="size-3 shrink-0" />
        Rule: {source.pattern}
      </span>
    );
  if (source.kind === 'guess') return <span className="text-text-muted text-xs">Guessed</span>;
  return <span className="bg-butter text-text rounded-md px-1.5 py-0.5 text-xs">No rule yet</span>;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const NONE = -1;

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(
    parseISODate(iso),
  );

function ColumnSelect({
  label,
  headers,
  value,
  onChange,
  optional,
}: {
  label: string;
  headers: string[];
  value: number;
  onChange: (v: number) => void;
  optional?: boolean;
}) {
  return (
    <Select label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      <option value={NONE}>{optional ? 'None' : 'Choose a column'}</option>
      {headers.map((h, i) => (
        <option key={i} value={i}>
          {h || `Column ${i + 1}`}
        </option>
      ))}
    </Select>
  );
}

export function ImportPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const categories = useCategories();
  const methods = usePaymentMethods();
  const importExpenses = useImportExpenses();
  const rulesQuery = useCategoryRules();
  const saveRules = useUpsertCategoryRules();

  const [fileName, setFileName] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [csv, setCsv] = useState<ParsedCsv | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [dateFormat, setDateFormat] = useState<DateFormat>('MDY');
  const [purchasesAre, setPurchasesAre] = useState<'negative' | 'positive'>('negative');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [skipCredits, setSkipCredits] = useState(true);
  const [dragging, setDragging] = useState(false);
  // Per-row choices the user changed in the preview, by line number.
  const [categoryOverride, setCategoryOverride] = useState<Record<number, string>>({});
  const [includeOverride, setIncludeOverride] = useState<Record<number, boolean>>({});
  const [view, setView] = useState<'merchant' | 'rows'>('merchant');
  // Choices to save as rules when importing, by merchant name.
  const [remember, setRemember] = useState<Record<string, RememberChoice>>({});
  // After changing one row in the "All rows" view: offer to do the same for the merchant's other rows.
  const [suggestion, setSuggestion] = useState<{ key: string; categoryId: string } | null>(null);

  async function loadFile(file: File) {
    setFileError(null);
    if (file.size > MAX_FILE_BYTES)
      return setFileError('That file is larger than 5 MB. Export a shorter date range.');
    const text = await file.text();
    const parsed = parseCsv(text);
    if (parsed.headers.length < 2 || parsed.rows.length === 0) {
      return setFileError("That doesn't look like a CSV with a header row and transactions.");
    }
    const map = detectColumns(parsed.headers);
    setFileName(file.name);
    setCsv(parsed);
    setMapping(map);
    setDateFormat(detectDateFormat(parsed.rows.map((r) => (map.date >= 0 ? (r[map.date] ?? '') : ''))));
    setPurchasesAre(map.amount >= 0 ? detectPurchaseSign(parsed.rows, map.amount) : 'positive');
    setCategoryOverride({});
    setIncludeOverride({});
    setRemember({});
    setSuggestion(null);
  }

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void loadFile(file);
    e.target.value = '';
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void loadFile(file);
  };

  const mappingReady =
    mapping !== null &&
    mapping.date >= 0 &&
    (mapping.amount >= 0 || (mapping.debit >= 0 && mapping.credit >= 0));

  const rows = useMemo(
    () => (csv && mapping && mappingReady ? buildRows(csv, mapping, { dateFormat, purchasesAre }) : []),
    [csv, mapping, mappingReady, dateFormat, purchasesAre],
  );

  // Existing expenses in the file's date range, to spot rows you've already entered.
  const dates = rows
    .map((r) => r.date)
    .filter((d): d is string => d !== null)
    .sort();
  const range = dates.length ? { start: dates[0], end: dates[dates.length - 1] } : null;
  const existing = useRangeExpenses(range);
  const duplicates = useMemo(() => findDuplicates(rows, existing.data ?? []), [rows, existing.data]);

  const cats = useMemo(() => categories.data ?? [], [categories.data]);
  const rules = useMemo(() => rulesQuery.data ?? [], [rulesQuery.data]);
  // What each row gets without your changes: your rules first, then the built-in guess.
  const auto = useMemo(() => {
    const map = new Map<number, { categoryId: string; source: Source }>();
    for (const r of rows) {
      const rule = findRule(r.description, paymentMethodId || null, rules);
      if (rule) {
        map.set(r.line, { categoryId: rule.category_id, source: { kind: 'rule', pattern: rule.pattern } });
        continue;
      }
      const guess = guessCategory(r, cats);
      map.set(r.line, { categoryId: guess, source: guess ? { kind: 'guess' } : { kind: 'none' } });
    }
    return map;
  }, [rows, rules, cats, paymentMethodId]);
  const keyOf = useMemo(() => new Map(rows.map((r) => [r.line, merchantKey(r.description)])), [rows]);
  const categoryOf = (line: number) => categoryOverride[line] ?? auto.get(line)?.categoryId ?? '';
  const categoryName = (id: string) => cats.find((c) => c.id === id)?.name ?? 'Uncategorized';
  const defaultInclude = (r: (typeof rows)[number]) =>
    !r.error && !duplicates.has(r.line) && !(skipCredits && r.kind === 'credit');
  const included = (r: (typeof rows)[number]) => !r.error && (includeOverride[r.line] ?? defaultInclude(r));

  const selected = rows.filter(included);

  // Rows grouped by merchant, biggest groups first.
  const groups = useMemo(() => {
    const byKey = new Map<string, typeof rows>();
    for (const r of rows) {
      if (r.error) continue;
      const key = keyOf.get(r.line) ?? '';
      byKey.set(key, [...(byKey.get(key) ?? []), r]);
    }
    return [...byKey.entries()]
      .map(([key, members]) => ({ key, rows: members }))
      .sort((a, b) => b.rows.length - a.rows.length || a.key.localeCompare(b.key));
  }, [rows, keyOf]);

  /** Note a category you chose for a merchant, to save as a rule on import (unless a rule already says so). */
  function rememberChoice(key: string, categoryId: string) {
    setRemember((prev) => {
      const next = { ...prev };
      const existing = findRule(key, paymentMethodId || null, rules);
      if (
        key.length < 2 ||
        !categoryId ||
        (existing?.pattern === key && existing.category_id === categoryId)
      ) {
        delete next[key];
      } else {
        next[key] = { categoryId, cardOnly: prev[key]?.cardOnly ?? false, on: prev[key]?.on ?? true };
      }
      return next;
    });
  }

  function setLinesCategory(lines: number[], categoryId: string) {
    setCategoryOverride((prev) => {
      const next = { ...prev };
      for (const line of lines) next[line] = categoryId;
      return next;
    });
  }

  function setGroupCategory(group: (typeof groups)[number], categoryId: string) {
    setLinesCategory(
      group.rows.map((r) => r.line),
      categoryId,
    );
    rememberChoice(group.key, categoryId);
  }

  function setRowCategory(line: number, categoryId: string) {
    setLinesCategory([line], categoryId);
    const key = keyOf.get(line) ?? '';
    const others = rows.filter((r) => !r.error && r.line !== line && keyOf.get(r.line) === key);
    setSuggestion(key && others.some((r) => categoryOf(r.line) !== categoryId) ? { key, categoryId } : null);
  }

  function applySuggestion() {
    if (!suggestion) return;
    const group = groups.find((g) => g.key === suggestion.key);
    if (group) setGroupCategory(group, suggestion.categoryId);
    setSuggestion(null);
  }

  const rememberList = Object.entries(remember);
  const rulesToSave = rememberList.filter(([, c]) => c.on);
  const selectedMethod = (methods.data ?? []).find((m) => m.id === paymentMethodId);
  const selectedTotal = selected.reduce((s, r) => s + (r.amount ?? 0), 0);
  const counts = {
    credits: rows.filter((r) => r.kind === 'credit').length,
    dupes: duplicates.size,
    errors: rows.filter((r) => r.error).length,
  };

  function handleImport() {
    const inputs: ExpenseInput[] = selected.map((r) => ({
      amount: r.amount!,
      spent_on: r.date!,
      note: r.description || null,
      category_id: categoryOf(r.line) || null,
      payment_method_id: paymentMethodId || null,
    }));
    importExpenses.mutate(inputs, {
      onSuccess: async (n) => {
        let saved = '';
        if (rulesToSave.length > 0) {
          try {
            await saveRules.mutateAsync(
              rulesToSave.map(([pattern, c]) => ({
                pattern,
                category_id: c.categoryId,
                payment_method_id: c.cardOnly && paymentMethodId ? paymentMethodId : null,
              })),
            );
            saved = ` and saved ${rulesToSave.length} ${rulesToSave.length === 1 ? 'rule' : 'rules'}`;
          } catch (err) {
            toast(`Expenses imported, but the rules couldn't be saved: ${(err as Error).message}`, 'error');
          }
        }
        toast(`Imported ${n} ${n === 1 ? 'expense' : 'expenses'}${saved}`);
        const ds = inputs.map((i) => i.spent_on).sort();
        const query = new URLSearchParams({ from: ds[0], to: ds[ds.length - 1] });
        if (paymentMethodId) query.set('pm', paymentMethodId);
        navigate(`/expenses?${query}`);
      },
      onError: (err) => toast(err.message, 'error'),
    });
  }

  const reset = () => {
    setCsv(null);
    setMapping(null);
    setFileName('');
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Import from CSV</h1>
        <p className="text-text-muted mt-1 text-sm">
          Download transactions from your bank or card's website as a CSV file, then add them here.
        </p>
      </div>

      {!csv ? (
        <Card>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              'flex flex-col items-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition',
              dragging ? 'border-primary bg-primary-soft' : 'border-border',
            )}
          >
            <div className="bg-sky grid size-14 place-items-center rounded-2xl">
              <FileUp className="size-6" />
            </div>
            <p className="mt-4 font-semibold">Drop a CSV file here</p>
            <p className="text-text-muted mt-1 text-sm">
              Works with Chase, Amex, Citi, Capital One and most banks.
            </p>
            <Button className="mt-5" onClick={() => fileInput.current?.click()}>
              <Upload className="size-4" />
              Choose file
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label="Choose a CSV file"
              onChange={onPick}
            />
          </div>
          {fileError && (
            <p role="alert" className="bg-danger-soft text-danger mt-4 rounded-xl px-4 py-3 text-sm">
              {fileError}
            </p>
          )}
          <p className="text-text-muted mt-4 flex items-center gap-2 text-xs">
            <ShieldCheck className="size-4 shrink-0" />
            The file is read in your browser. Only the rows you choose to import are saved.
          </p>
        </Card>
      ) : (
        <>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">
                {fileName} · {rows.length} rows
              </h2>
              <Button variant="ghost" size="sm" onClick={reset}>
                Choose another file
              </Button>
            </div>
            {csv.rows.length > MAX_IMPORT_ROWS && (
              <p className="text-warning mt-2 text-sm">
                Only the first {MAX_IMPORT_ROWS} rows are shown. Export a shorter date range to import the
                rest.
              </p>
            )}
            {mapping && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <ColumnSelect
                  label="Date column"
                  headers={csv.headers}
                  value={mapping.date}
                  onChange={(v) => setMapping({ ...mapping, date: v })}
                />
                <ColumnSelect
                  label="Description column"
                  headers={csv.headers}
                  value={mapping.description}
                  optional
                  onChange={(v) => setMapping({ ...mapping, description: v })}
                />
                {mapping.amount >= 0 || mapping.debit < 0 ? (
                  <ColumnSelect
                    label="Amount column"
                    headers={csv.headers}
                    value={mapping.amount}
                    onChange={(v) => setMapping({ ...mapping, amount: v })}
                  />
                ) : (
                  <>
                    <ColumnSelect
                      label="Money out (debit) column"
                      headers={csv.headers}
                      value={mapping.debit}
                      onChange={(v) => setMapping({ ...mapping, debit: v })}
                    />
                    <ColumnSelect
                      label="Money in (credit) column"
                      headers={csv.headers}
                      value={mapping.credit}
                      onChange={(v) => setMapping({ ...mapping, credit: v })}
                    />
                  </>
                )}
                <ColumnSelect
                  label="Bank's category column"
                  headers={csv.headers}
                  value={mapping.category}
                  optional
                  onChange={(v) => setMapping({ ...mapping, category: v })}
                />
                <Select
                  label="Date format"
                  value={dateFormat}
                  onChange={(e) => setDateFormat(e.target.value as DateFormat)}
                >
                  <option value="MDY">Month/Day/Year (12/31/2026)</option>
                  <option value="DMY">Day/Month/Year (31/12/2026)</option>
                  <option value="YMD">Year-Month-Day (2026-12-31)</option>
                </Select>
                {mapping.amount >= 0 && (
                  <Select
                    label="Purchases in this file are"
                    value={purchasesAre}
                    onChange={(e) => setPurchasesAre(e.target.value as 'negative' | 'positive')}
                  >
                    <option value="negative">Negative, e.g. -25.00 (Chase)</option>
                    <option value="positive">Positive, e.g. 25.00 (Amex)</option>
                  </Select>
                )}
                {(methods.data ?? []).length > 0 && (
                  <Select
                    label="Paid with (all rows)"
                    value={paymentMethodId}
                    onChange={(e) => setPaymentMethodId(e.target.value)}
                  >
                    <option value="">Not set</option>
                    {(methods.data ?? []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {paymentMethodLabel(m)}
                      </option>
                    ))}
                  </Select>
                )}
              </div>
            )}
            <label className="mt-4 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={skipCredits}
                onChange={(e) => {
                  setSkipCredits(e.target.checked);
                  setIncludeOverride({});
                }}
                className="size-4 accent-[var(--primary)]"
              />
              Skip card payments, refunds and other credits ({counts.credits})
            </label>
          </Card>

          {!mappingReady ? (
            <ErrorState message="Choose the date and amount columns to see a preview." />
          ) : (
            <Card className="p-0">
              <div className="border-border flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
                <div className="text-sm">
                  <span className="font-semibold">
                    {selected.length} of {rows.length} selected
                  </span>{' '}
                  · <span className="tabular-nums">{formatCurrency(selectedTotal)}</span>
                  {counts.dupes > 0 && (
                    <span className="text-text-muted ml-2">
                      · {counts.dupes} already in your expenses (unticked)
                    </span>
                  )}
                  {counts.errors > 0 && (
                    <span className="text-danger ml-2">· {counts.errors} can't be read</span>
                  )}
                </div>
                <Button onClick={handleImport} disabled={selected.length === 0 || importExpenses.isPending}>
                  {importExpenses.isPending
                    ? 'Importing…'
                    : `Import ${selected.length} ${selected.length === 1 ? 'expense' : 'expenses'}`}
                </Button>
              </div>
              <div className="border-border flex flex-col gap-3 border-b px-5 py-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-text-muted">Show</span>
                  {(
                    [
                      ['merchant', `By merchant (${groups.length})`],
                      ['rows', `All rows (${rows.length})`],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={view === value}
                      onClick={() => setView(value)}
                      className={cn(
                        'rounded-lg px-2.5 py-1 font-medium transition',
                        view === value
                          ? 'bg-primary-soft text-primary'
                          : 'text-text-muted hover:bg-surface-muted',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                  {rules.length > 0 && (
                    <span className="text-text-muted ml-auto text-xs">
                      {rows.filter((r) => !r.error && auto.get(r.line)?.source.kind === 'rule').length} rows
                      categorised by your rules
                    </span>
                  )}
                </div>

                {suggestion && view === 'rows' && (
                  <div
                    role="status"
                    className="bg-primary-soft flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-sm"
                  >
                    <Wand2 className="text-primary size-4 shrink-0" />
                    <span className="flex-1">
                      Use <span className="font-semibold">{categoryName(suggestion.categoryId)}</span> for
                      every <span className="font-semibold">{suggestion.key}</span> row and remember it?
                    </span>
                    <Button size="sm" onClick={applySuggestion}>
                      Apply to all
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setSuggestion(null)}>
                      Just this row
                    </Button>
                  </div>
                )}

                {rememberList.length > 0 && (
                  <div className="border-border rounded-xl border px-3 py-2">
                    <p className="text-sm font-semibold">
                      New rules <span className="text-text-muted font-normal">· saved when you import</span>
                    </p>
                    <ul className="mt-1 flex flex-col">
                      {rememberList.map(([key, c]) => (
                        <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1 text-sm">
                          <label className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={c.on}
                              onChange={(e) =>
                                setRemember({ ...remember, [key]: { ...c, on: e.target.checked } })
                              }
                              className="size-4 accent-[var(--primary)]"
                            />
                            <span className="truncate">
                              <span className="font-mono text-xs">{key}</span> → {categoryName(c.categoryId)}
                            </span>
                          </label>
                          {selectedMethod && (
                            <label className="text-text-muted flex items-center gap-2 text-xs">
                              <input
                                type="checkbox"
                                checked={c.cardOnly}
                                disabled={!c.on}
                                onChange={(e) =>
                                  setRemember({ ...remember, [key]: { ...c, cardOnly: e.target.checked } })
                                }
                                className="size-3.5 accent-[var(--primary)]"
                              />
                              Only for {paymentMethodLabel(selectedMethod)}
                            </label>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              <div className="max-h-[60vh] overflow-auto">
                {view === 'merchant' ? (
                  <table className="w-full text-sm sm:min-w-[640px]">
                    <thead className="bg-surface text-text-muted sticky top-0 z-[1] text-left text-xs">
                      <tr className="border-border border-b">
                        <th className="w-10 px-4 py-2 font-medium">
                          <span className="sr-only">Import</span>
                        </th>
                        <th className="px-2 py-2 font-medium">Merchant</th>
                        <th className="hidden px-2 py-2 text-right font-medium sm:table-cell">Amount</th>
                        <th className="hidden px-4 py-2 font-medium sm:table-cell">Category</th>
                        <th className="hidden px-2 py-2 font-medium sm:table-cell">Why</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groups.map((g) => {
                        const on = g.rows.filter(included);
                        const shown = on.length > 0 ? on : g.rows;
                        const total = shown.reduce((sum, r) => sum + (r.amount ?? 0), 0);
                        const catIds = new Set(shown.map((r) => categoryOf(r.line)));
                        const value = catIds.size === 1 ? [...catIds][0] : MIXED;
                        const chosen = g.rows.some((r) => r.line in categoryOverride);
                        const sources = new Set(g.rows.map((r) => JSON.stringify(auto.get(r.line)?.source)));
                        const source: Source =
                          sources.size === 1
                            ? (auto.get(g.rows[0].line)?.source ?? { kind: 'none' })
                            : { kind: 'guess' };
                        const label = g.key || 'No description';
                        return (
                          <tr
                            key={g.key}
                            className={cn(
                              'border-border border-b last:border-0',
                              on.length === 0 && 'text-text-muted',
                            )}
                          >
                            <td className="px-4 py-2">
                              <input
                                type="checkbox"
                                checked={on.length > 0}
                                ref={(el) => {
                                  if (el) el.indeterminate = on.length > 0 && on.length < g.rows.length;
                                }}
                                onChange={(e) => {
                                  const next = { ...includeOverride };
                                  for (const r of g.rows) next[r.line] = e.target.checked;
                                  setIncludeOverride(next);
                                }}
                                aria-label={`Import ${label} (${g.rows.length} rows)`}
                                className="size-4 accent-[var(--primary)]"
                              />
                            </td>
                            <td className="max-w-72 px-2 py-2">
                              <span className="block truncate font-semibold">
                                {label} <span className="text-text-muted font-normal">× {g.rows.length}</span>
                              </span>
                              <span className="text-text-muted block truncate text-xs">
                                {on.length < g.rows.length
                                  ? `${on.length} of ${g.rows.length} selected · `
                                  : ''}
                                <span className="tabular-nums sm:hidden">{formatCurrency(total)} · </span>
                                e.g. {g.rows[0].description}
                              </span>
                              <span className="mt-0.5 block sm:hidden">
                                <SourceBadge source={source} chosen={chosen} />
                              </span>
                              <span className="block sm:hidden">
                                <select
                                  aria-label={`Category for ${label}`}
                                  value={value}
                                  disabled={on.length === 0}
                                  onChange={(e) => setGroupCategory(g, e.target.value)}
                                  className="border-border bg-surface mt-1.5 w-full max-w-60 rounded-lg border px-2 py-1 text-sm disabled:opacity-60"
                                >
                                  {value === MIXED && (
                                    <option value={MIXED} disabled>
                                      Mixed
                                    </option>
                                  )}
                                  <option value="">Uncategorized</option>
                                  {cats.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name}
                                    </option>
                                  ))}
                                </select>
                              </span>
                            </td>
                            <td className="hidden px-2 py-2 text-right whitespace-nowrap tabular-nums sm:table-cell">
                              {formatCurrency(total)}
                            </td>
                            <td className="hidden px-4 py-2 sm:table-cell">
                              <select
                                aria-label={`Category for ${label}`}
                                value={value}
                                disabled={on.length === 0}
                                onChange={(e) => setGroupCategory(g, e.target.value)}
                                className="border-border bg-surface w-full max-w-48 rounded-lg border px-2 py-1 text-sm disabled:opacity-60"
                              >
                                {value === MIXED && (
                                  <option value={MIXED} disabled>
                                    Mixed
                                  </option>
                                )}
                                <option value="">Uncategorized</option>
                                {cats.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="hidden max-w-44 px-2 py-2 sm:table-cell">
                              <SourceBadge source={source} chosen={chosen} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="bg-surface text-text-muted sticky top-0 z-[1] text-left text-xs">
                      <tr className="border-border border-b">
                        <th className="w-10 px-4 py-2 font-medium">
                          <span className="sr-only">Import</span>
                        </th>
                        <th className="px-2 py-2 font-medium">Date</th>
                        <th className="px-2 py-2 font-medium">Description</th>
                        <th className="px-2 py-2 text-right font-medium">Amount</th>
                        <th className="px-4 py-2 font-medium">Category</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const on = included(r);
                        const note = r.error
                          ? r.error
                          : duplicates.has(r.line)
                            ? 'Already in your expenses'
                            : r.kind === 'credit'
                              ? 'Payment or refund'
                              : null;
                        return (
                          <tr
                            key={r.line}
                            className={cn('border-border border-b last:border-0', !on && 'text-text-muted')}
                          >
                            <td className="px-4 py-2">
                              <input
                                type="checkbox"
                                checked={on}
                                disabled={Boolean(r.error)}
                                onChange={(e) =>
                                  setIncludeOverride({ ...includeOverride, [r.line]: e.target.checked })
                                }
                                aria-label={`Import line ${r.line}: ${r.description}`}
                                className="size-4 accent-[var(--primary)]"
                              />
                            </td>
                            <td className="px-2 py-2 whitespace-nowrap tabular-nums">
                              {r.date ? shortDate(r.date) : '—'}
                            </td>
                            <td className="max-w-72 px-2 py-2">
                              <span className="block truncate">{r.description || '—'}</span>
                              {!note &&
                                auto.get(r.line)?.source.kind === 'rule' &&
                                !(r.line in categoryOverride) && (
                                  <span className="mt-0.5 block">
                                    <SourceBadge source={auto.get(r.line)!.source} chosen={false} />
                                  </span>
                                )}
                              {note && (
                                <span
                                  className={cn(
                                    'mt-0.5 inline-flex items-center gap-1 text-xs',
                                    r.error ? 'text-danger' : 'text-text-muted',
                                  )}
                                >
                                  {r.error && <AlertTriangle className="size-3" />}
                                  {note}
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">
                              {r.amount !== null
                                ? (r.kind === 'credit' ? '−' : '') + formatCurrency(r.amount)
                                : '—'}
                            </td>
                            <td className="px-4 py-2">
                              <select
                                aria-label={`Category for line ${r.line}`}
                                value={categoryOf(r.line)}
                                disabled={!on}
                                onChange={(e) => setRowCategory(r.line, e.target.value)}
                                className="border-border bg-surface w-full max-w-48 rounded-lg border px-2 py-1 text-sm disabled:opacity-60"
                              >
                                <option value="">Uncategorized</option>
                                {cats.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
