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

export default function ProcessTemplatesPage() {
  const [templates, setTemplates] = useState<ProcessTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const { push } = useRouter();

  const fetchTemplates = useCallback(async () => {
    setLoadError('');
    try {
      const data = await apiRequest<ProcessTemplate[]>('/process-templates');
      setTemplates(data.filter((template) => template.isActive));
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
  }, [push]);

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
  }, [push, fetchTemplates]);

  return (
    <div className="container">
      <div className="checklist-header">
        <h1>Process Templates</h1>
        <Link href="/process-templates/new" className="btn btn-primary">
          New Process Template
        </Link>
      </div>

      {loadError && <div className="alert alert-error">{loadError}</div>}

      {loading ? (
        <p className="text-muted">Loading process templates...</p>
      ) : templates.length === 0 ? (
        <p className="text-muted">
          No active process templates found.{' '}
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
                  {isAdmin && (
                    <Link
                      href={`/process-templates/edit?template=${encodeURIComponent(
                        template.id
                      )}`}
                      className="btn btn-secondary btn-sm"
                    >
                      Edit
                    </Link>
                  )}
                  <span className="badge">Active</span>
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
                    .map((step) => (
                      <li key={step.id}>
                        <strong>{step.title}</strong>
                        {step.description && (
                          <p className="text-muted mb-0">{step.description}</p>
                        )}
                      </li>
                    ))}
                </ol>
              )}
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
