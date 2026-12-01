'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../lib/auth';
import { ApiError, apiRequest } from '../../lib/api-client';
import { Patient } from '../../lib/checklists';

export default function PatientsPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { push } = useRouter();

  const fetchPatients = useCallback(async () => {
    setLoadError('');
    try {
      const data = await apiRequest<Patient[]>('/patients?status=ACTIVE');
      setPatients(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load patients'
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

    if (!getUser()) {
      logout();
      push(SESSION_EXPIRED_PATH);
      return;
    }

    fetchPatients();
  }, [push, fetchPatients]);

  const filteredPatients = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return patients;
    return patients.filter(
      (patient) =>
        patient.displayLabel.toLowerCase().includes(search) ||
        patient.reference.toLowerCase().includes(search)
    );
  }, [patients, query]);

  return (
    <div className="container">
      <div className="checklist-header">
        <h1>Patients</h1>
        <Link href="/patients/new" className="btn btn-primary">
          New Patient
        </Link>
      </div>

      <div className="card">
        {loadError && <div className="alert alert-error">{loadError}</div>}

        <div className="form-group">
          <label className="form-label" htmlFor="patientSearch">
            Search patients
          </label>
          <input
            id="patientSearch"
            name="patientSearch"
            className="form-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by display label or reference"
            autoComplete="off"
          />
        </div>

        {loading ? (
          <p className="text-muted">Loading patients...</p>
        ) : filteredPatients.length === 0 ? (
          <p className="text-muted">
            {patients.length === 0
              ? 'No active patients found. '
              : 'No active patients match that search. '}
            <Link href="/patients/new">Create a patient</Link>.
          </p>
        ) : (
          <ul className="patient-list">
            {filteredPatients.map((patient) => (
              <li key={patient.id} className="patient-item">
                <div>
                  <strong>{patient.displayLabel}</strong>
                  <p className="text-muted mb-0">{patient.reference}</p>
                </div>
                <span className="badge">{patient.status}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <style jsx>{`
        .checklist-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: var(--spacing-lg);
        }

        .patient-list {
          list-style: none;
          margin: 0;
          padding: 0;
        }

        .patient-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: var(--spacing-md);
          padding: var(--spacing-md) 0;
          border-top: 1px solid var(--color-border);
        }

        .badge {
          background-color: var(--color-info);
          color: white;
          padding: var(--spacing-xs) var(--spacing-sm);
          border-radius: var(--border-radius);
          font-size: 0.875rem;
        }

        @media (max-width: 768px) {
          .checklist-header,
          .patient-item {
            flex-direction: column;
            align-items: flex-start;
          }
        }
      `}</style>
    </div>
  );
}
