'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../lib/auth'
import { ApiError, apiRequest } from '../../lib/api-client'

interface Medication {
  id: string
  name: string
  description?: string
  concentration: string
  unit: string
}

export default function DashboardPage() {
  const [user, setUser] = useState<{
    id: string
    email: string
    firstName: string
    lastName: string
    role: string
  } | null>(null)
  const [medications, setMedications] = useState<Medication[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const { push } = useRouter()

  const fetchMedications = useCallback(async () => {
    setLoadError('')
    try {
      const data = await apiRequest<Medication[]>('/medications')
      setMedications(data)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH)
        return
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load medications'
      )
    } finally {
      setLoading(false)
    }
  }, [push])

  useEffect(() => {
    if (!isAuthenticated()) {
      push('/login')
      return
    }

    const userData = getUser()
    if (!userData) {
      logout()
      push(SESSION_EXPIRED_PATH)
      return
    }

    setUser(userData)
    fetchMedications()
  }, [push, fetchMedications])

  const handleLogout = () => {
    logout()
    push('/login')
  }

  if (!user) {
    return <div className="text-center">Loading...</div>
  }

  return (
    <div className="container">
      <div className="card mb-4">
        <div className="card-header">
          <h1 className="card-title">Welcome, {user.firstName}!</h1>
          <p className="text-muted">Role: {user.role}</p>
        </div>

        <div className="mb-4">
          <h2>Quick Actions</h2>
          <div className="d-flex gap-3">
            <button
              onClick={() => push('/checklists')}
              className="btn btn-primary"
            >
              New Checklist
            </button>
            <button
              onClick={() => push('/medications')}
              className="btn btn-secondary"
            >
              View Medications
            </button>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Recent Medications</h2>
        </div>

        {loadError && (
          <div className="alert alert-error" style={{ margin: '1rem' }}>
            {loadError}
          </div>
        )}

        {loading ? (
          <div className="text-center">Loading medications...</div>
        ) : (
          <div className="medications-grid">
            {medications.slice(0, 6).map((med) => (
              <div key={med.id} className="card mb-3">
                <div className="card-body">
                  <h3>{med.name}</h3>
                  <p className="text-muted">{med.description}</p>
                  <div className="medication-details">
                    <span className="badge">{med.concentration}</span>
                    <span className="badge">{med.unit}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="text-center mt-4">
        <button onClick={handleLogout} className="btn btn-secondary">
          Logout
        </button>
      </div>

      <style jsx>{`
        .medications-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
          gap: 1rem;
        }

        .medication-details {
          display: flex;
          gap: 0.5rem;
          margin-top: 0.5rem;
        }

        .badge {
          background-color: var(--color-info);
          color: white;
          padding: 0.25rem 0.5rem;
          border-radius: 1rem;
          font-size: 0.875rem;
        }

        .d-flex {
          display: flex;
        }

        .gap-3 {
          gap: 0.75rem;
        }
      `}</style>
    </div>
  )
}
