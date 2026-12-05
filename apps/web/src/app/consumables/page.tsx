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
    <div className="container">
      <div className="card mb-4">
        <div className="card-header">
          <div>
            <h1 className="card-title">Consumables</h1>
            <p className="text-muted">
              Stock cupboard for consumables. Discrete items are deducted per
              treatment; continuous supplies (cream, tape) are tracked as
              in-use/spare and checked at the end of a treatment.
            </p>
          </div>
          {isAdmin && (
            <Link href="/consumables/new" className="btn btn-primary">
              New consumable
            </Link>
          )}
        </div>
      </div>

      <div className="card">
        {loadError && <div className="alert alert-error">{loadError}</div>}
        {actionError && <div className="alert alert-error">{actionError}</div>}
        {actionMessage && (
          <div className="alert alert-success">{actionMessage}</div>
        )}
        {loading ? (
          <div className="text-center">Loading consumables...</div>
        ) : consumables.length === 0 ? (
          <p className="text-muted">No active consumables found.</p>
        ) : (
          <table className="consumable-table">
            <thead>
              <tr>
                <th scope="col">Consumable</th>
                <th scope="col">Type</th>
                <th scope="col">In stock</th>
                <th scope="col">Set stock</th>
                {isAdmin && <th scope="col">Actions</th>}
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
                        {consumable.isInUse ? '1 currently in use' : 'None in use'}
                      </p>
                    )}
                  </td>
                  <td>{consumable.stockCount}</td>
                  <td>
                    <div className="stock-row">
                      <label
                        className="form-label"
                        htmlFor={`stock-${consumable.id}`}
                      >
                        Stock count
                      </label>
                      <input
                        id={`stock-${consumable.id}`}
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
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={savingId === consumable.id}
                        onClick={() => void updateStock(consumable)}
                      >
                        {savingId === consumable.id ? 'Saving...' : 'Save stock'}
                      </button>
                    </div>
                  </td>
                  {isAdmin && (
                    <td>
                      <Link
                        href={`/consumables/edit?consumable=${encodeURIComponent(
                          consumable.id
                        )}`}
                        className="btn btn-secondary"
                      >
                        Edit
                      </Link>{' '}
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => void handleDeactivate(consumable.id)}
                      >
                        Deactivate
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <style jsx>{`
        .card-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: var(--spacing-md);
        }

        .consumable-table {
          border-collapse: collapse;
          width: 100%;
        }

        .consumable-table th,
        .consumable-table td {
          border-top: 1px solid var(--color-border);
          padding: var(--spacing-sm);
          text-align: left;
          vertical-align: top;
        }

        .consumable-table thead th {
          border-top: none;
        }

        .stock-row {
          display: flex;
          align-items: center;
          gap: var(--spacing-sm);
          flex-wrap: wrap;
        }

        .stock-row .form-label {
          margin-bottom: 0;
        }

        .stock-row .form-input {
          max-width: 120px;
        }

        .btn-danger {
          background-color: #dc3545;
          color: white;
        }

        .btn-danger:hover {
          background-color: #b02a37;
        }
      `}</style>
    </div>
  );
}
