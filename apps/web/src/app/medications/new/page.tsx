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
import { Textarea } from '@/components/ui/textarea';
import { SESSION_EXPIRED_PATH } from '../../../lib/auth';
import { getErrorMessage } from '../../../lib/api-error';
import { ApiError, apiRequest } from '../../../lib/api-client';
import { requireSession } from '../../../lib/session';

export default function NewMedicationPage() {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [concentration, setConcentration] = useState('');
  const [unit, setUnit] = useState('');
  const [formError, setFormError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { push } = useRouter();

  useEffect(() => {
    const userData = requireSession(push);
    if (!userData) return;
    if (userData.role !== 'ADMIN') {
      setLoadError('Only administrators can add medications.');
    }
  }, [push]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitError('');

    if (!name.trim() || !concentration.trim() || !unit.trim()) {
      setFormError('Name, concentration and unit are required.');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/medications', {
        method: 'POST',
        body: {
          name: name.trim(),
          concentration: concentration.trim(),
          unit: unit.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
        },
      });
      push('/medications');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setSubmitError(getErrorMessage(error, 'Unable to create medication'));
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-xl">
      <PageHeader
        title="New medication"
        description="Add an active medication that can be linked to process templates."
        actions={
          <Button asChild variant="outline">
            <Link href="/medications">
              <ArrowLeft aria-hidden="true" />
              Back to medications
            </Link>
          </Button>
        }
      />

      {loadError ? (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : (
        <Card>
        <form onSubmit={handleSubmit}>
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
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Description (optional)</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={1000}
                rows={3}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="concentration">Concentration</Label>
              <Input
                id="concentration"
                value={concentration}
                onChange={(e) => setConcentration(e.target.value)}
                maxLength={120}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="unit">Unit</Label>
              <Input
                id="unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                maxLength={32}
                required
              />
            </div>
          </CardContent>
          <CardFooter>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create medication'}
            </Button>
          </CardFooter>
        </form>
      </Card>
      )}
    </div>
  );
}
