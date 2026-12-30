import { InputError } from './errors.ts'

// One small, strict shape checker (S17): unknown fields, wrong types and
// out-of-range values are refused instead of being quietly dropped or coerced.
// A missing library is deliberate - the frame needs no dependency for this.

export type Schema<T> = {
  parse(value: unknown, path?: string): T
}

function describe(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'a list'
  return typeof value
}

export function text(options: { min?: number; max?: number; trim?: boolean } = {}): Schema<string> {
  const { min = 0, max = 10_000, trim = true } = options

  return {
    parse(value, path = 'value') {
      if (typeof value !== 'string') {
        throw new InputError(`${path} must be text, not ${describe(value)}.`)
      }
      if (value.includes('\u0000')) {
        throw new InputError(`${path} cannot contain NUL bytes.`)
      }

      const result = trim ? value.trim() : value

      if (result.length < min) throw new InputError(`${path} is too short.`)
      if (result.length > max) throw new InputError(`${path} is too long.`)

      return result
    },
  }
}

export function integer(options: { min?: number; max?: number } = {}): Schema<number> {
  const { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = options

  return {
    parse(value, path = 'value') {
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw new InputError(`${path} must be a whole number.`)
      }
      if (value < min || value > max) throw new InputError(`${path} is out of range.`)

      return value
    },
  }
}

export function choose<const T extends readonly string[]>(values: T): Schema<T[number]> {
  return {
    parse(value, path = 'value') {
      if (typeof value !== 'string' || !values.includes(value)) {
        throw new InputError(`${path} must be one of ${values.join(', ')}.`)
      }

      return value as T[number]
    },
  }
}

export function yesOrNo(): Schema<boolean> {
  return {
    parse(value, path = 'value') {
      if (typeof value !== 'boolean') throw new InputError(`${path} must be yes or no.`)

      return value
    },
  }
}

export function list<T>(item: Schema<T>, options: { min?: number; max?: number } = {}): Schema<T[]> {
  const { min = 0, max = 500 } = options

  return {
    parse(value, path = 'value') {
      if (!Array.isArray(value)) throw new InputError(`${path} must be a list.`)
      if (value.length < min) throw new InputError(`${path} is too short.`)
      if (value.length > max) throw new InputError(`${path} is too long.`)

      return value.map((entry, index) => item.parse(entry, `${path}[${index}]`))
    },
  }
}

type Shape = Record<string, Schema<unknown>>

type Parsed<S extends Shape> = {
  [K in keyof S]: S[K] extends Schema<infer T> ? T : never
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const MAX_UNKNOWN_DEPTH = 10

function checkUnknownValue(value: unknown, path: string, depth: number, maxDepth: number): void {
  if (depth > maxDepth) {
    throw new InputError(`${path} is nested too deeply.`)
  }
  if (typeof value === 'string') {
    if (value.includes('\u0000')) {
      throw new InputError(`${path} cannot contain NUL bytes.`)
    }
    return
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      checkUnknownValue(value[i], `${path}[${i}]`, depth + 1, maxDepth)
    }
    return
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>
    for (const key of Object.keys(record)) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new InputError(`${path} has a forbidden field: ${key}.`)
      }
      checkUnknownValue(record[key], `${path}.${key}`, depth + 1, maxDepth)
    }
  }
}

export function unknownObject(options: { maxDepth?: number } = {}): Schema<Record<string, unknown>> {
  const { maxDepth = MAX_UNKNOWN_DEPTH } = options

  return {
    parse(value, path = 'value') {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new InputError(`${path} must be an object.`)
      }

      checkUnknownValue(value, path, 0, maxDepth)
      return value as Record<string, unknown>
    },
  }
}

export function object<S extends Shape>(
  shape: S,
  options: { optional?: readonly (keyof S)[] } = {},
): Schema<Parsed<S>> {
  const optional = new Set<keyof S>(options.optional ?? [])

  return {
    parse(value, path = 'body') {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new InputError(`${path} must be an object.`)
      }

      const input = value as Record<string, unknown>

      for (const key of Object.keys(input)) {
        if (FORBIDDEN_KEYS.has(key) || !Object.hasOwn(shape, key)) {
          throw new InputError(`${path} has an unknown field: ${key}.`)
        }
      }

      const result: Record<string, unknown> = {}

      for (const key of Object.keys(shape) as (keyof S)[]) {
        const field = String(key)

        if (!Object.hasOwn(input, field) || input[field] === undefined) {
          if (optional.has(key)) continue
          throw new InputError(`${path}.${field} is required.`)
        }

        result[field] = shape[key].parse(input[field], `${path}.${field}`)
      }

      return result as Parsed<S>
    },
  }
}
