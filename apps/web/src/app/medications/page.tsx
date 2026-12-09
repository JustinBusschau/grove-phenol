'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../lib/auth';
import { ApiError, apiRequest } from '../../lib/api-client';

interface Medication {
  id: string;
  name: string;
  description?: string | null;
  concentration: string;
  unit: string;
  isActive: boolean;
  _count?: { processTemplates: number };
}

export default function MedicationsPage() {
  const [medications, setMedications] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const { push } = useRouter();

  const fetchMedications = useCallback(async () => {
    setLoadError('');
    try {
      const data = await apiRequest<Medication[]>('/medications');
      setMedications(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load medications'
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
    const userData = getUser();
    if (!userData) {
      logout();
      push(SESSION_EXPIRED_PATH);
      return;
    }
    setIsAdmin(userData.role === 'ADMIN');
    fetchMedications();
  }, [push, fetchMedications]);

  const handleDeactivate = async (id: string) => {
    setActionError('');
    try {
      await apiRequest(`/medications/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await fetchMedications();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to deactivate medication'
      );
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Medications"
        description="Active medications available for process templates. Deactivated medications are hidden."
        actions={
          <Button asChild>
            <Link href="/medications/new">
              <Plus aria-hidden="true" />
              New medication
            </Link>
          </Button>
        }
      />

      {loadError && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}
      {actionError && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Loading medications...
        </p>
      ) : medications.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No active medications found.
        </p>
      ) : (
        <div className="space-y-3">
          {medications.map((med) => (
            <Card key={med.id}>
              <CardContent className="space-y-3 pt-4 sm:pt-6">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold leading-snug">
                      {med.name}
                    </h2>
                    <Badge variant="secondary">
                      {med.concentration} {med.unit}
                    </Badge>
                  </div>
                  {med.description && (
                    <p className="text-sm text-muted-foreground">
                      {med.description}
                    </p>
                  )}
                  {typeof med._count?.processTemplates === 'number' && (
                    <p className="text-sm text-muted-foreground">
                      Active templates: {med._count.processTemplates}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 border-t pt-3">
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/medications/edit?medication=${encodeURIComponent(
                        med.id
                      )}`}
                    >
                      Edit
                    </Link>
                  </Button>
                  {isAdmin && (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => void handleDeactivate(med.id)}
                    >
                      Deactivate
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
