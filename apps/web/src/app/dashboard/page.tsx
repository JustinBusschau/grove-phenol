'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ClipboardList, Package, UserPlus } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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

  if (!user) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Loading...
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${user.firstName}!`}
        description={
          <span className="inline-flex items-center gap-2">
            Signed in as {user.email}
            <Badge variant="secondary">{user.role}</Badge>
          </span>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Quick actions</CardTitle>
          <CardDescription>
            Start a checklist, check stock, or add a patient.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-3">
          <Button onClick={() => push('/checklists/new')}>
            <ClipboardList aria-hidden="true" />
            New checklist
          </Button>
          <Button variant="outline" onClick={() => push('/inventory')}>
            <Package aria-hidden="true" />
            Check inventory
          </Button>
          <Button variant="outline" onClick={() => push('/patients/new')}>
            <UserPlus aria-hidden="true" />
            New patient
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent medications</CardTitle>
          <CardDescription>
            The medications currently available for checklist runs.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadError && (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{loadError}</AlertDescription>
            </Alert>
          )}

          {loading ? (
            <p className="text-sm text-muted-foreground">
              Loading medications...
            </p>
          ) : medications.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No medications found.
            </p>
          ) : (
            <ul className="divide-y">
              {medications.slice(0, 6).map((med) => (
                <li key={med.id} className="flex flex-col gap-1 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{med.name}</span>
                    <Badge variant="secondary">{med.concentration}</Badge>
                    <Badge variant="outline">{med.unit}</Badge>
                  </div>
                  {med.description && (
                    <span className="text-sm text-muted-foreground">
                      {med.description}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
