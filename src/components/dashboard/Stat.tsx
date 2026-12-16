import { TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Card } from '../ui/Card';
import { Skeleton } from '../ui/EmptyState';

interface StatProps {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  tint: string;
  detail?: ReactNode;
  loading?: boolean;
}

/** Summary card: pastel icon, label, big value and an optional detail line. */
export function Stat({ label, value, icon: Icon, tint, detail, loading }: StatProps) {
  return (
    <Card>
      <div className={cn('text-text mb-4 grid size-10 place-items-center rounded-xl', tint)}>
        <Icon className="size-5" />
      </div>
      <p className="text-text-muted text-sm">{label}</p>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-24" />
      ) : (
        <p className="mt-1 truncate text-xl font-bold tracking-tight tabular-nums sm:text-2xl">{value}</p>
      )}
      {detail && !loading && <div className="text-text-muted mt-1 text-xs">{detail}</div>}
    </Card>
  );
}

/** "↑ 12% more than Nov 1–3": a percentage change in words, with an arrow. */
export function Change({ value, against }: { value: number | null; against: string }) {
  if (value === null) return <span>No spending in {against}</span>;
  const up = value > 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="size-3.5" />
      {Math.abs(value).toFixed(0)}% {up ? 'more' : 'less'} than {against}
    </span>
  );
}
