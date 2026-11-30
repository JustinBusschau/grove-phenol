'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../../lib/auth';
import { ApiError, apiRequest } from '../../../lib/api-client';
import {
  MedicationOption,
  OPAQUE_PATIENT_REFERENCE,
} from '../../../lib/checklists';

interface CreateChecklistResponse {
  id: string;
}

export default function NewChecklistPage() {
  const [patientId, setPatientId] = useState('');
  const [medicationId, setMedicationId] = useState('');
  const [notes, setNotes] = useState('');
  const [medications, setMedications] = useState<MedicationOption[]>([]);
  const [loadingMedications, setLoadingMedications] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { push } = useRouter();

  const fetchMedications = useCallback(async () => {
    setLoadError('');
    try {
      const data = await apiRequest<MedicationOption[]>('/medications');
      setMedications(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load medications'
      );
    } finally {
      setLoadingMedications(false);
    }
  }, [push]);

  useEffect(() => {
    if (!isAuthenticated()) {
      push('/login');
      return;
    }

    if (!getUser()) {
      logout();
      push(SESSION_EXPIRED_PATH);
      return;
    }

    fetchMedications();
  }, [push, fetchMedications]);

  const patientIdIsValid = OPAQUE_PATIENT_REFERENCE.test(patientId);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError('');

    if (!patientIdIsValid) {
      setSubmitError(
        'Enter an opaque reference such as PT-ABC123. Do not enter patient details.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const body = {
        patientId,
        ...(medicationId ? { medicationId } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      };
      const created = await apiRequest<CreateChecklistResponse>('/checklists', {
        method: 'POST',
        body,
      });
      push(`/checklists/detail?checklist=${encodeURIComponent(created.id)}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setSubmitError(
        error instanceof Error ? error.message : 'Unable to create checklist'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container">
      <div className="checklist-header">
        <h1>New Infusion Checklist</h1>
        <Link href="/checklists" className="btn btn-secondary">
          Back to List
        </Link>
      </div>

      <div className="card">
        {loadError && <div className="alert alert-error">{loadError}</div>}

        <form onSubmit={handleSubmit} className="checklist-form">
          <div className="form-group">
            <label className="form-label" htmlFor="patientId">
              Patient reference
            </label>
            <input
              id="patientId"
              name="patientId"
              className="form-input"
              value={patientId}
              onChange={(event) => setPatientId(event.target.value)}
              placeholder="PT-ABC123"
              pattern="^PT-[A-Z0-9-]{6,32}$"
              required
            />
            <p className="text-muted">
              Use an opaque reference only. Do not enter names, dates of birth,
              NHS numbers or record numbers.
            </p>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="medicationId">
              Medication
            </label>
            <select
              id="medicationId"
              name="medicationId"
              className="form-input"
              value={medicationId}
              onChange={(event) => setMedicationId(event.target.value)}
              disabled={loadingMedications}
            >
              <option value="">Not selected</option>
              {medications.map((medication) => (
                <option key={medication.id} value={medication.id}>
                  {medication.name} ({medication.concentration}{' '}
                  {medication.unit})
                </option>
              ))}
            </select>
            {loadingMedications && (
              <p className="text-muted">Loading medications...</p>
            )}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="notes">
              Notes
            </label>
            <textarea
              id="notes"
              name="notes"
              className="form-input"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={1000}
              rows={4}
            />
            <p className="text-muted">
              Do not record identifying patient information in notes.
            </p>
          </div>

          {submitError && (
            <div className="alert alert-error">{submitError}</div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting}
          >
            {submitting ? 'Creating...' : 'Create Checklist'}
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
