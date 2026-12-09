'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useCallback,
  useEffect,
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
import { Checkbox } from '@/components/ui/checkbox';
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
import { Consumable } from '../../../lib/checklists';

function EditConsumable() {
  const searchParams = useSearchParams();
  const consumableId = searchParams.get('consumable');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [stockCount, setStockCount] = useState('0');
  const [trackingMode, setTrackingMode] = useState<'DISCRETE' | 'CONTINUOUS'>(
    'DISCRETE'
  );
  const [isInUse, setIsInUse] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { push } = useRouter();

  const fetchConsumable = useCallback(async () => {
    if (!consumableId) return;
    setLoadError('');
    try {
      const data = await apiRequest<Consumable>(
        `/consumables/${encodeURIComponent(consumableId)}`
      );
      setName(data.name);
      setDescription(data.description ?? '');
      setStockCount(String(data.stockCount));
      setTrackingMode(data.trackingMode ?? 'DISCRETE');
      setIsInUse(data.isInUse ?? false);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load consumable'
      );
    } finally {
      setLoading(false);
    }
  }, [consumableId, push]);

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
    if (userData.role !== 'ADMIN') {
      setLoadError('Only administrators can edit consumables.');
      setLoading(false);
      return;
    }
    if (!consumableId) {
      setLoadError('No consumable was selected.');
      setLoading(false);
      return;
    }
    fetchConsumable();
  }, [consumableId, fetchConsumable, push]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitError('');

    if (!consumableId) return;
    if (!name.trim()) {
      setFormError('Consumable name is required.');
      return;
    }
    const parsedStock = Number(stockCount);
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      setFormError('Stock must be a whole number of 0 or more.');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest(`/consumables/${encodeURIComponent(consumableId)}`, {
        method: 'PUT',
        body: {
          name: name.trim(),
          description: description.trim() || null,
          stockCount: parsedStock,
          trackingMode,
          isInUse: trackingMode === 'CONTINUOUS' ? isInUse : false,
        },
      });
      push('/consumables');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setSubmitError(
        error instanceof Error ? error.message : 'Unable to update consumable'
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-xl">
      <PageHeader
        title="Edit consumable"
        description="Rename or re-count a consumable. Existing runs keep the names recorded at the time."
        actions={
          <Button asChild variant="outline">
            <Link href="/consumables">
              <ArrowLeft aria-hidden="true" />
              Back to consumables
            </Link>
          </Button>
        }
      />

      {loadError && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {loading && !loadError ? (
        <p className="text-sm text-muted-foreground">Loading consumable...</p>
      ) : null}

      {!loading && !loadError && (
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
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={120}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Description (optional)</Label>
                <Textarea
                  id="description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={500}
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="trackingMode">Tracking type</Label>
                <NativeSelect
                  id="trackingMode"
                  value={trackingMode}
                  onChange={(event) =>
                    setTrackingMode(
                      event.target.value as 'DISCRETE' | 'CONTINUOUS'
                    )
                  }
                  disabled={submitting}
                >
                  <option value="DISCRETE">
                    Discrete (counted per treatment)
                  </option>
                  <option value="CONTINUOUS">
                    Continuous supply (cream/tape, in use until depleted)
                  </option>
                </NativeSelect>
              </div>

              <div className="space-y-2">
                <Label htmlFor="stockCount">
                  {trackingMode === 'CONTINUOUS'
                    ? 'Total units on hand (including any in-use unit)'
                    : 'Stock count'}
                </Label>
                <Input
                  id="stockCount"
                  type="number"
                  min="0"
                  step="1"
                  value={stockCount}
                  onChange={(event) => setStockCount(event.target.value)}
                  required
                />
              </div>

              {trackingMode === 'CONTINUOUS' && (
                <div className="flex min-h-[44px] items-center gap-2">
                  <Checkbox
                    id="isInUse"
                    checked={isInUse}
                    onCheckedChange={(checked) => setIsInUse(checked === true)}
                    disabled={submitting}
                  />
                  <Label htmlFor="isInUse" className="font-normal">
                    One unit is currently in use
                  </Label>
                </div>
              )}
            </CardContent>
            <CardFooter>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Saving...' : 'Save consumable'}
              </Button>
            </CardFooter>
          </form>
        </Card>
      )}
    </div>
  );
}

export default function EditConsumablePage() {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Loading...
        </p>
      }
    >
      <EditConsumable />
    </Suspense>
  );
}
