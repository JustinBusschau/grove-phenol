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
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../lib/auth';
import { ApiError, apiRequest } from '../../lib/api-client';
import { Consumable } from '../../lib/checklists';

export default function ConsumablesPage() {
  const [consumables, setConsumables] = useState<Consumable[]>([]);
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [inUseDrafts, setInUseDrafts] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const { push } = useRouter();

  const fetchConsumables = useCallback(async () => {
    setLoadError('');
    try {
      const data = await apiRequest<Consumable[]>('/consumables');
      setConsumables(data);
      setStockDrafts(
        Object.fromEntries(
          data.map((consumable) => [
            consumable.id,
            String(consumable.stockCount),
          ])
        )
      );
      setInUseDrafts(
        Object.fromEntries(
          data.map((consumable) => [consumable.id, consumable.isInUse ?? false])
        )
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load consumables'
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
    fetchConsumables();
  }, [push, fetchConsumables]);

  const updateStock = async (consumable: Consumable) => {
    const draft = stockDrafts[consumable.id] ?? '';
    const stockCount = Number(draft);
    if (!Number.isInteger(stockCount) || stockCount < 0) {
      setActionError('Stock must be a whole number of 0 or more.');
      return;
    }

    setActionError('');
    setActionMessage('');
    setSavingId(consumable.id);
    try {
      await apiRequest(
        `/consumables/${encodeURIComponent(consumable.id)}/stock`,
        {
          method: 'PUT',
          body: {
            stockCount,
            ...(consumable.trackingMode === 'CONTINUOUS'
              ? { isInUse: inUseDrafts[consumable.id] ?? false }
              : {}),
          },
        }
      );
      setActionMessage(`Stock for ${consumable.name} updated.`);
      await fetchConsumables();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error ? error.message : 'Unable to update stock'
      );
    } finally {
      setSavingId(null);
    }
  };

  const handleDeactivate = async (id: string) => {
    setActionError('');
    setActionMessage('');
    try {
      await apiRequest(`/consumables/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await fetchConsumables();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to deactivate consumable'
      );
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Consumables"
        description="Stock cupboard for consumables. Discrete items are deducted per treatment, while continuous supplies such as cream and tape are tracked as in use or spare."
        actions={
          isAdmin && (
            <Button asChild>
              <Link href="/consumables/new">
                <Plus aria-hidden="true" />
                New consumable
              </Link>
            </Button>
          )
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
      {actionMessage && (
        <Alert variant="success" className="mb-4">
          <AlertDescription>{actionMessage}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Loading consumables...
        </p>
      ) : consumables.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No active consumables found.
        </p>
      ) : (
        <div className="space-y-3">
          {consumables.map((consumable) => (
            <Card key={consumable.id}>
              <CardContent className="space-y-4 pt-4 sm:pt-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <h2 className="text-base font-semibold leading-snug">
                      {consumable.name}
                    </h2>
                    {consumable.description && (
                      <p className="text-sm text-muted-foreground">
                        {consumable.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Badge variant="outline">
                        {consumable.trackingMode === 'CONTINUOUS'
                          ? 'Continuous supply'
                          : 'Discrete per treatment'}
                      </Badge>
                      {consumable.trackingMode === 'CONTINUOUS' && (
                        <Badge
                          variant={consumable.isInUse ? 'warning' : 'secondary'}
                        >
                          {consumable.isInUse
                            ? '1 currently in use'
                            : 'None in use'}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold leading-none tabular-nums">
                      {consumable.stockCount}
                    </div>
                    <div className="text-xs text-muted-foreground">in stock</div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`stock-${consumable.id}`}>
                    Stock count for {consumable.name}
                  </Label>
                  <div className="flex flex-wrap items-end gap-2">
                    <Input
                      id={`stock-${consumable.id}`}
                      type="number"
                      min="0"
                      step="1"
                      className="max-w-28"
                      value={stockDrafts[consumable.id] ?? ''}
                      onChange={(event) =>
                        setStockDrafts((current) => ({
                          ...current,
                          [consumable.id]: event.target.value,
                        }))
                      }
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={savingId === consumable.id}
                      onClick={() => void updateStock(consumable)}
                    >
                      {savingId === consumable.id
                        ? 'Saving...'
                        : 'Save stock'}
                    </Button>
                  </div>
                  {consumable.trackingMode === 'CONTINUOUS' && (
                    <div className="flex min-h-[44px] items-center gap-2">
                      <Checkbox
                        id={`in-use-${consumable.id}`}
                        checked={inUseDrafts[consumable.id] ?? false}
                        onCheckedChange={(checked) =>
                          setInUseDrafts((current) => ({
                            ...current,
                            [consumable.id]: checked === true,
                          }))
                        }
                      />
                      <Label
                        htmlFor={`in-use-${consumable.id}`}
                        className="font-normal"
                      >
                        One unit in use
                      </Label>
                    </div>
                  )}
                </div>

                {isAdmin && (
                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    <Button asChild variant="outline" size="sm">
                      <Link
                        href={`/consumables/edit?consumable=${encodeURIComponent(
                          consumable.id
                        )}`}
                      >
                        Edit
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => void handleDeactivate(consumable.id)}
                    >
                      Deactivate
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
