import axios from 'axios'
import { getErrorMessage } from './api-error'
import { API_BASE_URL } from './auth'

export const WORK_SESSION_STORAGE_KEY = 'phenol_work_session'

export interface WorkSession {
  status: 'active'
  startedAt: string
  keepAliveUntil: string
  lastActivityAt: string
  keepAliveWindowMs: number
  heartbeatEveryMs: number
  sleepAfterMs: number
}

interface AvailabilityResponse {
  status: 'active' | 'inactive'
  startedAt: string | null
  keepAliveUntil: string | null
  lastActivityAt: string | null
  keepAliveWindowMs: number
  heartbeatEveryMs: number
  sleepAfterMs: number
}

function isWorkSession(value: unknown): value is WorkSession {
  if (!value || typeof value !== 'object') return false

  const candidate = value as Partial<WorkSession>
  return (
    candidate.status === 'active' &&
    typeof candidate.startedAt === 'string' &&
    typeof candidate.keepAliveUntil === 'string' &&
    Number.isFinite(Date.parse(candidate.keepAliveUntil)) &&
    typeof candidate.lastActivityAt === 'string' &&
    typeof candidate.keepAliveWindowMs === 'number' &&
    typeof candidate.heartbeatEveryMs === 'number' &&
    typeof candidate.sleepAfterMs === 'number'
  )
}

async function postAvailability(path: string): Promise<AvailabilityResponse> {
  try {
    const response = await axios.post<AvailabilityResponse>(
      `${API_BASE_URL}${path}`
    )
    return response.data
  } catch (error) {
    throw new Error(getErrorMessage(error, 'Unable to update the work session'))
  }
}

function storeWorkSession(session: WorkSession): void {
  localStorage.setItem(WORK_SESSION_STORAGE_KEY, JSON.stringify(session))
}

export async function wakeWorkSession(): Promise<WorkSession> {
  const response = await postAvailability('/availability/wake')

  if (!isWorkSession(response)) {
    throw new Error('The work session did not start')
  }

  storeWorkSession(response)
  return response
}

export async function sendWorkSessionKeepalive(): Promise<WorkSession | null> {
  const response = await postAvailability('/availability/keepalive')

  if (!isWorkSession(response)) {
    clearWorkSession()
    return null
  }

  storeWorkSession(response)
  return response
}

export function readWorkSession(): WorkSession | null {
  try {
    const stored = localStorage.getItem(WORK_SESSION_STORAGE_KEY)
    if (!stored) return null

    const parsed: unknown = JSON.parse(stored)
    return isWorkSession(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function clearWorkSession(): void {
  localStorage.removeItem(WORK_SESSION_STORAGE_KEY)
}

export function isWorkSessionActive(
  session: WorkSession,
  now: number = Date.now()
): boolean {
  return Date.parse(session.keepAliveUntil) > now
}
