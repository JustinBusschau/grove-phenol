import { getErrorMessage, getErrorStatus } from '../../src/lib/api-error'

describe('getErrorStatus', () => {
  it('returns undefined for non-object errors', () => {
    expect(getErrorStatus(null)).toBeUndefined()
    expect(getErrorStatus('offline')).toBeUndefined()
  })

  it('returns the status from an axios-like error', () => {
    expect(getErrorStatus({ response: { status: 401 } })).toBe(401)
  })
})

describe('getErrorMessage', () => {
  it('joins array messages from the API', () => {
    expect(
      getErrorMessage(
        { response: { data: { message: ['bad patientId', 'notes too long'] } } },
        'fallback'
      )
    ).toBe('bad patientId notes too long')
  })

  it('returns a string message from the API', () => {
    expect(
      getErrorMessage(
        { response: { data: { message: 'Invalid credentials' } } },
        'fallback'
      )
    ).toBe('Invalid credentials')
  })

  it('uses the error field when no message is present', () => {
    expect(
      getErrorMessage(
        { response: { data: { error: 'Gateway error' } } },
        'fallback'
      )
    ).toBe('Gateway error')
  })

  it('ignores a blank error field', () => {
    expect(
      getErrorMessage({ response: { data: { error: '   ' } } }, 'fallback')
    ).toBe('fallback')
  })

  it('uses the message from an Error instance', () => {
    expect(getErrorMessage(new Error('boom'), 'fallback')).toBe('boom')
  })

  it('ignores a blank Error message', () => {
    expect(getErrorMessage(new Error('   '), 'fallback')).toBe('fallback')
  })

  it('uses the default fallback when none is supplied', () => {
    expect(getErrorMessage({})).toBe('Request failed')
  })
})
