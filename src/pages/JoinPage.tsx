import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Spinner } from '../components/ui/Spinner';
import { useToast } from '../components/ui/useToast';
import { useHousehold } from '../household/useHousehold';
import { acceptInvite, inviteInfo } from '../lib/api';

export function JoinPage() {
  const { token = '' } = useParams();
  const { refresh, switchTo } = useHousehold();
  const navigate = useNavigate();
  const toast = useToast();
  const info = useQuery({ queryKey: ['invite', token], queryFn: () => inviteInfo(token), retry: false });
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setJoining(true);
    setError(null);
    try {
      const householdId = await acceptInvite(token);
      await refresh();
      toast(`You joined ${info.data?.household_name ?? 'the household'}`);
      navigate('/', { replace: true });
      switchTo(householdId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join');
      setJoining(false);
    }
  }

  return (
    <div className="mx-auto max-w-md pt-6">
      <Card className="text-center">
        <span className="bg-primary-soft text-primary mx-auto grid size-12 place-items-center rounded-2xl">
          <Users className="size-6" />
        </span>
        {info.isPending ? (
          <div className="mt-6">
            <Spinner />
          </div>
        ) : info.data ? (
          <>
            <h1 className="mt-4 text-xl font-bold">Join {info.data.household_name}?</h1>
            <p className="text-text-muted mt-2 text-sm">
              {info.data.invited_by ? `${info.data.invited_by} invited you. ` : ''}
              You'll share expenses, budgets, categories, cards and recurring bills with its{' '}
              {info.data.member_count} {info.data.member_count === 1 ? 'member' : 'members'}.
            </p>
            <p className="text-text-muted mt-2 text-xs">
              Your own household stays private and you can switch between them.
            </p>
            {error && (
              <p role="alert" className="text-danger mt-3 text-sm">
                {error}
              </p>
            )}
            <div className="mt-6 flex justify-center gap-2">
              <Button variant="secondary" onClick={() => navigate('/')}>
                Not now
              </Button>
              <Button onClick={() => void join()} disabled={joining}>
                {joining ? 'Joining…' : 'Join household'}
              </Button>
            </div>
          </>
        ) : (
          <>
            <h1 className="mt-4 text-xl font-bold">This invite doesn't work</h1>
            <p className="text-text-muted mt-2 text-sm">
              It may have expired, been revoked or already been used. Ask for a new link.
            </p>
            <Link to="/" className="text-primary mt-6 inline-block text-sm font-semibold">
              Go to your dashboard
            </Link>
          </>
        )}
      </Card>
    </div>
  );
}
