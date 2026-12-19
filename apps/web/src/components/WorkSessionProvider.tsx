'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { getErrorMessage } from '../lib/api-error'
import {
  WORK_SESSION_STORAGE_KEY,
  clearWorkSession,
  readWorkSession,
  sendWorkSessionKeepalive,
  wakeWorkSession,
  type WorkSession,
} from '../lib/availability'

interface WorkSessionContextValue {
  session: WorkSession | null
  isWaking: boolean
  error: string
  wake: () => Promise<WorkSession | null>
  refresh: () => void
}

const WorkSessionContext = createContext<WorkSessionContextValue | null>(null)

const POLL_INTERVAL_MS = 1000
const RETRY_INTERVAL_MS = 60_000

export function WorkSessionProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [session, setSession] = useState<WorkSession | null>(null)
  const [isWaking, setIsWaking] = useState(false)
  const [error, setError] = useState('')
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const refresh = useCallback(() => {
    const next = readWorkSession()
    setSession((current) =>
      JSON.stringify(current) === JSON.stringify(next) ? current : next
    )
  }, [])

  const wake = useCallback(async () => {
    setIsWaking(true)
    setError('')

    try {
      const next = await wakeWorkSession()
      setSession(next)
      return next
    } catch (error) {
      setError(getErrorMessage(error, 'Unable to wake the system'))
      return null
    } finally {
      setIsWaking(false)
    }
  }, [])

  useEffect(() => {
    refresh()

    const onStorage = (event: StorageEvent) => {
      if (event.key === WORK_SESSION_STORAGE_KEY || event.key === null) {
        refresh()
      }
    }

    window.addEventListener('storage', onStorage)
    const poll = setInterval(refresh, POLL_INTERVAL_MS)

    return () => {
      window.removeEventListener('storage', onStorage)
      clearInterval(poll)
      clearTimer()
    }
  }, [refresh, clearTimer])

  useEffect(() => {
    clearTimer()

    if (!session) return

    const expiresAt = Date.parse(session.keepAliveUntil)
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      clearWorkSession()
      setSession(null)
      return
    }

    const heartbeat = Math.max(1000, session.heartbeatEveryMs)
    const delay = Math.max(
      1000,
      Math.min(heartbeat, expiresAt - Date.now())
    )

    timerRef.current = setTimeout(async () => {
      if (Date.now() >= expiresAt) {
        clearWorkSession()
        setSession(null)
        return
      }

      try {
        const next = await sendWorkSessionKeepalive()
        setSession(next)
      } catch (error) {
        setError(
          getErrorMessage(error, 'Unable to keep the work session active')
        )
        timerRef.current = setTimeout(
          refresh,
          Math.max(1000, Math.min(RETRY_INTERVAL_MS, expiresAt - Date.now()))
        )
      }
    }, delay)

    return clearTimer
  }, [session, clearTimer, refresh])

  return (
    <WorkSessionContext.Provider
      value={{ session, isWaking, error, wake, refresh }}
    >
      {children}
    </WorkSessionContext.Provider>
  )
}

export function useWorkSession(): WorkSessionContextValue {
  const context = useContext(WorkSessionContext)
  if (!context) {
    throw new Error('useWorkSession must be used inside WorkSessionProvider')
  }
  return context
}
