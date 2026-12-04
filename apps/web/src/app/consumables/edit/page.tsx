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
    <div className="container">
      <div className="card mb-4">
        <div className="card-header">
          <div>
            <h1 className="card-title">Edit consumable</h1>
            <p className="text-muted">
              Rename or re-count a consumable. Runs keep their recorded names.
            </p>
          </div>
          <Link href="/consumables" className="btn btn-secondary">
            Back to consumables
          </Link>
        </div>
      </div>

      <div className="card">
        {loadError && <div className="alert alert-error">{loadError}</div>}
        {loading && !loadError ? (
          <p className="text-muted">Loading consumable...</p>
        ) : null}
        {!loading && !loadError && (
          <form onSubmit={handleSubmit} noValidate>
            {formError && <div className="alert alert-error">{formError}</div>}
            {submitError && (
              <div className="alert alert-error">{submitError}</div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="name">
                Name
              </label>
              <input
                id="name"
                className="form-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={120}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="description">
                Description (optional)
              </label>
              <textarea
                id="description"
                className="form-input"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={500}
                rows={3}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="stockCount">
                Stock count
              </label>
              <input
                id="stockCount"
                className="form-input"
                type="number"
                min="0"
                step="1"
                value={stockCount}
                onChange={(event) => setStockCount(event.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Saving...' : 'Save consumable'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function EditConsumablePage() {
  return (
    <Suspense fallback={<div className="text-center">Loading...</div>}>
      <EditConsumable />
    </Suspense>
  );
}
