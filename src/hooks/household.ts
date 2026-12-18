import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as api from '../lib/api';

export function useMembers(householdId: string) {
  return useQuery({ queryKey: ['members', householdId], queryFn: () => api.listMembers(householdId) });
}

export function useInvites(householdId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['invites', householdId],
    queryFn: () => api.listInvites(householdId),
    enabled,
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return (...prefixes: string[]) => Promise.all(prefixes.map((p) => qc.invalidateQueries({ queryKey: [p] })));
}

export function useCreateInvite(householdId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (email: string | null) => api.createInvite(householdId, email),
    onSuccess: () => invalidate('invites'),
  });
}

export function useDeleteInvite() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: api.deleteInvite, onSuccess: () => invalidate('invites') });
}

export function useRemoveMember(householdId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (userId: string) => api.removeMember(householdId, userId),
    onSuccess: () => invalidate('members'),
  });
}

export function useRenameHousehold(householdId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (name: string) => api.renameHousehold(householdId, name),
    onSuccess: () => invalidate('households'),
  });
}
