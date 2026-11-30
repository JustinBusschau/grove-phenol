import axios from 'axios'
import {
  User,
  getUser,
  getToken,
  isAuthenticated,
  login,
  logout,
  saveAuthData,
} from '../../src/lib/auth'

jest.mock('axios')

const mockedAxios = axios as jest.Mocked<typeof axios>
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:23001'
const user: User = {
  id: 'user-1',
  email: 'clinician@phenol.local',
  firstName: 'Test',
  lastName: 'Clinician',
  role: 'CLINICIAN',
}

describe('auth helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
  })

  describe('login', () => {
    it('posts credentials and returns the response payload', async () => {
      const response = { access_token: 'token', user }
      mockedAxios.post.mockResolvedValue({ data: response })

      await expect(login(user.email, 'password')).resolves.toEqual(response)
      expect(mockedAxios.post).toHaveBeenCalledWith(
        `${API_BASE_URL}/auth/login`,
        { email: user.email, password: 'password' },
        expect.objectContaining({
          headers: { 'Content-Type': 'application/json' },
          withCredentials: true,
        }),
      )
    })

    it('uses the API error message when one is supplied', async () => {
      mockedAxios.post.mockRejectedValue({ response: { data: { message: 'Invalid credentials' } } })

      await expect(login(user.email, 'wrong')).rejects.toThrow('Invalid credentials')
    })

    it('falls back to invalid credentials for a 401 with no message', async () => {
      mockedAxios.post.mockRejectedValue({ response: { status: 401, data: {} } })

      await expect(login(user.email, 'wrong')).rejects.toThrow('Invalid credentials')
    })

    it('falls back to a generic API failure message', async () => {
      mockedAxios.post.mockRejectedValue({ response: { data: {} } })

      await expect(login(user.email, 'wrong')).rejects.toThrow('Login failed')
    })

    it('reports network failures distinctly', async () => {
      mockedAxios.post.mockRejectedValue({ request: {} })

      await expect(login(user.email, 'password')).rejects.toThrow(
        'Network error - please check your connection',
      )
    })

    it('reports unknown failures generically', async () => {
      mockedAxios.post.mockRejectedValue(new Error('unexpected'))

      await expect(login(user.email, 'password')).rejects.toThrow(
        'Login failed - please try again',
      )
    })
  })

  it('saves, reads and clears auth state', () => {
    expect(getToken()).toBeNull()
    expect(getUser()).toBeNull()
    expect(isAuthenticated()).toBe(false)

    saveAuthData('token', user)

    expect(getToken()).toBe('token')
    expect(getUser()).toEqual(user)
    expect(isAuthenticated()).toBe(true)

    logout()

    expect(getToken()).toBeNull()
    expect(getUser()).toBeNull()
    expect(isAuthenticated()).toBe(false)
  })
})
