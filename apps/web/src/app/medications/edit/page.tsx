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

interface Medication {
  id: string;
  name: string;
  description?: string | null;
  concentration: string;
  unit: string;
  isActive: boolean;
}

function EditMedication() {
  const searchParams = useSearchParams();
  const medicationId = searchParams.get('medication');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [concentration, setConcentration] = useState('');
  const [unit, setUnit] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { push } = useRouter();

  const fetchMedication = useCallback(async () => {
    if (!medicationId) return;
    setLoadError('');
    try {
      const data = await apiRequest<Medication>(
        `/medications/${encodeURIComponent(medicationId)}`
      );
      setName(data.name);
      setDescription(data.description ?? '');
      setConcentration(data.concentration);
      setUnit(data.unit);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load medication'
      );
    } finally {
      setLoading(false);
    }
  }, [medicationId, push]);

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
    if (!medicationId) {
      setLoadError('No medication selected.');
      setLoading(false);
      return;
    }
    fetchMedication();
  }, [fetchMedication, medicationId, push]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitError('');
    if (!medicationId) return;

    if (!name.trim() || !concentration.trim() || !unit.trim()) {
      setFormError('Name, concentration and unit are required.');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest(`/medications/${encodeURIComponent(medicationId)}`, {
        method: 'PUT',
        body: {
          name: name.trim(),
          concentration: concentration.trim(),
          unit: unit.trim(),
          description: description.trim() || undefined,
        },
      });
      push('/medications');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setSubmitError(
        error instanceof Error ? error.message : 'Unable to update medication'
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="container">
      <div className="card mb-4">
        <div className="card-header">
          <div>
            <h1 className="card-title">Edit medication</h1>
            <p className="text-muted">Update the active medication details.</p>
          </div>
          <Link href="/medications" className="btn btn-secondary">
            Back to medications
          </Link>
        </div>
      </div>

      <div className="card">
        {loadError && <div className="alert alert-error">{loadError}</div>}
        {loading ? (
          <div className="text-center">Loading medication...</div>
        ) : (
          <form onSubmit={handleSubmit}>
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
                className="form-control"
                value={name}
                onChange={(e) => setName(e.target.value)}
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
                className="form-control"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={1000}
                rows={3}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="concentration">
                Concentration
              </label>
              <input
                id="concentration"
                className="form-control"
                value={concentration}
                onChange={(e) => setConcentration(e.target.value)}
                maxLength={120}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="unit">
                Unit
              </label>
              <input
                id="unit"
                className="form-control"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                maxLength={32}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !medicationId}
            >
              {submitting ? 'Saving...' : 'Save changes'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function EditMedicationPage() {
  return (
    <Suspense fallback={<div className="text-center">Loading...</div>}>
      <EditMedication />
    </Suspense>
  );
}
