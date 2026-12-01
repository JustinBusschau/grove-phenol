'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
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
import { Patient, ProcessTemplate } from '../../../lib/checklists';

interface CreateChecklistResponse {
  id: string;
}

export default function NewChecklistPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [templates, setTemplates] = useState<ProcessTemplate[]>([]);
  const [patientQuery, setPatientQuery] = useState('');
  const [patientId, setPatientId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { push } = useRouter();

  const fetchOptions = useCallback(async () => {
    setLoadError('');
    try {
      const [patientData, templateData] = await Promise.all([
        apiRequest<Patient[]>('/patients?status=ACTIVE'),
        apiRequest<ProcessTemplate[]>('/process-templates'),
      ]);
      setPatients(patientData);
      setTemplates(templateData.filter((template) => template.isActive));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load form options'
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

    fetchOptions();
  }, [push, fetchOptions]);

  const filteredPatients = useMemo(() => {
    const query = patientQuery.trim().toLowerCase();
    if (!query) return patients;
    return patients.filter(
      (patient) =>
        patient.displayLabel.toLowerCase().includes(query) ||
        patient.reference.toLowerCase().includes(query)
    );
  }, [patientQuery, patients]);

  const selectedPatient = patients.find((patient) => patient.id === patientId);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError('');

    if (!patientId) {
      setSubmitError('Select an existing patient from the search results.');
      return;
    }
    if (!templateId) {
      setSubmitError('Select an existing process template.');
      return;
    }

    setSubmitting(true);
    try {
      const body = {
        patientId,
        templateId,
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

        {loading ? (
          <p className="text-muted">Loading form options...</p>
        ) : (
          <form onSubmit={handleSubmit} className="checklist-form">
            <div className="form-group">
              <label className="form-label" htmlFor="patientQuery">
                Find a patient
              </label>
              <input
                id="patientQuery"
                name="patientQuery"
                className="form-input"
                value={patientQuery}
                onChange={(event) => setPatientQuery(event.target.value)}
                placeholder="Search by display label or reference"
                autoComplete="off"
              />
              {patients.length === 0 ? (
                <p className="text-muted">
                  No active patients exist.{' '}
                  <Link href="/patients/new">Create a patient</Link> first.
                </p>
              ) : filteredPatients.length === 0 ? (
                <p className="text-muted">
                  No active patients match that search.{' '}
                  <Link href="/patients/new">Create a patient</Link>.
                </p>
              ) : (
                <ul className="option-list">
                  {filteredPatients.map((patient) => (
                    <li key={patient.id}>
                      <label>
                        <input
                          type="radio"
                          name="patientId"
                          value={patient.id}
                          checked={patientId === patient.id}
                          onChange={() => setPatientId(patient.id)}
                        />{' '}
                        {patient.displayLabel} ({patient.reference})
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {selectedPatient && (
                <p className="text-muted">
                  Selected: {selectedPatient.displayLabel} (
                  {selectedPatient.reference})
                </p>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="templateId">
                Process template
              </label>
              {templates.length === 0 ? (
                <p className="text-muted">
                  No active process templates exist.{' '}
                  <Link href="/process-templates/new">
                    Create a process template
                  </Link>{' '}
                  first.
                </p>
              ) : (
                <select
                  id="templateId"
                  name="templateId"
                  className="form-input"
                  value={templateId}
                  onChange={(event) => setTemplateId(event.target.value)}
                >
                  <option value="">Select a template</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name} (v{template.version})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="notes">
                Notes (optional)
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
        )}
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

        .option-list {
          list-style: none;
          margin: var(--spacing-sm) 0 0;
          max-height: 240px;
          overflow-y: auto;
          padding: 0;
        }

        .option-list li {
          padding: var(--spacing-xs) 0;
        }
      `}</style>
    </div>
  );
}
