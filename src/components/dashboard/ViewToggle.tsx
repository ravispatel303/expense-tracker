import { cn } from '../../lib/cn';
import type { DashboardView } from '../../hooks/useDashboardView';

interface ViewToggleProps {
  view: DashboardView;
  onChange: (view: DashboardView) => void;
}

/** Segmented "Month | Year" switch. */
export function ViewToggle({ view, onChange }: ViewToggleProps) {
  return (
    <div
      role="group"
      aria-label="Dashboard period"
      className="border-border bg-surface inline-flex rounded-xl border p-1"
    >
      {(['month', 'year'] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          onClick={() => onChange(v)}
          className={cn(
            'rounded-lg px-3.5 py-1.5 text-sm font-semibold capitalize transition',
            view === v ? 'bg-primary-soft text-primary' : 'text-text-muted hover:text-text',
          )}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
