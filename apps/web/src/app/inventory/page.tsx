'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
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

type TrackingMode = 'DISCRETE' | 'CONTINUOUS';

interface InventoryConsumable {
  id: string;
  name: string;
  description?: string | null;
  stockCount: number;
  isActive: boolean;
  trackingMode: TrackingMode;
  isInUse: boolean;
}

interface InventoryVariant {
  id: string;
  label: string;
  packSize: string;
  isActive: boolean;
}

interface InventoryVial {
  id: string;
  variantId: string;
  variantLabel: string;
  packSize: string;
  lotNumber: string;
  expiry: string;
  expiresAt: string;
  isAvailable: boolean;
  deliveryId: string;
  receivedAt: string;
  supplierReference?: string | null;
}

interface InventoryMedication {
  id: string;
  name: string;
  description?: string | null;
  concentration: string;
  unit: string;
  variants: InventoryVariant[];
  availableVialCount: number;
  vials: InventoryVial[];
}

interface VialGroup {
  key: string;
  label: string;
  packSize: string;
  lotNumber: string;
  expiry: string;
  expiresAt: string;
  vials: InventoryVial[];
}

interface Inventory {
  consumables: InventoryConsumable[];
  medications: InventoryMedication[];
}

// Group by pack-size variant and lot. Vials in a lot share an expiry, so the
// lot is the smallest unit a clinician can identify during a stock take.
function groupVials(vials: InventoryVial[]): VialGroup[] {
  const groups = new Map<string, VialGroup>();
  for (const vial of vials) {
    const key = `${vial.variantId}:${vial.lotNumber}`;
    const existing = groups.get(key);
    if (existing) {
      existing.vials.push(vial);
    } else {
      groups.set(key, {
        key,
        label: vial.variantLabel || 'Stock vial',
        packSize: vial.packSize || 'unknown size',
        lotNumber: vial.lotNumber,
        expiry: vial.expiry,
        expiresAt: vial.expiresAt,
        vials: [vial],
      });
    }
  }
  return [...groups.values()].sort(
    (a, b) =>
      a.expiresAt.localeCompare(b.expiresAt) ||
      a.label.localeCompare(b.label) ||
      a.lotNumber.localeCompare(b.lotNumber)
  );
}

function editorDomId(key: string) {
  return `editor-${key.replace(/[^a-z0-9]+/gi, '-')}`;
}

