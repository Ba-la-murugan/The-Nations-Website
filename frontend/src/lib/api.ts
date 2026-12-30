// The browser's only door to the server (S19). Every answer is JSON; a failed
// one carries a plain message and the request's ID, which the page shows (S17).
export type ApiError = {
  error: string
  requestId?: string
  reason?: string
  status: number
}

export class ApiFailure extends Error implements ApiError {
  readonly error: string
  readonly requestId?: string
  readonly reason?: string
  readonly status: number

  constructor(error: string, status: number, requestId?: string, reason?: string) {
    super(error)
    this.name = 'ApiFailure'
    this.error = error
    this.status = status
    this.requestId = requestId
    this.reason = reason
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
}

export function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true
  return error instanceof Error && error.name === 'AbortError'
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }

  if (options.body !== undefined) headers['Content-Type'] = 'application/json'

  let response: Response

  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'same-origin',
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (error) {
    if (isAbortError(error, options.signal)) throw error
    throw new ApiFailure('The server could not be reached. Check your connection.', 0)
  }

  if (response.status === 204) return undefined as T

  let payload: unknown = null
  let jsonOk = false

  try {
    payload = await response.json()
    jsonOk = true
  } catch (error) {
    if (isAbortError(error, options.signal)) throw error
    // A non-JSON answer is a broken server, not a reason to leak detail.
  }

  if (!response.ok) {
    const body = (payload ?? {}) as Partial<ApiError>
    throw new ApiFailure(
      typeof body.error === 'string' ? body.error : 'Something went wrong.',
      response.status,
      typeof body.requestId === 'string' ? body.requestId : undefined,
      typeof body.reason === 'string' ? body.reason : undefined,
    )
  }

  if (!jsonOk) {
    throw new ApiFailure('The server sent an invalid answer.', response.status)
  }

  return payload as T
}
