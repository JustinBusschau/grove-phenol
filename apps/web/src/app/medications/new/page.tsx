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

export default function NewMedicationPage() {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [concentration, setConcentration] = useState('');
  const [unit, setUnit] = useState('');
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
      setSubmitError(
        error instanceof Error ? error.message : 'Unable to create medication'
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="container">
      <div className="card mb-4">
        <div className="card-header">
          <div>
            <h1 className="card-title">New medication</h1>
            <p className="text-muted">
              Add an active medication that can be linked to process templates.
            </p>
          </div>
          <Link href="/medications" className="btn btn-secondary">
            Back to medications
          </Link>
        </div>
      </div>

      <div className="card">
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
            disabled={submitting}
          >
            {submitting ? 'Creating...' : 'Create medication'}
          </button>
        </form>
      </div>
    </div>
  );
}
