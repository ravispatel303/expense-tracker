import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState, type ReactNode } from 'react';
import { useAuth } from '../auth/useAuth';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { FullPageSpinner } from '../components/ui/Spinner';
import * as api from '../lib/api';
import { rememberedHousehold, rememberHousehold, setCurrentHousehold } from '../lib/household';
import { HouseholdContext, type HouseholdContextValue } from './useHousehold';

/**
 * Loads the households the user belongs to and picks the one to show: the last one
 * they chose on this device, otherwise their own. Everything below only renders
 * once a household is selected, so every data query is scoped to it.
 */
export function HouseholdProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const userId = user?.id ?? '';
  const query = useQuery({
    queryKey: ['households', userId],
    queryFn: () => api.listMyHouseholds(userId),
    enabled: Boolean(userId),
  });
  const [chosen, setChosen] = useState(rememberedHousehold);

  const households = query.data ?? [];
  const current =
    households.find((h) => h.id === chosen) ?? households.find((h) => h.role === 'owner') ?? households[0];
  // Must be set before the children render, because their queries read it.
  setCurrentHousehold(current?.id ?? null);

  if (query.isPending) return <FullPageSpinner />;
  if (!current) {
    return (
      <div className="grid min-h-dvh place-items-center p-5">
        <Card className="max-w-sm text-center">
          <p className="font-semibold">Couldn't load your household</p>
          <p className="text-text-muted mt-1 text-sm">
            {query.error instanceof Error ? query.error.message : 'Please try again in a moment.'}
          </p>
          <Button className="mt-4" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </Card>
      </div>
    );
  }

  const value: HouseholdContextValue = {
    households,
    current,
    switchTo(id) {
      if (id === current.id) return;
      rememberHousehold(id);
      setCurrentHousehold(id);
      // Drop the other household's cached data; the remount below refetches.
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'households' });
      setChosen(id);
    },
    async refresh() {
      const result = await query.refetch();
      return result.data ?? [];
    },
  };

  return (
    <HouseholdContext.Provider value={value}>
      {/* Remount the app when the household changes so nothing shows stale data. */}
      <Fragment key={current.id}>{children}</Fragment>
    </HouseholdContext.Provider>
  );
}
