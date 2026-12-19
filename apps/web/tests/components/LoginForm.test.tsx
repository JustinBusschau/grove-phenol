import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import LoginPage from '../../src/app/login/page'
import { login } from '../../src/lib/auth'
import { useWorkSession } from '../../src/components/WorkSessionProvider'

jest.mock('../../src/components/WorkSessionProvider', () => ({
  useWorkSession: jest.fn(),
}))

jest.mock('next/navigation', () => {
  const push = jest.fn()
  return {
    useRouter: () => ({ push, refresh: jest.fn() }),
    __mockPush: push,
  }
})

jest.mock('../../src/lib/auth', () => {
  const actual = jest.requireActual('../../src/lib/auth')
  return { ...actual, login: jest.fn() }
})

const mockPush = (jest.requireMock('next/navigation') as unknown as { __mockPush: jest.Mock })
  .__mockPush
const mockedLogin = login as jest.MockedFunction<typeof login>
const mockedUseWorkSession = useWorkSession as jest.Mock
const mockWake = jest.fn()
const user = {
  id: '1',
  email: 'test@example.com',
  firstName: 'Test',
  lastName: 'User',
  role: 'CLINICIAN',
}
const successfulLogin = { access_token: 'test-token', user }

describe('LoginForm', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    window.history.pushState({}, '', '/login')
    mockedLogin.mockResolvedValue(successfulLogin)
    mockWake.mockResolvedValue(undefined)
    mockedUseWorkSession.mockReturnValue({
      session: null,
      wake: mockWake,
      isWaking: false,
      error: '',
    })
  })

  afterEach(() => {
    window.history.pushState({}, '', '/')
  })

  const fillCredentials = () => {
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'test@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'password123' },
    })
  }

  it('renders login form elements', () => {
    render(<LoginPage />)

    expect(screen.getByLabelText(/email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /login/i })).toBeInTheDocument()
  })

  it('shows loading state during submission', async () => {
    mockedLogin.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve(successfulLogin), 100)
        })
    )

    render(<LoginPage />)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: /login/i }))

    expect(screen.getByRole('button', { name: /logging in/i })).toBeDisabled()

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^login$/i })).not.toBeDisabled()
    })
  })

  it('wakes the system from the link under the login form', async () => {
    render(<LoginPage />)

    fireEvent.click(
      screen.getByRole('button', { name: /start work session/i })
    )

    await waitFor(() => expect(mockWake).toHaveBeenCalledTimes(1))
  })

  it('shows the active session time under the login form', () => {
    mockedUseWorkSession.mockReturnValue({
      session: { keepAliveUntil: '2026-12-19T10:30:00.000Z' },
      wake: mockWake,
      isWaking: false,
      error: '',
    })

    render(<LoginPage />)

    expect(
      screen.getByText(/system active until/i)
    ).toBeInTheDocument()
  })

  it('validates required fields', () => {
    render(<LoginPage />)

    expect(screen.getByLabelText(/email/i)).toBeRequired()
    expect(screen.getByLabelText(/password/i)).toBeRequired()
  })

  it('stores auth data and redirects on success', async () => {
    render(<LoginPage />)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: /^login$/i }))

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/dashboard'))
    expect(mockedLogin).toHaveBeenCalledWith('test@example.com', 'password123')
    expect(localStorage.getItem('phenol_token')).toBe('test-token')
    expect(localStorage.getItem('phenol_user')).toContain('test@example.com')
  })

  it('shows the API error message on failure', async () => {
    mockedLogin.mockRejectedValue(new Error('Invalid credentials'))

    render(<LoginPage />)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: /^login$/i }))

    expect(await screen.findByText('Invalid credentials')).toBeInTheDocument()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('falls back to a generic error when a non-Error is thrown', async () => {
    mockedLogin.mockRejectedValue('offline')

    render(<LoginPage />)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: /^login$/i }))

    expect(await screen.findByText('Login failed')).toBeInTheDocument()
  })

  it('explains a redirected session expiry', () => {
    window.history.pushState({}, '', '/login?expired=1')

    render(<LoginPage />)

    expect(
      screen.getByText('Your session has expired. Please log in again.')
    ).toBeInTheDocument()
  })
})
