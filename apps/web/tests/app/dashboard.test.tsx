import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import DashboardPage from '../../src/app/dashboard/page'
import { getUser, isAuthenticated, logout } from '../../src/lib/auth'
import { apiRequest } from '../../src/lib/api-client'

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
  SESSION_EXPIRED_PATH: '/login?expired=1',
}))

jest.mock('../../src/lib/api-client', () => {
  class ApiError extends Error {
    status?: number

    constructor(message: string, status?: number) {
      super(message)
      this.status = status
    }
  }

  return { ApiError, apiRequest: jest.fn() }
})

const MockApiError = (
  jest.requireMock('../../src/lib/api-client') as unknown as {
    ApiError: new (message: string, status?: number) => Error
  }
).ApiError

const mockPush = (jest.requireMock('next/navigation') as unknown as { __mockPush: jest.Mock })
  .__mockPush
const mockedGetUser = getUser as jest.MockedFunction<typeof getUser>
const mockedIsAuthenticated = isAuthenticated as jest.MockedFunction<typeof isAuthenticated>
const mockedLogout = logout as jest.MockedFunction<typeof logout>
const mockedApiRequest = apiRequest as jest.MockedFunction<typeof apiRequest>
const user = {
  id: 'user-1',
  email: 'clinician@phenol.local',
  firstName: 'Test',
  lastName: 'Clinician',
  role: 'CLINICIAN',
}
const medications = [
  {
    id: 'med-1',
    name: 'Immunoglobulin',
    description: 'IV infusion',
    concentration: '10g',
    unit: 'vial',
  },
]

describe('DashboardPage', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    mockedIsAuthenticated.mockReturnValue(true)
    mockedGetUser.mockReturnValue(user)
    mockedApiRequest.mockResolvedValue(medications)
  })

  it('redirects unauthenticated visitors to login', () => {
    mockedIsAuthenticated.mockReturnValue(false)

    render(<DashboardPage />)

    expect(mockPush).toHaveBeenCalledWith('/login')
    expect(mockedApiRequest).not.toHaveBeenCalled()
  })

  it('clears inconsistent auth state when the user record is missing', () => {
    mockedGetUser.mockReturnValue(null)

    render(<DashboardPage />)

    expect(mockedLogout).toHaveBeenCalled()
    expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    expect(mockedApiRequest).not.toHaveBeenCalled()
  })

  it('loads and displays medications for an authenticated user', async () => {
    render(<DashboardPage />)

    expect(await screen.findByText('Immunoglobulin')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /welcome, test!/i })).toBeInTheDocument()
    expect(mockedApiRequest).toHaveBeenCalledWith('/medications')
  })

  it('redirects to login with an expiry message after a 401', async () => {
    mockedApiRequest.mockRejectedValue(
      new MockApiError('Your session has expired. Please log in again.', 401)
    )

    render(<DashboardPage />)

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith('/login?expired=1')
    )
    expect(
      screen.queryByText('Your session has expired. Please log in again.')
    ).not.toBeInTheDocument()
  })

  it('shows a permission error after a 403 without logging out', async () => {
    mockedApiRequest.mockRejectedValue(
      new MockApiError('You do not have permission to perform this action.', 403)
    )

    render(<DashboardPage />)

    expect(
      await screen.findByText('You do not have permission to perform this action.')
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /welcome, test!/i })).toBeInTheDocument()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('shows a user-facing error when loading fails for another reason', async () => {
    mockedApiRequest.mockRejectedValue(new Error('offline'))

    render(<DashboardPage />)

    expect(await screen.findByText('offline')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /welcome, test!/i })).toBeInTheDocument()
  })

  it('uses a fallback message when a non-Error is thrown', async () => {
    mockedApiRequest.mockRejectedValue('offline')

    render(<DashboardPage />)

    expect(
      await screen.findByText('Unable to load medications')
    ).toBeInTheDocument()
  })

  it('navigates from the quick action buttons', async () => {
    render(<DashboardPage />)

    fireEvent.click(await screen.findByRole('button', { name: /new checklist/i }))
    fireEvent.click(screen.getByRole('button', { name: /check inventory/i }))
    fireEvent.click(screen.getByRole('button', { name: /new patient/i }))

    expect(mockPush).toHaveBeenCalledWith('/checklists/new')
    expect(mockPush).toHaveBeenCalledWith('/inventory')
    expect(mockPush).toHaveBeenCalledWith('/patients/new')
  })

  it('places quick actions above recent medications', async () => {
    render(<DashboardPage />)

    await screen.findByText('Immunoglobulin')

    const headings = screen.getAllByRole('heading').map((heading) => heading.textContent)
    expect(headings.indexOf('Quick actions')).toBeLessThan(
      headings.indexOf('Recent medications')
    )
  })
})
