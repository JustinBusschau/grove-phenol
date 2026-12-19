import { act, render, screen, waitFor } from '@testing-library/react'
import {
  WorkSessionProvider,
  useWorkSession,
} from '../../src/components/WorkSessionProvider'
import {
  clearWorkSession,
  readWorkSession,
  sendWorkSessionKeepalive,
  wakeWorkSession,
} from '../../src/lib/availability'

jest.mock('../../src/lib/availability', () => ({
  WORK_SESSION_STORAGE_KEY: 'phenol_work_session',
  clearWorkSession: jest.fn(),
  readWorkSession: jest.fn(),
  sendWorkSessionKeepalive: jest.fn(),
  wakeWorkSession: jest.fn(),
}))

const mockedClear = clearWorkSession as jest.Mock
const mockedRead = readWorkSession as jest.Mock
const mockedKeepalive = sendWorkSessionKeepalive as jest.Mock
const mockedWake = wakeWorkSession as jest.Mock

const session = {
  status: 'active' as const,
  startedAt: '2026-12-19T09:00:00.000Z',
  keepAliveUntil: '2026-12-19T10:30:00.000Z',
  lastActivityAt: '2026-12-19T09:00:00.000Z',
  keepAliveWindowMs: 90 * 60 * 1000,
  heartbeatEveryMs: 5 * 60 * 1000,
  sleepAfterMs: 15 * 60 * 1000,
}

function Consumer() {
  const { session: current, wake, isWaking, error } = useWorkSession()

  return (
    <div>
      <span data-testid="session">
        {current ? current.keepAliveUntil : 'inactive'}
      </span>
      <span data-testid="error">{error}</span>
      <button type="button" onClick={() => void wake().catch(() => {})}>
        {isWaking ? 'Waking' : 'Wake system'}
      </button>
    </div>
  )
}

describe('WorkSessionProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-12-19T09:00:00.000Z'))
    mockedRead.mockReturnValue(null)
    mockedWake.mockResolvedValue(session)
    mockedKeepalive.mockResolvedValue(session)
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('loads a stored session on mount', () => {
    mockedRead.mockReturnValue(session)

    render(
      <WorkSessionProvider>
        <Consumer />
      </WorkSessionProvider>
    )

    expect(screen.getByTestId('session')).toHaveTextContent(
      session.keepAliveUntil
    )
  })

  it('starts a session and exposes it to the page', async () => {
    render(
      <WorkSessionProvider>
        <Consumer />
      </WorkSessionProvider>
    )

    await act(async () => {
      screen.getByRole('button', { name: /wake system/i }).click()
    })

    expect(mockedWake).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('session')).toHaveTextContent(
      session.keepAliveUntil
    )
  })

  it('sends a heartbeat every five minutes while the session is active', async () => {
    mockedRead.mockReturnValue(session)

    render(
      <WorkSessionProvider>
        <Consumer />
      </WorkSessionProvider>
    )

    await act(async () => {
      jest.advanceTimersByTime(5 * 60 * 1000)
    })

    await waitFor(() => expect(mockedKeepalive).toHaveBeenCalledTimes(1))
    expect(screen.getByTestId('session')).toHaveTextContent(
      session.keepAliveUntil
    )
  })

  it('clears a session once its keepalive window has passed', async () => {
    mockedRead.mockReturnValue({
      ...session,
      keepAliveUntil: '2026-12-19T08:59:00.000Z',
    })

    render(
      <WorkSessionProvider>
        <Consumer />
      </WorkSessionProvider>
    )

    expect(mockedClear).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('session')).toHaveTextContent('inactive')

    await act(async () => {
      jest.advanceTimersByTime(5 * 60 * 1000)
    })
    expect(mockedKeepalive).not.toHaveBeenCalled()
  })

  it('shows a failed wake as an error', async () => {
    mockedWake.mockRejectedValue(new Error('Database unavailable'))

    render(
      <WorkSessionProvider>
        <Consumer />
      </WorkSessionProvider>
    )

    await act(async () => {
      screen.getByRole('button', { name: /wake system/i }).click()
    })

    expect(await screen.findByTestId('error')).toHaveTextContent(
      'Database unavailable'
    )
  })
})
