import axios from 'axios'
import { ApiError, apiRequest } from '../../src/lib/api-client'
import { API_BASE_URL } from '../../src/lib/auth'

jest.mock('axios')

const mockedAxios = axios as jest.Mocked<typeof axios>

describe('apiRequest', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
  })

  it('attaches the bearer token and returns the response body', async () => {
    localStorage.setItem('phenol_token', 'token')
    mockedAxios.request.mockResolvedValue({ data: [{ id: 'med-1' }] })

    await expect(apiRequest('/medications')).resolves.toEqual([{ id: 'med-1' }])

    expect(mockedAxios.request).toHaveBeenCalledWith({
      url: `${API_BASE_URL}/medications`,
      method: 'GET',
      data: undefined,
      headers: { Authorization: 'Bearer token' },
      withCredentials: true,
    })
  })

  it('sends JSON bodies with the configured method', async () => {
    localStorage.setItem('phenol_token', 'token')
    mockedAxios.request.mockResolvedValue({ data: { id: 'checklist-1' } })

    await apiRequest('/checklists', {
      method: 'POST',
      body: { patientId: 'PT-ABC123' },
    })

    expect(mockedAxios.request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        data: { patientId: 'PT-ABC123' },
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token',
        },
      })
    )
  })

  it('clears auth state and reports a 401 as session expiry', async () => {
    localStorage.setItem('phenol_token', 'token')
    localStorage.setItem('phenol_user', JSON.stringify({ id: 'user-1' }))
    mockedAxios.request.mockRejectedValue({
      response: { status: 401, data: { message: 'Unauthorized' } },
    })

    await expect(apiRequest('/medications')).rejects.toMatchObject({
      status: 401,
      message: 'Your session has expired. Please log in again.',
    })
    expect(localStorage.getItem('phenol_token')).toBeNull()
    expect(localStorage.getItem('phenol_user')).toBeNull()
  })

  it('keeps auth state and reports a 403 as a permission error', async () => {
    localStorage.setItem('phenol_token', 'token')
    mockedAxios.request.mockRejectedValue({
      response: { status: 403, data: { message: 'Forbidden resource' } },
    })

    await expect(apiRequest('/medications')).rejects.toMatchObject({
      status: 403,
      message: 'You do not have permission to perform this action.',
    })
    expect(localStorage.getItem('phenol_token')).toBe('token')
  })

  it('joins API validation messages', async () => {
    localStorage.setItem('phenol_token', 'token')
    mockedAxios.request.mockRejectedValue({
      response: {
        status: 400,
        data: { message: ['bad patientId', 'notes too long'] },
      },
    })

    await expect(apiRequest('/checklists')).rejects.toMatchObject({
      status: 400,
      message: 'bad patientId notes too long',
    })
  })

  it('fails as session expiry when no token is stored', async () => {
    await expect(apiRequest('/medications')).rejects.toMatchObject({
      status: 401,
      message: 'Your session has expired. Please log in again.',
    })
    expect(mockedAxios.request).not.toHaveBeenCalled()
  })

  it('re-exports ApiError', () => {
    const error = new ApiError('nope', 500)
    expect(error).toBeInstanceOf(Error)
    expect(error.status).toBe(500)
  })
})
