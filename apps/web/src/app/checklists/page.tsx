'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../lib/auth';
import { ApiError, apiRequest } from '../../lib/api-client';
import { ChecklistRun, isActiveChecklist } from '../../lib/checklists';

function ChecklistList({
  checklists,
  emptyMessage,
}: {
  checklists: ChecklistRun[];
  emptyMessage: string;
}) {
  if (checklists.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;
  }

  return (
    <ul className="divide-y">
      {checklists.map((checklist) => (
        <li
          key={checklist.id}
          className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-base font-semibold leading-snug">
              {checklist.patient.displayLabel}
            </p>
            <p className="text-sm text-muted-foreground">
              {checklist.patient.reference}
            </p>
            <p className="text-sm text-muted-foreground">
              {checklist.template.name} (v{checklist.template.version})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{checklist.status}</Badge>
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/checklists/detail?checklist=${encodeURIComponent(checklist.id)}`}
              >
                View
              </Link>
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function ChecklistsPage() {
  const [checklists, setChecklists] = useState<ChecklistRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { push } = useRouter();

  const fetchChecklists = useCallback(async () => {
    setLoadError('');
    try {
      const data = await apiRequest<ChecklistRun[]>('/checklists');
      setChecklists(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load checklists'
      );
    } finally {
      setLoading(false);
    }
  }, [push]);

  useEffect(() => {
    if (!isAuthenticated()) {
      push('/login');
      return;
    }

    if (!getUser()) {
      logout();
      push(SESSION_EXPIRED_PATH);
      return;
    }

    fetchChecklists();
  }, [push, fetchChecklists]);

  const active = checklists.filter(isActiveChecklist);
  const closed = checklists.filter(
    (checklist) => !isActiveChecklist(checklist)
  );

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Infusion checklists"
        description="Every run, grouped by whether it is still open."
        actions={
          <Button asChild>
            <Link href="/checklists/new">
              <Plus aria-hidden="true" />
              New checklist
            </Link>
          </Button>
        }
      />

      {loadError && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Loading checklists...
        </p>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Active Checklists</CardTitle>
            </CardHeader>
            <CardContent>
              <ChecklistList
                checklists={active}
                emptyMessage="No active checklists found."
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Closed Checklists</CardTitle>
            </CardHeader>
            <CardContent>
              <ChecklistList
                checklists={closed}
                emptyMessage="No completed or cancelled checklists found."
              />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
