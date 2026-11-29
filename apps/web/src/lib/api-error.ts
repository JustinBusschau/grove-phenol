export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

interface ErrorWithResponse {
  response?: {
    status?: number
    data?: {
      message?: string | string[]
      error?: string
    }
  }
}

function asErrorWithResponse(error: unknown): ErrorWithResponse | null {
  return error && typeof error === 'object' ? (error as ErrorWithResponse) : null
}

export function getErrorStatus(error: unknown): number | undefined {
  return asErrorWithResponse(error)?.response?.status
}

export function getErrorMessage(
  error: unknown,
  fallback = 'Request failed'
): string {
  const data = asErrorWithResponse(error)?.response?.data
  const message = data?.message

  if (Array.isArray(message) && message.length > 0) {
    return message.join(' ')
  }
  if (typeof message === 'string' && message.trim()) {
    return message
  }
  if (typeof data?.error === 'string' && data.error.trim()) {
    return data.error
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message
  }

  return fallback
}
