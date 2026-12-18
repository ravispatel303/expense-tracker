import { AlertTriangle, FileUp, ShieldCheck, Upload } from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ErrorState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Select';
import { useToast } from '../components/ui/useToast';
import { paymentMethodLabel } from '../config/paymentMethods';
import { useCategories, useImportExpenses, usePaymentMethods, useRangeExpenses } from '../hooks/queries';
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
  const guessed = useMemo(() => new Map(rows.map((r) => [r.line, guessCategory(r, cats)])), [rows, cats]);
  const categoryOf = (line: number) => categoryOverride[line] ?? guessed.get(line) ?? '';
  const defaultInclude = (r: (typeof rows)[number]) =>
    !r.error && !duplicates.has(r.line) && !(skipCredits && r.kind === 'credit');
  const included = (r: (typeof rows)[number]) => !r.error && (includeOverride[r.line] ?? defaultInclude(r));

  const selected = rows.filter(included);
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
      onSuccess: (n) => {
        toast(`Imported ${n} ${n === 1 ? 'expense' : 'expenses'}`);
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
              <div className="max-h-[60vh] overflow-auto">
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
                              onChange={(e) =>
                                setCategoryOverride({ ...categoryOverride, [r.line]: e.target.value })
                              }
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
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
