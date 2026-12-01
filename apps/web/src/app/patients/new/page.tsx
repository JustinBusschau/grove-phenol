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
import {
  buildDisplayLabelPreview,
  Patient,
  validatePreferredName,
  validateSurnameInitial,
} from '../../../lib/checklists';

export default function NewPatientPage() {
  const [preferredName, setPreferredName] = useState('');
  const [surnameInitial, setSurnameInitial] = useState('');
  const [formError, setFormError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { push } = useRouter();

  const preview = buildDisplayLabelPreview(preferredName, surnameInitial);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitError('');

    const nameError = validatePreferredName(preferredName);
    if (nameError) {
      setFormError(nameError);
      return;
    }
    const initialError = validateSurnameInitial(surnameInitial);
    if (initialError) {
      setFormError(initialError);
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiRequest<Patient>('/patients', {
        method: 'POST',
        body: {
          preferredName: preferredName.trim(),
          surnameInitial: surnameInitial.trim().toUpperCase(),
        },
      });
      push(`/patients?created=${encodeURIComponent(created.reference)}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setSubmitError(
        error instanceof Error ? error.message : 'Unable to create patient'
      );
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!isAuthenticated()) {
      push('/login');
      return;
    }

    if (!getUser()) {
      logout();
      push(SESSION_EXPIRED_PATH);
    }
  }, [push]);

  return (
    <div className="container">
      <div className="checklist-header">
        <h1>New Patient</h1>
        <Link href="/patients" className="btn btn-secondary">
          Back to Patients
        </Link>
      </div>

      <div className="card">
        <form onSubmit={handleSubmit} className="checklist-form">
          <div className="form-group">
            <label className="form-label" htmlFor="preferredName">
              Preferred name
            </label>
            <input
              id="preferredName"
              name="preferredName"
              className="form-input"
              value={preferredName}
              onChange={(event) => setPreferredName(event.target.value)}
              maxLength={30}
            />
            <p className="text-muted">
              Letters, hyphen or apostrophe; 2–30 characters.
            </p>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="surnameInitial">
              Surname initial
            </label>
            <input
              id="surnameInitial"
              name="surnameInitial"
              className="form-input"
              value={surnameInitial}
              onChange={(event) => setSurnameInitial(event.target.value)}
              maxLength={1}
            />
            <p className="text-muted">A single letter A–Z.</p>
          </div>

          <div className="form-group" aria-live="polite">
            <span className="form-label">Display label preview</span>
            <p className="text-muted">{preview || 'Enter a name to preview'}</p>
          </div>

          {formError && <div className="alert alert-error">{formError}</div>}
          {submitError && (
            <div className="alert alert-error">{submitError}</div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting}
          >
            {submitting ? 'Creating...' : 'Create Patient'}
          </button>
        </form>
      </div>

      <style jsx>{`
        .checklist-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: var(--spacing-lg);
        }

        .checklist-form {
          max-width: 640px;
        }
      `}</style>
    </div>
  );
}
