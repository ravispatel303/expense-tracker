import { createContext, useContext } from 'react';
import type { Household } from '../types';

export interface HouseholdContextValue {
  households: Household[];
  current: Household;
  switchTo: (id: string) => void;
  /** Reload the list of households (after joining or leaving one). */
  refresh: () => Promise<Household[]>;
}

export const HouseholdContext = createContext<HouseholdContextValue | null>(null);

export function useHousehold(): HouseholdContextValue {
  const ctx = useContext(HouseholdContext);
  if (!ctx) throw new Error('useHousehold must be used inside <HouseholdProvider>');
  return ctx;
}

/** A short name for a member: "You", or the part of their email before "@". */
export function memberLabel(member: { user_id: string; email: string | null }, myId: string | undefined) {
  if (member.user_id === myId) return 'You';
  return member.email?.split('@')[0] || 'Member';
}
