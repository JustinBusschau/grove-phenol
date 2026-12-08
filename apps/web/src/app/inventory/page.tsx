'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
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

interface Inventory {
  consumables: InventoryConsumable[];
  medications: InventoryMedication[];
}

export default function InventoryPage() {
  const [consumables, setConsumables] = useState<InventoryConsumable[]>([]);
  const [medications, setMedications] = useState<InventoryMedication[]>([]);
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [inUseDrafts, setInUseDrafts] = useState<Record<string, boolean>>({});
  const [consumableReasonDrafts, setConsumableReasonDrafts] = useState<
    Record<string, string>
  >({});
  const [vialReasonDrafts, setVialReasonDrafts] = useState<
    Record<string, string>
  >({});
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
      setStockDrafts(
        Object.fromEntries(
          data.consumables.map((consumable) => [
            consumable.id,
            String(consumable.stockCount),
          ])
        )
      );
      setInUseDrafts(
        Object.fromEntries(
          data.consumables.map((consumable) => [
            consumable.id,
            consumable.isInUse ?? false,
          ])
        )
      );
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
    fetchInventory();
  }, [push, fetchInventory]);

  const updateConsumableStock = async (consumable: InventoryConsumable) => {
    const reason = (consumableReasonDrafts[consumable.id] ?? '').trim();
    if (!reason) {
      setActionError('A reason is required to correct stock.');
      return;
    }

    const draft = stockDrafts[consumable.id] ?? '';
    const stockCount = Number(draft);
    if (!Number.isInteger(stockCount) || stockCount < 0) {
      setActionError('Stock must be a whole number of 0 or more.');
      return;
    }

    setActionError('');
    setActionMessage('');
    setSavingKey(`consumable-${consumable.id}`);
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
            reason,
          },
        }
      );
      setConsumableReasonDrafts((current) => ({
        ...current,
        [consumable.id]: '',
      }));
      setActionMessage(`Stock for ${consumable.name} corrected.`);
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

  const updateVialAvailability = async (
    medication: InventoryMedication,
    vial: InventoryVial
  ) => {
    const reason = (vialReasonDrafts[vial.id] ?? '').trim();
    if (!reason) {
      setActionError('A reason is required to correct stock.');
      return;
    }

    const nextAvailable = !vial.isAvailable;
    setActionError('');
    setActionMessage('');
    setSavingKey(`vial-${vial.id}`);
    try {
      await apiRequest(
        `/medications/${encodeURIComponent(
          medication.id
        )}/stock-vials/${encodeURIComponent(vial.id)}`,
        {
          method: 'PUT',
          body: { isAvailable: nextAvailable, reason },
        }
      );
      setVialReasonDrafts((current) => ({ ...current, [vial.id]: '' }));
      setActionMessage(
        `Vial ${vial.lotNumber} marked ${
          nextAvailable ? 'available' : 'unavailable'
        }.`
      );
      await fetchInventory();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to correct vial availability'
      );
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="container">
      <div className="card mb-4">
        <h1 className="card-title">Inventory</h1>
        <p className="text-muted">
          Stock cupboard for all consumables and medications. Correct any count
          that does not match what is physically on the shelf, record why, and
          commit through a board audit when the stock take is finished. Record
          operational reasons only, not patient details.
        </p>
      </div>

      {loadError && <div className="alert alert-error">{loadError}</div>}
      {actionError && <div className="alert alert-error">{actionError}</div>}
      {actionMessage && (
        <div className="alert alert-success">{actionMessage}</div>
      )}

      <div className="card mb-4">
        <h2 className="card-title">Consumables</h2>
        {loading ? (
          <div className="text-center">Loading inventory...</div>
        ) : consumables.length === 0 ? (
          <p className="text-muted">No active consumables found.</p>
        ) : (
          <table className="inventory-table">
            <thead>
              <tr>
                <th scope="col">Consumable</th>
                <th scope="col">Type</th>
                <th scope="col">In stock</th>
                <th scope="col">Correct stock</th>
              </tr>
            </thead>
            <tbody>
              {consumables.map((consumable) => (
                <tr key={consumable.id}>
                  <td>
                    <strong>{consumable.name}</strong>
                    {consumable.description && (
                      <p className="text-muted mb-0">
                        {consumable.description}
                      </p>
                    )}
                  </td>
                  <td>
                    {consumable.trackingMode === 'CONTINUOUS'
                      ? 'Continuous supply'
                      : 'Discrete per treatment'}
                    {consumable.trackingMode === 'CONTINUOUS' && (
                      <p className="text-muted mb-0">
                        {consumable.isInUse
                          ? '1 currently in use'
                          : 'None in use'}
                      </p>
                    )}
                  </td>
                  <td>{consumable.stockCount}</td>
                  <td>
                    <div className="correction-row">
                      <label
                        className="form-label"
                        htmlFor={`consumable-stock-${consumable.id}`}
                      >
                        Stock count for {consumable.name}
                      </label>
                      <input
                        id={`consumable-stock-${consumable.id}`}
                        className="form-input"
                        type="number"
                        min="0"
                        step="1"
                        value={stockDrafts[consumable.id] ?? ''}
                        onChange={(event) =>
                          setStockDrafts((current) => ({
                            ...current,
                            [consumable.id]: event.target.value,
                          }))
                        }
                      />
                      {consumable.trackingMode === 'CONTINUOUS' && (
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={inUseDrafts[consumable.id] ?? false}
                            onChange={(event) =>
                              setInUseDrafts((current) => ({
                                ...current,
                                [consumable.id]: event.target.checked,
                              }))
                            }
                          />{' '}
                          One unit in use
                        </label>
                      )}
                      <label
                        className="form-label"
                        htmlFor={`consumable-reason-${consumable.id}`}
                      >
                        Reason for {consumable.name}
                      </label>
                      <input
                        id={`consumable-reason-${consumable.id}`}
                        className="form-input"
                        type="text"
                        placeholder="Why is the count changing?"
                        value={consumableReasonDrafts[consumable.id] ?? ''}
                        onChange={(event) =>
                          setConsumableReasonDrafts((current) => ({
                            ...current,
                            [consumable.id]: event.target.value,
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={savingKey === `consumable-${consumable.id}`}
                        onClick={() => void updateConsumableStock(consumable)}
                      >
                        {savingKey === `consumable-${consumable.id}`
                          ? 'Saving...'
                          : `Save ${consumable.name} stock`}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h2 className="card-title">Medications</h2>
        {loading ? (
          <div className="text-center">Loading inventory...</div>
        ) : medications.length === 0 ? (
          <p className="text-muted">No active medications found.</p>
        ) : (
          medications.map((medication) => (
            <section
              key={medication.id}
              className="medication-block"
              aria-label={medication.name}
            >
              <div className="medication-header">
                <h3 className="medication-name">{medication.name}</h3>
                <p className="text-muted mb-0">
                  {medication.concentration} {medication.unit} ·{' '}
                  {medication.availableVialCount} of {medication.vials.length}{' '}
                  vials available
                </p>
                {medication.description && (
                  <p className="text-muted mb-0">{medication.description}</p>
                )}
              </div>

              {medication.vials.length === 0 ? (
                <p className="text-muted">No stock vials recorded.</p>
              ) : (
                <table className="inventory-table">
                  <thead>
                    <tr>
                      <th scope="col">Variant</th>
                      <th scope="col">Lot</th>
                      <th scope="col">Expiry</th>
                      <th scope="col">Status</th>
                      <th scope="col">Correct availability</th>
                    </tr>
                  </thead>
                  <tbody>
                    {medication.vials.map((vial) => {
                      const actionLabel = vial.isAvailable
                        ? `Mark vial ${vial.lotNumber} of ${medication.name} unavailable`
                        : `Mark vial ${vial.lotNumber} of ${medication.name} available`;
                      return (
                        <tr key={vial.id}>
                          <td>
                            {vial.variantLabel}
                            {vial.packSize && (
                              <span className="text-muted">
                                {' '}
                                ({vial.packSize})
                              </span>
                            )}
                          </td>
                          <td>{vial.lotNumber}</td>
                          <td>{vial.expiry}</td>
                          <td>
                            {vial.isAvailable ? 'Available' : 'Unavailable'}
                          </td>
                          <td>
                            <div className="correction-row">
                              <label
                                className="form-label"
                                htmlFor={`vial-reason-${vial.id}`}
                              >
                                Reason for vial {vial.lotNumber} of{' '}
                                {medication.name}
                              </label>
                              <input
                                id={`vial-reason-${vial.id}`}
                                className="form-input"
                                type="text"
                                placeholder="Why is availability changing?"
                                value={vialReasonDrafts[vial.id] ?? ''}
                                onChange={(event) =>
                                  setVialReasonDrafts((current) => ({
                                    ...current,
                                    [vial.id]: event.target.value,
                                  }))
                                }
                              />
                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={savingKey === `vial-${vial.id}`}
                                onClick={() =>
                                  void updateVialAvailability(medication, vial)
                                }
                              >
                                {savingKey === `vial-${vial.id}`
                                  ? 'Saving...'
                                  : actionLabel}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              <p className="text-muted small">
                Need to record a new delivery or correct lots?{' '}
                <Link
                  href={`/medications/edit?medication=${encodeURIComponent(
                    medication.id
                  )}`}
                >
                  Manage stock for {medication.name}
                </Link>
              </p>
            </section>
          ))
        )}
      </div>

      <style jsx>{`
        .inventory-table {
          border-collapse: collapse;
          width: 100%;
        }

        .inventory-table th,
        .inventory-table td {
          border-top: 1px solid var(--color-border);
          padding: var(--spacing-sm);
          text-align: left;
          vertical-align: top;
        }

        .inventory-table thead th {
          border-top: none;
        }

        .correction-row {
          display: flex;
          flex-direction: column;
          gap: var(--spacing-xs);
          max-width: 22rem;
        }

        .correction-row .form-label {
          margin-bottom: 0;
        }

        .medication-block {
          border-top: 1px solid var(--color-border);
          padding-top: var(--spacing-md);
          margin-top: var(--spacing-md);
        }

        .medication-block:first-of-type {
          border-top: none;
          margin-top: 0;
          padding-top: 0;
        }

        .medication-header {
          margin-bottom: var(--spacing-sm);
        }

        .medication-name {
          margin-bottom: var(--spacing-xs);
        }

        .small {
          font-size: 0.875rem;
        }
      `}</style>
    </div>
  );
}
