'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useWorkSession } from '@/components/WorkSessionProvider'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getErrorMessage } from '../../lib/api-error'
import { login, saveAuthData } from '../../lib/auth'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [sessionExpired] = useState(() =>
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('expired')
  )
  const router = useRouter()
  const { session, wake, isWaking, error: wakeError } = useWorkSession()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError('')

    try {
      const result = await login(email, password)
      saveAuthData(result.access_token, result.user)
      router.push('/dashboard')
    } catch (error) {
      setError(getErrorMessage(error, 'Login failed'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-sm py-6 sm:py-10">
      <Card>
        <CardHeader>
          <CardTitle>Login</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {sessionExpired && (
            <Alert>
              <AlertDescription>
                Your session has expired. Please log in again.
              </AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                type="email"
                id="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                type="password"
                id="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? 'Logging in...' : 'Login'}
            </Button>
          </form>

          <div className="space-y-2 border-t pt-4">
            <button
              type="button"
              disabled={isWaking}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline disabled:opacity-50"
              onClick={() => void wake()}
            >
              {isWaking ? 'Waking the system...' : 'Start work session'}
            </button>
            <p className="text-xs text-muted-foreground">
              Wakes the API and database before login. The system stays
              responsive for up to 90 minutes, then sleeps after 15 minutes
              with no activity.
            </p>
            {session && (
              <p className="text-xs text-muted-foreground">
                System active until {session.keepAliveUntil}.
              </p>
            )}
            {wakeError && (
              <Alert variant="destructive">
                <AlertDescription>{wakeError}</AlertDescription>
              </Alert>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
