import axios from 'axios'
import { ApiError, getErrorMessage, getErrorStatus } from './api-error'
import { API_BASE_URL, getToken, logout } from './auth'

export { ApiError }

const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please log in again.'
const FORBIDDEN_MESSAGE = 'You do not have permission to perform this action.'

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
}

/**
 * Authenticated API calls use one path for token attachment and auth errors:
 * 401 clears local auth state, 403 is reported without logging the user out.
 */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const token = getToken()

  if (!token) {
    logout()
    throw new ApiError(SESSION_EXPIRED_MESSAGE, 401)
  }

  try {
    const response = await axios.request<T>({
      url: `${API_BASE_URL}${path}`,
      method: options.method ?? 'GET',
      data: options.body,
      headers: {
        ...(options.body !== undefined
          ? { 'Content-Type': 'application/json' }
          : {}),
        Authorization: `Bearer ${token}`,
      },
      withCredentials: true,
    })

    return response.data
  } catch (error) {
    const status = getErrorStatus(error)

    if (status === 401) {
      logout()
      throw new ApiError(SESSION_EXPIRED_MESSAGE, 401)
    }
    if (status === 403) {
      throw new ApiError(FORBIDDEN_MESSAGE, 403)
    }

    throw new ApiError(
      getErrorMessage(error, 'Unable to complete the request'),
      status
    )
  }
}
