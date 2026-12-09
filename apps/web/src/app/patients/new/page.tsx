'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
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
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../../lib/auth';
import { ApiError, apiRequest } from '../../../lib/api-client';
import {
  buildDisplayLabelPreview,
  Patient,
  validatePreferredName,
  validateSurnameInitial,
} from '../../../lib/checklists';

export default function NewPatientPage() {
  const [preferredName, setPreferredName] = useState('');
  const [surnameInitial, setSurnameInitial] = useState('');
  const [formError, setFormError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { push } = useRouter();

  const preview = buildDisplayLabelPreview(preferredName, surnameInitial);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitError('');

    const nameError = validatePreferredName(preferredName);
    if (nameError) {
      setFormError(nameError);
      return;
    }
    const initialError = validateSurnameInitial(surnameInitial);
    if (initialError) {
      setFormError(initialError);
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiRequest<Patient>('/patients', {
        method: 'POST',
        body: {
          preferredName: preferredName.trim(),
          surnameInitial: surnameInitial.trim().toUpperCase(),
        },
      });
      push(`/patients?created=${encodeURIComponent(created.reference)}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setSubmitError(
        error instanceof Error ? error.message : 'Unable to create patient'
      );
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!isAuthenticated()) {
      push('/login');
      return;
    }

    if (!getUser()) {
      logout();
      push(SESSION_EXPIRED_PATH);
    }
  }, [push]);

  return (
    <div className="mx-auto w-full max-w-xl">
      <PageHeader
        title="New patient"
        description="Create a record using the preferred name and surname initial only."
        actions={
          <Button asChild variant="outline">
            <Link href="/patients">
              <ArrowLeft aria-hidden="true" />
              Back to patients
            </Link>
          </Button>
        }
      />

      <Card>
        <form onSubmit={handleSubmit} noValidate>
          <CardContent className="space-y-4 pt-4 sm:pt-6">
            {formError && (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}
            {submitError && (
              <Alert variant="destructive">
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="preferredName">Preferred name</Label>
              <Input
                id="preferredName"
                name="preferredName"
                value={preferredName}
                onChange={(event) => setPreferredName(event.target.value)}
                maxLength={30}
              />
              <p className="text-xs text-muted-foreground">
                Letters, hyphen or apostrophe, 2 to 30 characters.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="surnameInitial">Surname initial</Label>
              <Input
                id="surnameInitial"
                name="surnameInitial"
                value={surnameInitial}
                onChange={(event) => setSurnameInitial(event.target.value)}
                maxLength={1}
              />
              <p className="text-xs text-muted-foreground">
                A single letter A to Z.
              </p>
            </div>

            <div className="space-y-2" aria-live="polite">
              <span className="text-sm font-medium leading-none">
                Display label preview
              </span>
              <p className="text-sm text-muted-foreground">
                {preview || 'Enter a name to preview'}
              </p>
            </div>
          </CardContent>
          <CardFooter>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create patient'}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
