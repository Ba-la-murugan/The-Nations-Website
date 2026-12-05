// Every answer the browser sees is plain: a short message, the request's ID, and
// sometimes a reason the page switches on (S17, S19). Details stay in the log.
// No TypeScript parameter properties: Node runs this file with type stripping
// in development, and strip-only mode does not support them.
export class HttpError extends Error {
  readonly status: number
  readonly reason?: string

  constructor(status: number, message: string, reason?: string) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.reason = reason
  }
}

export class InputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InputError'
  }
}

export function errorBody(message: string, requestId: string, reason?: string) {
  return reason ? { error: message, requestId, reason } : { error: message, requestId }
}
