import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import LoginPage from '../../src/app/login/page'

jest.mock('next/navigation', () => {
  const push = jest.fn()
  return {
    useRouter: () => ({ push, refresh: jest.fn() }),
    __mockPush: push,
  }
})

const mockPush = (jest.requireMock('next/navigation') as unknown as { __mockPush: jest.Mock })
  .__mockPush
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:23001'
const successfulResponse = {
  ok: true,
  json: () =>
    Promise.resolve({
      access_token: 'test-token',
      user: {
        id: '1',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        role: 'CLINICIAN',
      },
    }),
}

describe('LoginForm', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    global.fetch = jest.fn().mockResolvedValue(successfulResponse)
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
    ;(fetch as jest.Mock).mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve(successfulResponse), 100)
        }),
    )

    render(<LoginPage />)

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'test@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'password123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /login/i }))

    expect(screen.getByRole('button', { name: /logging in/i })).toBeDisabled()

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^login$/i })).not.toBeDisabled()
    })
  })

  it('validates required fields', () => {
    render(<LoginPage />)

    expect(screen.getByLabelText(/email/i)).toBeRequired()
    expect(screen.getByLabelText(/password/i)).toBeRequired()
  })

  it('stores auth data and redirects on success', async () => {
    render(<LoginPage />)

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'test@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'password123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^login$/i }))

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/dashboard'))
    expect(fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/auth/login`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'test@example.com', password: 'password123' }),
      }),
    )
    expect(localStorage.getItem('phenol_token')).toBe('test-token')
    expect(localStorage.getItem('phenol_user')).toContain('test@example.com')
  })

  it('shows the API error message on failure', async () => {
    ;(fetch as jest.Mock).mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ message: 'Invalid credentials' }),
    })

    render(<LoginPage />)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: /^login$/i }))

    expect(await screen.findByText('Invalid credentials')).toBeInTheDocument()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('falls back to a generic error when a non-Error is thrown', async () => {
    ;(fetch as jest.Mock).mockRejectedValue('offline')

    render(<LoginPage />)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: /^login$/i }))

    expect(await screen.findByText('Login failed')).toBeInTheDocument()
  })
})
