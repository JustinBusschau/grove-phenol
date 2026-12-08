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
import { ProcessTemplate } from '../../lib/checklists';

type TemplateStatus = 'ACTIVE' | 'ARCHIVED';

export default function ProcessTemplatesPage() {
  const [templates, setTemplates] = useState<ProcessTemplate[]>([]);
  const [status, setStatus] = useState<TemplateStatus>('ACTIVE');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const { push } = useRouter();

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await apiRequest<ProcessTemplate[]>(
        `/process-templates?status=${status}`
      );
      setTemplates(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to load process templates'
      );
    } finally {
      setLoading(false);
    }
  }, [push, status]);

  useEffect(() => {
    if (!isAuthenticated()) {
      push('/login');
      return;
    }

    const user = getUser();
    if (!user) {
      logout();
      push(SESSION_EXPIRED_PATH);
      return;
    }

    setIsAdmin(user.role === 'ADMIN');
    fetchTemplates();
  }, [fetchTemplates, push]);

  const handleArchive = async (id: string) => {
    setActionError('');
    setActionMessage('');
    try {
      await apiRequest(`/process-templates/${encodeURIComponent(id)}/archive`, {
        method: 'PUT',
      });
      setActionMessage('Template archived.');
      await fetchTemplates();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error ? error.message : 'Unable to archive template'
      );
    }
  };

  return (
    <div className="container">
      <div className="checklist-header">
        <h1>Process Templates</h1>
        <Link href="/process-templates/new" className="btn btn-primary">
          New Process Template
        </Link>
      </div>

      <div
        className="template-filters"
        role="group"
        aria-label="Template status"
      >
        <button
          type="button"
          className={`btn btn-sm ${
            status === 'ACTIVE' ? 'btn-primary' : 'btn-secondary'
          }`}
          aria-pressed={status === 'ACTIVE'}
          onClick={() => setStatus('ACTIVE')}
        >
          Active
        </button>
        <button
          type="button"
          className={`btn btn-sm ${
            status === 'ARCHIVED' ? 'btn-primary' : 'btn-secondary'
          }`}
          aria-pressed={status === 'ARCHIVED'}
          onClick={() => setStatus('ARCHIVED')}
        >
          Archived
        </button>
      </div>

      {loadError && <div className="alert alert-error">{loadError}</div>}
      {actionError && <div className="alert alert-error">{actionError}</div>}
      {actionMessage && (
        <div className="alert alert-success">{actionMessage}</div>
      )}

      {loading ? (
        <p className="text-muted">Loading process templates...</p>
      ) : templates.length === 0 ? (
        <p className="text-muted">
          {status === 'ACTIVE'
            ? 'No active process templates found. '
            : 'No archived process templates found. '}
          <Link href="/process-templates/new">Create a process template</Link>.
        </p>
      ) : (
        <div className="template-list">
          {templates.map((template) => (
            <section className="card" key={template.id}>
              <div className="detail-header">
                <h2 className="card-title">
                  {template.name} (v{template.version})
                </h2>
                <div className="template-actions">
                  {status === 'ACTIVE' && isAdmin && (
                    <Link
                      href={`/process-templates/edit?template=${encodeURIComponent(
                        template.id
                      )}`}
                      className="btn btn-secondary btn-sm"
                    >
                      Edit
                    </Link>
                  )}
                  {status === 'ACTIVE' && isAdmin && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleArchive(template.id)}
                    >
                      Archive
                    </button>
                  )}
                  <span className="badge">{status}</span>
                </div>
              </div>
              {template.description && (
                <p className="text-muted">{template.description}</p>
              )}
              {template.medication && (
                <p className="text-muted mb-0">
                  Medication: {template.medication.name} (
                  {template.medication.concentration} {template.medication.unit}
                  )
                </p>
              )}
              <h3 className="card-title">Steps</h3>
              {template.steps.length === 0 ? (
                <p className="text-muted">No steps defined.</p>
              ) : (
                <ol>
                  {[...template.steps]
                    .sort((a, b) => a.order - b.order)
                    .map((step) => {
                      const stepConsumables = [
                        ...(template.consumables ?? []),
                      ]
                        .filter((item) => item.stepOrder === step.order)
                        .sort((a, b) => a.order - b.order);
                      return (
                        <li key={step.id}>
                          <strong>{step.title}</strong>
                          {step.description && (
                            <p className="text-muted mb-0">
                              {step.description}
                            </p>
                          )}
                          {stepConsumables.length > 0 && (
                            <p className="text-muted mb-0">
                              Consumables:{' '}
                              {stepConsumables
                                .map(
                                  (item) =>
                                    `${item.consumable.name} ×${item.quantity}`
                                )
                                .join(', ')}
                            </p>
                          )}
                        </li>
                      );
                    })}
                </ol>
              )}
              {(() => {
                const unassigned = [...(template.consumables ?? [])]
                  .filter((item) => item.stepOrder == null)
                  .sort((a, b) => a.order - b.order);
                if (unassigned.length === 0) {
                  return null;
                }
                return (
                  <p className="text-muted mb-0">
                    Consumables not linked to a step:{' '}
                    {unassigned
                      .map((item) => `${item.consumable.name} ×${item.quantity}`)
                      .join(', ')}
                  </p>
                );
              })()}
            </section>
          ))}
        </div>
      )}

      <style jsx>{`
        .checklist-header,
        .detail-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: var(--spacing-sm);
          margin-bottom: var(--spacing-lg);
        }

        .template-filters {
          display: flex;
          gap: var(--spacing-sm);
          margin-bottom: var(--spacing-md);
        }

        .template-list {
          display: grid;
          gap: var(--spacing-md);
        }

        .badge {
          background-color: var(--color-info);
          color: white;
          padding: var(--spacing-xs) var(--spacing-sm);
          border-radius: var(--border-radius);
          font-size: 0.875rem;
        }

        .template-actions {
          display: flex;
          align-items: center;
          gap: var(--spacing-sm);
        }

        @media (max-width: 768px) {
          .checklist-header,
          .detail-header {
            flex-direction: column;
            align-items: flex-start;
          }
        }
      `}</style>
    </div>
  );
}
