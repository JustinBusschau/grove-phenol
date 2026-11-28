import axios from 'axios'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import DashboardPage from '../../src/app/dashboard/page'
import { getUser, isAuthenticated, logout } from '../../src/lib/auth'

jest.mock('axios')
jest.mock('next/navigation', () => {
  const push = jest.fn()
  return {
    useRouter: () => ({ push }),
    __mockPush: push,
  }
})
jest.mock('../../src/lib/auth', () => ({
  getUser: jest.fn(),
  isAuthenticated: jest.fn(),
  logout: jest.fn(),
}))

const mockPush = (jest.requireMock('next/navigation') as unknown as { __mockPush: jest.Mock })
  .__mockPush
const mockedAxios = axios as jest.Mocked<typeof axios>
const mockedGetUser = getUser as jest.MockedFunction<typeof getUser>
const mockedIsAuthenticated = isAuthenticated as jest.MockedFunction<typeof isAuthenticated>
const mockedLogout = logout as jest.MockedFunction<typeof logout>
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:23001'
const user = {
  id: 'user-1',
  email: 'clinician@phenol.local',
  firstName: 'Test',
  lastName: 'Clinician',
  role: 'CLINICIAN',
}

describe('DashboardPage', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    mockedIsAuthenticated.mockReturnValue(true)
    mockedGetUser.mockReturnValue(user)
    mockedAxios.get.mockResolvedValue({
      data: [
        {
          id: 'med-1',
          name: 'Immunoglobulin',
          description: 'IV infusion',
          concentration: '10g',
          unit: 'vial',
        },
      ],
    })
  })

  it('redirects unauthenticated visitors to login', () => {
    mockedIsAuthenticated.mockReturnValue(false)

    render(<DashboardPage />)

    expect(mockPush).toHaveBeenCalledWith('/login')
    expect(mockedAxios.get).not.toHaveBeenCalled()
  })

  it('loads and displays medications for an authenticated user', async () => {
    localStorage.setItem('phenol_token', 'token')

    render(<DashboardPage />)

    expect(await screen.findByText('Immunoglobulin')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /welcome, test!/i })).toBeInTheDocument()
    expect(mockedAxios.get).toHaveBeenCalledWith(
      `${API_BASE_URL}/medications`,
      expect.objectContaining({
        headers: { Authorization: 'Bearer token' },
        withCredentials: true,
      }),
    )
  })

  it('still renders when medication loading fails', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    mockedAxios.get.mockRejectedValue(new Error('offline'))

    render(<DashboardPage />)

    await waitFor(() => expect(consoleError).toHaveBeenCalled())
    expect(screen.getByRole('heading', { name: /welcome, test!/i })).toBeInTheDocument()
    consoleError.mockRestore()
  })

  it('logs out through the auth helper', async () => {
    render(<DashboardPage />)

    fireEvent.click(await screen.findByRole('button', { name: /^logout$/i }))

    expect(mockedLogout).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledWith('/login')
  })
})
