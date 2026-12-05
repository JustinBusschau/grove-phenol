'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../../lib/auth';
import { ApiError, apiRequest } from '../../../lib/api-client';

export default function NewConsumablePage() {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [stockCount, setStockCount] = useState('0');
  const [trackingMode, setTrackingMode] = useState<'DISCRETE' | 'CONTINUOUS'>(
    'DISCRETE'
  );
  const [isInUse, setIsInUse] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { push } = useRouter();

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
      setLoadError('Only administrators can add consumables.');
    }
  }, [push]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitError('');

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
      await apiRequest('/consumables', {
        method: 'POST',
        body: {
          name: name.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
          stockCount: parsedStock,
          trackingMode,
          ...(trackingMode === 'CONTINUOUS' ? { isInUse } : {}),
        },
      });
      push('/consumables');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setSubmitError(
        error instanceof Error ? error.message : 'Unable to create consumable'
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="container">
      <div className="card mb-4">
        <div className="card-header">
          <div>
            <h1 className="card-title">New consumable</h1>
            <p className="text-muted">
              Add a single-use item to the stock cupboard.
            </p>
          </div>
          <Link href="/consumables" className="btn btn-secondary">
            Back to consumables
          </Link>
        </div>
      </div>

      <div className="card">
        {loadError && <div className="alert alert-error">{loadError}</div>}
        {!loadError && (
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
              <label className="form-label" htmlFor="trackingMode">
                Tracking type
              </label>
              <select
                id="trackingMode"
                className="form-input"
                value={trackingMode}
                onChange={(event) =>
                  setTrackingMode(
                    event.target.value as 'DISCRETE' | 'CONTINUOUS'
                  )
                }
                disabled={submitting}
              >
                <option value="DISCRETE">Discrete (counted per treatment)</option>
                <option value="CONTINUOUS">
                  Continuous supply (cream/tape - in use until depleted)
                </option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="stockCount">
                {trackingMode === 'CONTINUOUS'
                  ? 'Total units on hand (including any in-use unit)'
                  : 'Starting stock count'}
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

            {trackingMode === 'CONTINUOUS' && (
              <div className="form-group">
                <label className="form-label" htmlFor="isInUse">
                  <input
                    id="isInUse"
                    type="checkbox"
                    checked={isInUse}
                    onChange={(event) => setIsInUse(event.target.checked)}
                    disabled={submitting}
                  />{' '}
                  One unit is currently in use
                </label>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Creating...' : 'Create consumable'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
