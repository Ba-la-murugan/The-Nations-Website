// Structured single-line JSON logging (DEC-17, SECURITY Logging, SEC-K).
// Strips control characters so log lines cannot be forged, and scrubs database
// URLs, bearer tokens, and capability URLs so secrets never reach stderr/stdout.

// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f]+/g
const REDACT_PATTERNS: Array<[RegExp, string]> = [
  [/\bpostgres(?:ql)?:\/\/\S+/gi, 'postgres://[REDACTED]'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]'],
  [/\bBasic\s+[A-Za-z0-9+/=]+/gi, 'Basic [REDACTED]'],
  [
    /\b(https?:\/\/)(?:[^\s/"'<>]*@)?([A-Za-z0-9.-]+(?::\d+)?|\[[0-9a-fA-F:]+\](?::\d+)?)(?:[/?#][^\s"'<>]*)?/gi,
    '$1$2/[REDACTED]',
  ],
  [
    /\b((?:__Host-)?tn_(?:session|oauth|passkey)|client_secret|access_token|refresh_token|id_token|session_token|api_key|private_key|password|secret|token)\s*=\s*([^\s&;,"'<>]+)/gi,
    '$1=[REDACTED]',
  ],
  [
    /("(?:client_secret|access_token|refresh_token|id_token|session_token|api_key|private_key|password|secret|token)"\s*:\s*")[^"]*(")/gi,
    '$1[REDACTED]$2',
  ],
]

export function sanitizeLogText(raw: string, max = 300): string {
  let cleaned = raw.replace(CONTROL_RE, ' ')
  for (const [pattern, replacement] of REDACT_PATTERNS) {
    cleaned = cleaned.replace(pattern, replacement)
  }
  return cleaned.trim().slice(0, max)
}

export function safeErrorInfo(error: unknown): {
  errorName: string
  errorCode?: string
  message: string
} {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code
    return {
      errorName: sanitizeLogText(error.name || 'Error', 60),
      ...(typeof code === 'string' && code.length > 0
        ? { errorCode: sanitizeLogText(code, 32) }
        : {}),
      message: sanitizeLogText(error.message || 'error', 300),
    }
  }

  return {
    errorName: 'UnknownError',
    message: sanitizeLogText(String(error), 300),
  }
}

type LogFields = Record<string, string | number | boolean | null | undefined | Record<string, number>>

function emit(
  level: 'info' | 'warn' | 'error',
  component: string,
  fields: LogFields = {},
): void {
  const safeFields: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue
    safeFields[key] = typeof value === 'string' ? sanitizeLogText(value, 300) : value
  }

  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    component,
    ...safeFields,
  })

  if (level === 'error') {
    console.error(line)
  } else {
    console.log(line)
  }
}

export function logInfo(component: string, fields?: LogFields): void {
  emit('info', component, fields)
}

export function logWarn(component: string, fields?: LogFields): void {
  emit('warn', component, fields)
}

export function logError(component: string, error: unknown, fields: LogFields = {}): void {
  emit('error', component, {
    ...fields,
    ...safeErrorInfo(error),
  })
}
