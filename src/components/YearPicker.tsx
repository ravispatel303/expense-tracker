import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useNow } from '../hooks/useNow';

interface YearPickerProps {
  year: number;
  onChange: (year: number) => void;
}

export function YearPicker({ year, onChange }: YearPickerProps) {
  const thisYear = useNow().getFullYear();
  return (
    <div className="border-border bg-surface inline-flex items-center gap-1 rounded-xl border p-1">
      <button
        type="button"
        onClick={() => onChange(year - 1)}
        aria-label="Previous year"
        className="text-text-muted hover:bg-surface-muted hover:text-text grid size-8 place-items-center rounded-lg"
      >
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-16 text-center text-sm font-semibold" aria-live="polite">
        {year}
      </span>
      <button
        type="button"
        onClick={() => onChange(year + 1)}
        aria-label="Next year"
        className="text-text-muted hover:bg-surface-muted hover:text-text grid size-8 place-items-center rounded-lg"
      >
        <ChevronRight className="size-4" />
      </button>
      {year !== thisYear && (
        <button
          type="button"
          onClick={() => onChange(thisYear)}
          className="text-primary hover:bg-primary-soft rounded-lg px-2.5 py-1 text-xs font-semibold"
        >
          This year
        </button>
      )}
    </div>
  );
}
