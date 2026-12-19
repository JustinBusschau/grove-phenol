import axios from 'axios'
import {
  WORK_SESSION_STORAGE_KEY,
  clearWorkSession,
  readWorkSession,
  sendWorkSessionKeepalive,
  wakeWorkSession,
} from '../../src/lib/availability'

jest.mock('../../src/lib/auth', () => ({
  API_BASE_URL: 'https://api.test',
}))

jest.mock('axios')

const mockedPost = axios.post as jest.Mock
const activeResponse = {
  status: 'active',
  startedAt: '2026-12-19T09:00:00.000Z',
  keepAliveUntil: '2026-12-19T10:30:00.000Z',
  lastActivityAt: '2026-12-19T09:00:00.000Z',
  keepAliveWindowMs: 90 * 60 * 1000,
  heartbeatEveryMs: 5 * 60 * 1000,
  sleepAfterMs: 15 * 60 * 1000,
}

describe('availability helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
  })

  it('posts to the wake endpoint and stores the returned session', async () => {
    mockedPost.mockResolvedValue({ data: activeResponse })

    const session = await wakeWorkSession()

    expect(mockedPost).toHaveBeenCalledWith(
      'https://api.test/availability/wake'
    )
    expect(session).toEqual(activeResponse)
    expect(
      JSON.parse(localStorage.getItem(WORK_SESSION_STORAGE_KEY) ?? '{}')
    ).toEqual(activeResponse)
  })

  it('posts to the keepalive endpoint and returns null when expired', async () => {
    mockedPost.mockResolvedValue({ data: { status: 'inactive' } })

    await expect(sendWorkSessionKeepalive()).resolves.toBeNull()

    expect(mockedPost).toHaveBeenCalledWith(
      'https://api.test/availability/keepalive'
    )
  })

  it('ignores malformed stored sessions', () => {
    localStorage.setItem(WORK_SESSION_STORAGE_KEY, '{not-json')

    expect(readWorkSession()).toBeNull()
  })

  it('clears stored sessions', () => {
    localStorage.setItem(WORK_SESSION_STORAGE_KEY, JSON.stringify(activeResponse))

    clearWorkSession()

    expect(localStorage.getItem(WORK_SESSION_STORAGE_KEY)).toBeNull()
  })

  it('surfaces API error messages', async () => {
    mockedPost.mockRejectedValue({
      response: { data: { message: 'Database unavailable' }, status: 503 },
    })

    await expect(wakeWorkSession()).rejects.toThrow('Database unavailable')
  })
})
