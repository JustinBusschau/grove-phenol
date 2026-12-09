'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../../lib/auth';
import { ApiError, apiRequest } from '../../../lib/api-client';
import { Patient, ProcessTemplate } from '../../../lib/checklists';

interface CreateChecklistResponse {
  id: string;
}

export default function NewChecklistPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [templates, setTemplates] = useState<ProcessTemplate[]>([]);
  const [patientQuery, setPatientQuery] = useState('');
  const [patientId, setPatientId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { push } = useRouter();

  const fetchOptions = useCallback(async () => {
    setLoadError('');
    try {
      const [patientData, templateData] = await Promise.all([
        apiRequest<Patient[]>('/patients?status=ACTIVE'),
        apiRequest<ProcessTemplate[]>('/process-templates'),
      ]);
      setPatients(patientData);
      setTemplates(templateData.filter((template) => template.isActive));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load form options'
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

    fetchOptions();
  }, [push, fetchOptions]);

  const filteredPatients = useMemo(() => {
    const query = patientQuery.trim().toLowerCase();
    if (!query) return patients;
    return patients.filter(
      (patient) =>
        patient.displayLabel.toLowerCase().includes(query) ||
        patient.reference.toLowerCase().includes(query)
    );
  }, [patientQuery, patients]);

  const selectedPatient = patients.find((patient) => patient.id === patientId);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError('');

    if (!patientId) {
      setSubmitError('Select an existing patient from the search results.');
      return;
    }
    if (!templateId) {
      setSubmitError('Select an existing process template.');
      return;
    }

    setSubmitting(true);
    try {
      const body = {
        patientId,
        templateId,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      };
      const created = await apiRequest<CreateChecklistResponse>('/checklists', {
        method: 'POST',
        body,
      });
      push(`/checklists/detail?checklist=${encodeURIComponent(created.id)}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setSubmitError(
        error instanceof Error ? error.message : 'Unable to create checklist'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-xl">
      <PageHeader
        title="New infusion checklist"
        description="Choose an existing patient and an active process template."
        actions={
          <Button asChild variant="outline">
            <Link href="/checklists">
              <ArrowLeft aria-hidden="true" />
              Back to checklists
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
        <p className="text-sm text-muted-foreground">Loading form options...</p>
      ) : (
        <Card>
          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-5 pt-4 sm:pt-6">
              <div className="space-y-2">
                <Label htmlFor="patientQuery">Find a patient</Label>
                <Input
                  id="patientQuery"
                  name="patientQuery"
                  value={patientQuery}
                  onChange={(event) => setPatientQuery(event.target.value)}
                  placeholder="Search by display label or reference"
                  autoComplete="off"
                />
                {patients.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No active patients exist.{' '}
                    <Link
                      href="/patients/new"
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      Create a patient
                    </Link>{' '}
                    first.
                  </p>
                ) : filteredPatients.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No active patients match that search.{' '}
                    <Link
                      href="/patients/new"
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      Create a patient
                    </Link>
                    .
                  </p>
                ) : (
                  <ul className="max-h-60 divide-y overflow-y-auto rounded-md border">
                    {filteredPatients.map((patient) => (
                      <li key={patient.id}>
                        <label className="flex min-h-touch cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                          <input
                            type="radio"
                            name="patientId"
                            value={patient.id}
                            checked={patientId === patient.id}
                            onChange={() => setPatientId(patient.id)}
                            className="h-4 w-4 accent-primary"
                          />
                          <span>
                            {patient.displayLabel} ({patient.reference})
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                {selectedPatient && (
                  <p className="text-sm text-muted-foreground">
                    Selected: {selectedPatient.displayLabel} (
                    {selectedPatient.reference})
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="templateId">Process template</Label>
                {templates.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No active process templates exist.{' '}
                    <Link
                      href="/process-templates/new"
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      Create a process template
                    </Link>{' '}
                    first.
                  </p>
                ) : (
                  <NativeSelect
                    id="templateId"
                    name="templateId"
                    value={templateId}
                    onChange={(event) => setTemplateId(event.target.value)}
                  >
                    <option value="">Select a template</option>
                    {templates.map((template) => (
                      <option key={template.id} value={template.id}>
                        {template.name} (v{template.version})
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="notes">Notes (optional)</Label>
                <Textarea
                  id="notes"
                  name="notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={1000}
                  rows={4}
                />
                <p className="text-xs text-muted-foreground">
                  Do not record identifying patient information in notes.
                </p>
              </div>

              {submitError && (
                <Alert variant="destructive">
                  <AlertDescription>{submitError}</AlertDescription>
                </Alert>
              )}
            </CardContent>
            <CardFooter>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Creating...' : 'Create Checklist'}
              </Button>
            </CardFooter>
          </form>
        </Card>
      )}
    </div>
  );
}
