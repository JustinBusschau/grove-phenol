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

interface Medication {
  id: string;
  name: string;
  description?: string | null;
  concentration: string;
  unit: string;
  isActive: boolean;
  _count?: { processTemplates: number };
}

export default function MedicationsPage() {
  const [medications, setMedications] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const { push } = useRouter();

  const fetchMedications = useCallback(async () => {
    setLoadError('');
    try {
      const data = await apiRequest<Medication[]>('/medications');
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
      setLoading(false);
    }
  }, [push]);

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
    setIsAdmin(userData.role === 'ADMIN');
    fetchMedications();
  }, [push, fetchMedications]);

  const handleDeactivate = async (id: string) => {
    setActionError('');
    try {
      await apiRequest(`/medications/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await fetchMedications();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to deactivate medication'
      );
    }
  };

  return (
    <div className="container">
      <div className="card mb-4">
        <div className="card-header">
          <div>
            <h1 className="card-title">Medications</h1>
            <p className="text-muted">
              Active medications available for process templates. Deactivated
              medications are hidden.
            </p>
          </div>
          <Link href="/medications/new" className="btn btn-primary">
            New medication
          </Link>
        </div>
      </div>

      <div className="card">
        {loadError && <div className="alert alert-error">{loadError}</div>}
        {actionError && <div className="alert alert-error">{actionError}</div>}
        {loading ? (
          <div className="text-center">Loading medications...</div>
        ) : medications.length === 0 ? (
          <p className="text-muted">No active medications found.</p>
        ) : (
          <ul className="checklist-list">
            {medications.map((med) => (
              <li key={med.id} className="checklist-item">
                <div>
                  <strong>{med.name}</strong>
                  <p className="text-muted mb-0">
                    {med.concentration} {med.unit}
                  </p>
                  {med.description && (
                    <p className="text-muted mb-0">{med.description}</p>
                  )}
                  {typeof med._count?.processTemplates === 'number' && (
                    <p className="text-muted mb-0">
                      Active templates: {med._count.processTemplates}
                    </p>
                  )}
                </div>
                <div className="d-flex gap-2">
                  <Link
                    href={`/medications/edit?medication=${encodeURIComponent(med.id)}`}
                    className="btn btn-secondary btn-sm"
                  >
                    Edit
                  </Link>
                  {isAdmin && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDeactivate(med.id)}
                    >
                      Deactivate
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
