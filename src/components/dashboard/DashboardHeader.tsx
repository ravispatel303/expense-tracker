import type { ReactNode } from 'react';
import { displayNameOf, useAuth } from '../../auth/useAuth';
import { useNow } from '../../hooks/useNow';
import type { DashboardView } from '../../hooks/useDashboardView';
import { greeting } from '../../lib/format';
import { ViewToggle } from './ViewToggle';

interface DashboardHeaderProps {
  view: DashboardView;
  onViewChange: (view: DashboardView) => void;
  /** The month or year picker. */
  picker: ReactNode;
}

export function DashboardHeader({ view, onViewChange, picker }: DashboardHeaderProps) {
  const { user } = useAuth();
  const now = useNow();
  const name = displayNameOf(user);
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
        {greeting(now)}
        {name ? `, ${name}` : ''} 👋
      </h1>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <ViewToggle view={view} onChange={onViewChange} />
        {picker}
      </div>
    </div>
  );
}
