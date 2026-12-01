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
import { ChecklistRun, isActiveChecklist } from '../../lib/checklists';

function ChecklistList({
  checklists,
  emptyMessage,
}: {
  checklists: ChecklistRun[];
  emptyMessage: string;
}) {
  if (checklists.length === 0) {
    return <p className="text-muted">{emptyMessage}</p>;
  }

  return (
    <ul className="checklist-list">
      {checklists.map((checklist) => (
        <li key={checklist.id} className="checklist-item">
          <div>
            <strong>{checklist.patient.displayLabel}</strong>
            <p className="text-muted mb-0">{checklist.patient.reference}</p>
            <p className="text-muted mb-0">
              {checklist.template.name} (v{checklist.template.version})
            </p>
          </div>
          <div className="checklist-item-actions">
            <span className="badge">{checklist.status}</span>
            <Link
              href={`/checklists/detail?checklist=${encodeURIComponent(checklist.id)}`}
              className="btn btn-secondary"
            >
              View
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function ChecklistsPage() {
  const [checklists, setChecklists] = useState<ChecklistRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { push } = useRouter();

  const fetchChecklists = useCallback(async () => {
    setLoadError('');
    try {
      const data = await apiRequest<ChecklistRun[]>('/checklists');
      setChecklists(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load checklists'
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

    fetchChecklists();
  }, [push, fetchChecklists]);

  const active = checklists.filter(isActiveChecklist);
  const closed = checklists.filter(
    (checklist) => !isActiveChecklist(checklist)
  );

  return (
    <div className="container">
      <div className="checklist-header">
        <h1>Infusion Checklists</h1>
        <Link href="/checklists/new" className="btn btn-primary">
          New Checklist
        </Link>
      </div>

      {loadError && <div className="alert alert-error">{loadError}</div>}

      {loading ? (
        <div className="text-center">Loading checklists...</div>
      ) : (
        <>
          <section className="card">
            <h2 className="card-title">Active Checklists</h2>
            <ChecklistList
              checklists={active}
              emptyMessage="No active checklists found."
            />
          </section>

          <section className="card">
            <h2 className="card-title">Closed Checklists</h2>
            <ChecklistList
              checklists={closed}
              emptyMessage="No completed or cancelled checklists found."
            />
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

        .checklist-list {
          list-style: none;
          margin: 0;
          padding: 0;
        }

        .checklist-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: var(--spacing-md);
          padding: var(--spacing-md) 0;
          border-top: 1px solid var(--color-border);
        }

        .checklist-item-actions {
          display: flex;
          align-items: center;
          gap: var(--spacing-sm);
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
          .checklist-item {
            flex-direction: column;
            align-items: flex-start;
          }
        }
      `}</style>
    </div>
  );
}