export default function InventoryPage() {
  const [consumables, setConsumables] = useState<InventoryConsumable[]>([]);
  const [medications, setMedications] = useState<InventoryMedication[]>([]);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [inUseDrafts, setInUseDrafts] = useState<Record<string, boolean>>({});
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const { push } = useRouter();

  const fetchInventory = useCallback(async () => {
    setLoadError('');
    try {
      const data = await apiRequest<Inventory>('/inventory');
      setConsumables(data.consumables);
      setMedications(data.medications);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load inventory'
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
    void fetchInventory();
  }, [push, fetchInventory]);

  const openEditor = (key: string, stockCount: number, isInUse = false) => {
    setEditingKey(key);
    setActionError('');
    setActionMessage('');
    setStockDrafts((current) => ({ ...current, [key]: String(stockCount) }));
    setInUseDrafts((current) => ({ ...current, [key]: isInUse }));
    setReasonDrafts((current) => ({ ...current, [key]: '' }));
  };

  const closeEditor = () => {
    setEditingKey(null);
    setActionError('');
  };

  const updateConsumableStock = async (consumable: InventoryConsumable) => {
    const key = `consumable:${consumable.id}`;
    const reason = (reasonDrafts[key] ?? '').trim();
    if (!reason) {
      setActionError('A reason is required to correct stock.');
      return;
    }

    const stockCount = Number(stockDrafts[key] ?? '');
    if (!Number.isInteger(stockCount) || stockCount < 0) {
      setActionError('Stock must be a whole number of 0 or more.');
      return;
    }

    setActionError('');
    setActionMessage('');
    setSavingKey(key);
    try {
      await apiRequest(
        `/consumables/${encodeURIComponent(consumable.id)}/stock`,
        {
          method: 'PUT',
          body: {
            stockCount,
            ...(consumable.trackingMode === 'CONTINUOUS'
              ? { isInUse: inUseDrafts[key] ?? false }
              : {}),
            reason,
          },
        }
      );
      setActionMessage(`Stock for ${consumable.name} corrected.`);
      setEditingKey(null);
      await fetchInventory();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error ? error.message : 'Unable to correct stock'
      );
    } finally {
      setSavingKey(null);
    }
  };

  const updateVialGroup = async (
    medication: InventoryMedication,
    group: VialGroup
  ) => {
    const key = `vials:${medication.id}:${group.key}`;
    const reason = (reasonDrafts[key] ?? '').trim();
    if (!reason) {
      setActionError('A reason is required to correct stock.');
      return;
    }

    const target = Number(stockDrafts[key] ?? '');
    if (
      !Number.isInteger(target) ||
      target < 0 ||
      target > group.vials.length
    ) {
      setActionError(
        `Stock must be a whole number between 0 and ${group.vials.length}.`
      );
      return;
    }

    const available = group.vials.filter((vial) => vial.isAvailable);
    const unavailable = group.vials.filter((vial) => !vial.isAvailable);
    const changes: Array<{ vial: InventoryVial; isAvailable: boolean }> = [];

    if (target < available.length) {
      for (const vial of available.slice(target)) {
        changes.push({ vial, isAvailable: false });
      }
    } else if (target > available.length) {
      for (const vial of unavailable.slice(0, target - available.length)) {
        changes.push({ vial, isAvailable: true });
      }
    }

    setActionError('');
    setActionMessage('');
    setSavingKey(key);

    if (changes.length === 0) {
      setActionMessage(
        `Stock for ${medication.name} lot ${group.lotNumber} already matches.`
      );
      setEditingKey(null);
      setSavingKey(null);
      return;
    }

    try {
      for (const change of changes) {
        await apiRequest(
          `/medications/${encodeURIComponent(
            medication.id
          )}/stock-vials/${encodeURIComponent(change.vial.id)}`,
          {
            method: 'PUT',
            body: { isAvailable: change.isAvailable, reason },
          }
        );
      }
      setActionMessage(
        `Stock for ${medication.name} lot ${group.lotNumber} corrected.`
      );
      setEditingKey(null);
      await fetchInventory();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to correct vial stock'
      );
      // A partial update may have succeeded, so show the saved state.
      await fetchInventory();
    } finally {
      setSavingKey(null);
    }
  };

  const pencilButton = (
    key: string,
    stockCount: number,
    label: string,
    isInUse = false
  ) => {
    const isEditing = editingKey === key;
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="rounded-full text-muted-foreground hover:text-primary"
        aria-label={label}
        aria-expanded={isEditing}
        aria-controls={isEditing ? editorDomId(key) : undefined}
        onClick={() =>
          isEditing ? closeEditor() : openEditor(key, stockCount, isInUse)
        }
      >
        <Pencil className="h-5 w-5" aria-hidden="true" />
      </Button>
    );
  };

  const renderConsumable = (consumable: InventoryConsumable) => {
    const key = `consumable:${consumable.id}`;
    const isEditing = editingKey === key;
    const isSaving = savingKey === key;

    return (
      <li key={consumable.id} className="border-b last:border-b-0">
        <div className="grid min-h-[56px] grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-3 py-2 sm:py-3">
          <div className="min-w-0 space-y-0.5">
            <span className="block text-base font-semibold leading-snug [overflow-wrap:anywhere]">
              {consumable.name}
            </span>
            {consumable.description && (
              <span className="block text-sm leading-snug text-muted-foreground [overflow-wrap:anywhere]">
                {consumable.description}
              </span>
            )}
          </div>
          <div className="flex min-w-12 flex-col items-end text-right">
            <span className="text-xl font-bold leading-none tabular-nums">
              {consumable.stockCount}
            </span>
            <span className="text-xs leading-tight text-muted-foreground">
              in stock
            </span>
            {consumable.trackingMode === 'CONTINUOUS' && (
              <span className="text-xs leading-tight text-muted-foreground">
                {consumable.isInUse ? '1 in use' : 'none in use'}
              </span>
            )}
          </div>
          {pencilButton(
            key,
            consumable.stockCount,
            `Correct stock for ${consumable.name}`,
            consumable.isInUse ?? false
          )}
        </div>

        {isEditing && (
          <form
            id={editorDomId(key)}
            className="mb-3 grid gap-3 rounded-lg border bg-muted/40 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              void updateConsumableStock(consumable);
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor={`stock-${consumable.id}`}>
                Stock count for {consumable.name}
              </Label>
              <Input
                id={`stock-${consumable.id}`}
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={stockDrafts[key] ?? ''}
                onChange={(event) =>
                  setStockDrafts((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
              />
            </div>

            {consumable.trackingMode === 'CONTINUOUS' && (
              <div className="flex min-h-[44px] items-center gap-2">
                <Checkbox
                  id={`in-use-${consumable.id}`}
                  checked={inUseDrafts[key] ?? false}
                  onCheckedChange={(checked) =>
                    setInUseDrafts((current) => ({
                      ...current,
                      [key]: checked === true,
                    }))
                  }
                />
                <Label
                  htmlFor={`in-use-${consumable.id}`}
                  className="text-base font-normal"
                >
                  One unit in use
                </Label>
              </div>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor={`reason-${consumable.id}`}>
                Reason for correcting {consumable.name}
              </Label>
              <Input
                id={`reason-${consumable.id}`}
                type="text"
                placeholder="For example, physical count"
                value={reasonDrafts[key] ?? ''}
                onChange={(event) =>
                  setReasonDrafts((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
              />
              <p className="text-xs text-muted-foreground">
                Record an operational reason, not patient details.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save stock'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={closeEditor}
                disabled={isSaving}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
      </li>
    );
  };

  const renderVialGroup = (
    medication: InventoryMedication,
    group: VialGroup
  ) => {
    const key = `vials:${medication.id}:${group.key}`;
    const isEditing = editingKey === key;
    const isSaving = savingKey === key;
    const available = group.vials.filter((vial) => vial.isAvailable).length;
    const total = group.vials.length;

    return (
      <li key={group.key} className="border-b last:border-b-0">
        <div className="grid min-h-[56px] grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-3 py-2 sm:py-3">
          <div className="min-w-0 space-y-0.5">
            <span className="block text-base font-semibold leading-snug [overflow-wrap:anywhere]">
              {group.label} ({group.packSize})
            </span>
            <span className="block text-sm leading-snug text-muted-foreground [overflow-wrap:anywhere]">
              Lot {group.lotNumber}, expiry {group.expiry}
            </span>
          </div>
          <div className="flex min-w-12 flex-col items-end text-right">
            <span className="text-xl font-bold leading-none tabular-nums">
              {available}
            </span>
            <span className="text-xs leading-tight text-muted-foreground">
              {available === total ? 'available' : `available of ${total}`}
            </span>
          </div>
          {pencilButton(
            key,
            available,
            `Correct stock for ${medication.name} lot ${group.lotNumber}`
          )}
        </div>

        {isEditing && (
          <form
            id={editorDomId(key)}
            className="mb-3 grid gap-3 rounded-lg border bg-muted/40 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              void updateVialGroup(medication, group);
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor={`${editorDomId(key)}-stock`}>
                Stock count for {medication.name} lot {group.lotNumber}
              </Label>
              <Input
                id={`${editorDomId(key)}-stock`}
                type="number"
                inputMode="numeric"
                min="0"
                max={total}
                step="1"
                value={stockDrafts[key] ?? ''}
                onChange={(event) =>
                  setStockDrafts((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
              />
              <p className="text-xs text-muted-foreground">
                {total} {total === 1 ? 'vial' : 'vials'} recorded in this lot.
              </p>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${editorDomId(key)}-reason`}>
                Reason for correcting {medication.name} lot {group.lotNumber}
              </Label>
              <Input
                id={`${editorDomId(key)}-reason`}
                type="text"
                placeholder="For example, damaged vial"
                value={reasonDrafts[key] ?? ''}
                onChange={(event) =>
                  setReasonDrafts((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
              />
              <p className="text-xs text-muted-foreground">
                Record an operational reason, not patient details.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save stock'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={closeEditor}
                disabled={isSaving}
              >
                Cancel
              </Button>
            </div>

            <p className="text-sm">
              <Link
                className="text-primary underline-offset-4 hover:underline"
                href={`/medications/edit?medication=${encodeURIComponent(
                  medication.id
                )}`}
              >
                Manage lots and deliveries for {medication.name}
              </Link>
            </p>
          </form>
        )}
      </li>
    );
  };

  return (
    <div className="mx-auto w-full max-w-2xl pb-8">
      <PageHeader
        title="Inventory"
        description="Everything in the stock cupboard. Use the pencil to correct a count."
      />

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
        <p className="text-sm text-muted-foreground">Loading inventory...</p>
      ) : loadError ? (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : (
        <>
          <section className="mt-8" aria-labelledby="consumables-heading">
            <h2
              id="consumables-heading"
              className="mb-2 text-lg font-semibold"
            >
              Consumables
            </h2>
            {consumables.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">
                No active consumables found.
              </p>
            ) : (
              <ul className="border-t">
                {consumables.map(renderConsumable)}
              </ul>
            )}
          </section>

          <section className="mt-8" aria-labelledby="medications-heading">
            <h2 id="medications-heading" className="mb-2 text-lg font-semibold">
              Medications
            </h2>
            {medications.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">
                No active medications found.
              </p>
            ) : (
              medications.map((medication) => (
                <div className="mt-5 first:mt-2" key={medication.id}>
                  <div className="mb-1 space-y-0.5">
                    <h3 className="text-base font-bold leading-snug">
                      {medication.name}
                    </h3>
                    {medication.description && (
                      <p className="text-sm leading-snug text-muted-foreground">
                        {medication.description}
                      </p>
                    )}
                  </div>
                  {medication.vials.length === 0 ? (
                    <p className="py-2 text-sm text-muted-foreground">
                      No stock recorded.
                    </p>
                  ) : (
                    <ul className="border-t">
                      {groupVials(medication.vials).map((group) =>
                        renderVialGroup(medication, group)
                      )}
                    </ul>
                  )}
                </div>
              ))
            )}
          </section>
        </>
      )}
    </div>
  );
}
