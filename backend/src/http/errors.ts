// Every answer the browser sees is plain: a short message, the request's ID, and
// sometimes a reason the page switches on (S17, S19). Details stay in the log.
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly reason?: string,
  ) {
    super(message)
    this.name = 'HttpError'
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
