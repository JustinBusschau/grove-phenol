'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../lib/auth';
import { ApiError, apiRequest } from '../../lib/api-client';
import { Patient } from '../../lib/checklists';

export default function PatientsPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { push } = useRouter();

  const fetchPatients = useCallback(async () => {
    setLoadError('');
    try {
      const data = await apiRequest<Patient[]>('/patients?status=ACTIVE');
      setPatients(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load patients'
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

    fetchPatients();
  }, [push, fetchPatients]);

  const filteredPatients = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return patients;
    return patients.filter(
      (patient) =>
        patient.displayLabel.toLowerCase().includes(search) ||
        patient.reference.toLowerCase().includes(search)
    );
  }, [patients, query]);

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader
        title="Patients"
        description="Active patients you can run checklists for."
        actions={
          <Button asChild>
            <Link href="/patients/new">
              <Plus aria-hidden="true" />
              New patient
            </Link>
          </Button>
        }
      />

      {loadError && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      <div className="mb-4 space-y-2">
        <Label htmlFor="patientSearch">Search patients</Label>
        <Input
          id="patientSearch"
          name="patientSearch"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by display label or reference"
          autoComplete="off"
        />
      </div>

      <Card>
        <CardContent className="p-0 sm:p-0">
          {loading ? (
            <p className="p-4 text-sm text-muted-foreground">
              Loading patients...
            </p>
          ) : filteredPatients.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              {patients.length === 0
                ? 'No active patients found. '
                : 'No active patients match that search. '}
              <Link
                href="/patients/new"
                className="text-primary underline-offset-4 hover:underline"
              >
                Create a patient
              </Link>
              .
            </p>
          ) : (
            <ul className="divide-y">
              {filteredPatients.map((patient) => (
                <li
                  key={patient.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-base font-semibold leading-snug">
                      {patient.displayLabel}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {patient.reference}
                    </p>
                  </div>
                  <Badge variant="secondary">{patient.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
