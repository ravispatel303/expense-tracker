import { Check, Copy, Link2, LogOut, Trash2, UserMinus, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/useAuth';
import {
  useCreateInvite,
  useDeleteInvite,
  useInvites,
  useMembers,
  useRemoveMember,
  useRenameHousehold,
} from '../../hooks/household';
import { memberLabel, useHousehold } from '../../household/useHousehold';
import { removeMember } from '../../lib/api';
import type { HouseholdMember } from '../../types';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { useToast } from '../ui/useToast';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const inviteLink = (token: string) => `${window.location.origin}/join/${token}`;
const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(iso));

export function HouseholdCard() {
  const { user } = useAuth();
  const { households, current, switchTo, refresh } = useHousehold();
  const toast = useToast();
  const isOwner = current.role === 'owner';
  const { data: members = [] } = useMembers(current.id);
  const { data: invites = [] } = useInvites(current.id, isOwner);
  const createInvite = useCreateInvite(current.id);
  const deleteInvite = useDeleteInvite();
  const remove = useRemoveMember(current.id);
  const rename = useRenameHousehold(current.id);

  const [name, setName] = useState(current.name);
  const [inviteEmail, setInviteEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [removing, setRemoving] = useState<HouseholdMember | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleRename(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 60 || trimmed === current.name) return;
    try {
      await rename.mutateAsync(trimmed);
      toast('Household renamed');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not rename', 'error');
    }
  }

  async function handleInvite(e: FormEvent) {
    e.preventDefault();
    const email = inviteEmail.trim();
    if (email && !EMAIL_RE.test(email)) return setEmailError('Enter a valid email, or leave it empty.');
    setEmailError(null);
    try {
      const invite = await createInvite.mutateAsync(email || null);
      setInviteEmail('');
      await copy(invite.token);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create the invite', 'error');
    }
  }

  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(inviteLink(token));
      setCopied(token);
      toast('Invite link copied');
    } catch {
      toast('Copy the link from the list below');
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    try {
      await remove.mutateAsync(removing.user_id);
      toast(`${memberLabel(removing, user?.id)} was removed`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove', 'error');
    } finally {
      setRemoving(null);
    }
  }

  async function confirmLeave() {
    if (!user) return;
    setBusy(true);
    try {
      await removeMember(current.id, user.id);
      const remaining = await refresh();
      const own = remaining.find((h) => h.role === 'owner') ?? remaining[0];
      if (own) switchTo(own.id);
      toast(`You left ${current.name}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not leave', 'error');
      setBusy(false);
      setLeaving(false);
    }
  }

  return (
    <Card>
      <div className="flex items-center gap-2">
        <Users className="text-primary size-5" />
        <h2 className="font-semibold">Household</h2>
      </div>
      <p className="text-text-muted mt-1 text-sm">
        Everyone in a household shares the same expenses, budgets, categories, cards and recurring bills.
      </p>

      {households.length > 1 && (
        <div className="mt-4">
          <Select label="Showing" value={current.id} onChange={(e) => switchTo(e.target.value)}>
            {households.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
                {h.role === 'owner' ? ' (yours)' : ''}
              </option>
            ))}
          </Select>
        </div>
      )}

      {isOwner ? (
        <form onSubmit={handleRename} className="mt-4 flex items-end gap-2">
          <div className="flex-1">
            <Input label="Name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <Button
            type="submit"
            variant="secondary"
            disabled={rename.isPending || !name.trim() || name.trim() === current.name}
          >
            Save
          </Button>
        </form>
      ) : (
        <p className="mt-4 text-sm">
          You're a member of <span className="font-semibold">{current.name}</span>.
        </p>
      )}

      <h3 className="mt-6 text-sm font-semibold">Members</h3>
      <ul className="divide-border mt-2 divide-y">
        {members.map((m) => (
          <li key={m.user_id} className="flex items-center gap-3 py-2.5">
            <span className="bg-primary-soft text-primary grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold uppercase">
              {(m.email ?? '?').slice(0, 1)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                {m.email ?? 'Member'}
                {m.user_id === user?.id && <span className="text-text-muted font-normal"> (you)</span>}
              </span>
              <span className="text-text-muted text-xs">{m.role === 'owner' ? 'Owner' : 'Member'}</span>
            </span>
            {isOwner && m.user_id !== user?.id && (
              <Button
                variant="danger-ghost"
                size="sm"
                onClick={() => setRemoving(m)}
                aria-label={`Remove ${m.email}`}
              >
                <UserMinus className="size-4" />
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>

      {isOwner && (
        <>
          <h3 className="mt-6 text-sm font-semibold">Invite someone</h3>
          <p className="text-text-muted mt-1 text-xs">
            Create a link and send it to them yourself. It works once and expires after 7 days.
          </p>
          <form
            onSubmit={handleInvite}
            noValidate
            className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <Input
                label="Their email (optional)"
                type="email"
                placeholder="name@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                error={emailError}
              />
            </div>
            <Button type="submit" disabled={createInvite.isPending}>
              <Link2 className="size-4" />
              Create invite link
            </Button>
          </form>

          {invites.length > 0 && (
            <ul className="mt-3 flex flex-col gap-2">
              {invites.map((inv) => (
                <li key={inv.id} className="bg-surface-muted flex items-center gap-2 rounded-xl px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-xs" title={inviteLink(inv.token)}>
                      {inviteLink(inv.token)}
                    </span>
                    <span className="text-text-muted text-xs">
                      {inv.email ? `For ${inv.email} · ` : 'Anyone with the link · '}
                      expires {shortDate(inv.expires_at)}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void copy(inv.token)}
                    aria-label="Copy invite link"
                  >
                    {copied === inv.token ? <Check className="size-4" /> : <Copy className="size-4" />}
                  </Button>
                  <Button
                    variant="danger-ghost"
                    size="sm"
                    onClick={() => deleteInvite.mutate(inv.id)}
                    aria-label="Revoke invite link"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {!isOwner && (
        <Button variant="secondary" className="mt-6" onClick={() => setLeaving(true)}>
          <LogOut className="size-4" />
          Leave household
        </Button>
      )}

      <ConfirmDialog
        open={removing !== null}
        title="Remove member?"
        message={`${removing?.email ?? 'They'} will lose access to this household straight away. Expenses they added stay.`}
        confirmLabel="Remove"
        busy={remove.isPending}
        onConfirm={() => void confirmRemove()}
        onCancel={() => setRemoving(null)}
      />
      <ConfirmDialog
        open={leaving}
        title={`Leave ${current.name}?`}
        message="You'll stop seeing its expenses. Anything you added stays with the household. You can rejoin with a new invite link."
        confirmLabel="Leave"
        busy={busy}
        onConfirm={() => void confirmLeave()}
        onCancel={() => setLeaving(false)}
      />
    </Card>
  );
}
