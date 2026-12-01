'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../../lib/auth';
import { ApiError, apiRequest } from '../../../lib/api-client';
import { ChecklistRun } from '../../../lib/checklists';

function formatName(user?: { firstName: string; lastName: string }) {
  if (!user) return 'Unknown';
  return `${user.firstName} ${user.lastName}`.trim() || 'Unknown';
}

function ChecklistDetail() {
  const searchParams = useSearchParams();
  const checklistId = searchParams.get('checklist');
  const [checklist, setChecklist] = useState<ChecklistRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const { push } = useRouter();

  const fetchChecklist = useCallback(async () => {
    if (!checklistId) return;

    setLoadError('');
    try {
      const data = await apiRequest<ChecklistRun>(
        `/checklists/${encodeURIComponent(checklistId)}`
      );
      setChecklist(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load checklist'
      );
    } finally {
      setLoading(false);
    }
  }, [checklistId, push]);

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

    fetchChecklist();
  }, [push, fetchChecklist]);

  const runAction = async (path: string, message: string, body?: unknown) => {
    if (!checklistId) return;

    setActionError('');
    setActionMessage('');
    try {
      await apiRequest(
        `/checklists/${encodeURIComponent(checklistId)}${path}`,
        {
          method: 'PUT',
          ...(body === undefined ? {} : { body }),
        }
      );
      setActionMessage(message);
      await fetchChecklist();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error ? error.message : 'Unable to update checklist'
      );
    }
  };

  const steps = checklist?.steps ?? [];
  const allStepsComplete =
    steps.length > 0 && steps.every((step) => step.isCompleted);

  return (
    <div className="container">
      <div className="checklist-header">
        <h1>Checklist Details</h1>
        <Link href="/checklists" className="btn btn-secondary">
          Back to List
        </Link>
      </div>

      {!checklistId && (
        <div className="alert alert-warning">
          No checklist was selected. Choose one from the checklist list.
        </div>
      )}

      {loadError && <div className="alert alert-error">{loadError}</div>}
      {actionError && <div className="alert alert-error">{actionError}</div>}
      {actionMessage && (
        <div className="alert alert-success">{actionMessage}</div>
      )}

      {loading && checklistId && (
        <div className="text-center">Loading checklist details...</div>
      )}

      {checklist && (
        <>
          <section className="card">
            <div className="detail-header">
              <h2 className="card-title">{checklist.patient.displayLabel}</h2>
              <span className="badge">{checklist.status}</span>
            </div>
            <dl className="detail-grid">
              <dt>Patient reference</dt>
              <dd>{checklist.patient.reference}</dd>
              <dt>Process template</dt>
              <dd>
                {checklist.template.name} (v{checklist.template.version})
              </dd>
              <dt>Clinician</dt>
              <dd>{formatName(checklist.clinician)}</dd>
              <dt>Created</dt>
              <dd>{new Date(checklist.createdAt).toLocaleString()}</dd>
              {checklist.startedAt && (
                <>
                  <dt>Started</dt>
                  <dd>{new Date(checklist.startedAt).toLocaleString()}</dd>
                </>
              )}
              {checklist.completedAt && (
                <>
                  <dt>Completed</dt>
                  <dd>{new Date(checklist.completedAt).toLocaleString()}</dd>
                </>
              )}
            </dl>
            {checklist.notes && <p className="text-muted">{checklist.notes}</p>}

            <div className="action-row">
              {checklist.status === 'DRAFT' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => runAction('/start', 'Checklist started.')}
                >
                  Start Checklist
                </button>
              )}
              {checklist.status === 'ACTIVE' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!allStepsComplete}
                  onClick={() => runAction('/complete', 'Checklist completed.')}
                >
                  Complete Checklist
                </button>
              )}
              {(checklist.status === 'DRAFT' ||
                checklist.status === 'ACTIVE') && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => runAction('/cancel', 'Checklist cancelled.')}
                >
                  Cancel Checklist
                </button>
              )}
            </div>
          </section>

          <section className="card">
            <h3 className="card-title">Checklist Steps</h3>
            {steps.length === 0 ? (
              <p className="text-muted">
                No steps are available for this checklist.
              </p>
            ) : (
              <ol className="step-list">
                {steps.map((step) => (
                  <li key={step.id} className="step-item">
                    <div>
                      <strong>{step.title}</strong>
                      <p className="text-muted mb-0">
                        {step.isCompleted ? 'Complete' : 'Not complete'}
                      </p>
                      {step.description && (
                        <p className="text-muted mb-0">{step.description}</p>
                      )}
                      {step.notes && (
                        <p className="text-muted mb-0">{step.notes}</p>
                      )}
                    </div>
                    {checklist.status === 'ACTIVE' && !step.isCompleted && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() =>
                          runAction(
                            `/steps/${encodeURIComponent(step.id)}/complete`,
                            'Step completed.',
                            {}
                          )
                        }
                      >
                        Complete Step
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="card">
            <h3 className="card-title">Audit Events</h3>
            {checklist.auditEvents && checklist.auditEvents.length > 0 ? (
              <ul className="audit-list">
                {checklist.auditEvents.map((event) => (
                  <li key={event.id}>
                    <strong>{event.action}</strong>
                    <span className="text-muted">
                      {' '}
                      by {formatName(event.user)} at{' '}
                      {new Date(event.createdAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">No audit events recorded yet.</p>
            )}
          </section>
        </>
      )}

      <style jsx>{`
        .checklist-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: var(--spacing-lg);
        }

        .detail-header,
        .action-row,
        .step-item {
          display: flex;
          align-items: center;
          gap: var(--spacing-sm);
        }

        .detail-header,
        .action-row {
          justify-content: space-between;
          margin-bottom: var(--spacing-md);
        }

        .detail-grid {
          display: grid;
          grid-template-columns: max-content 1fr;
          gap: var(--spacing-sm) var(--spacing-md);
          margin: 0 0 var(--spacing-md);
        }

        .detail-grid dt {
          font-weight: 600;
        }

        .detail-grid dd {
          margin: 0;
        }

        .badge {
          background-color: var(--color-info);
          color: white;
          padding: var(--spacing-xs) var(--spacing-sm);
          border-radius: var(--border-radius);
          font-size: 0.875rem;
        }

        .step-list,
        .audit-list {
          list-style: none;
          margin: 0;
          padding: 0;
        }

        .step-item,
        .audit-list li {
          padding: var(--spacing-md) 0;
          border-top: 1px solid var(--color-border);
        }

        .step-item {
          justify-content: space-between;
        }

        @media (max-width: 768px) {
          .checklist-header,
          .detail-header,
          .action-row,
          .step-item,
          .detail-grid {
            flex-direction: column;
            align-items: flex-start;
          }

          .detail-grid {
            display: block;
          }
        }
      `}</style>
    </div>
  );
}

export default function ChecklistDetailPage() {
  return (
    <Suspense
      fallback={<div className="text-center">Loading checklist...</div>}
    >
      <ChecklistDetail />
    </Suspense>
  );
}
