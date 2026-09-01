import { Hono } from 'hono'
import { expect, test } from 'vitest'
import { handleError } from '../src/app.ts'
import { readJson, SMALL_BODY } from '../src/http/body.ts'
import { object, text } from '../src/http/validate.ts'

const body = object({ name: text({ max: 10 }) })

function build(maxBytes?: number) {
  const app = new Hono()

  app.onError(handleError)
  app.post('/thing', async (c) => c.json(await readJson(c, body, maxBytes)))

  return app
}

test('accepts a small JSON body', async () => {
  const response = await build().request('/thing', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Ada' }),
  })

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ name: 'Ada' })
})

test('refuses a body over the limit before reading it', async () => {
  const response = await build().request('/thing', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'x'.repeat(SMALL_BODY) }),
  })

  expect(response.status).toBe(413)
})

test('refuses a declared length over the limit', async () => {
  const response = await build(10).request('/thing', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': '11' },
    body: JSON.stringify({ name: 'Ada' }),
  })

  expect(response.status).toBe(413)
})

test('refuses a body that is not JSON', async () => {
  const response = await build().request('/thing', {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: 'name=Ada',
  })

  expect(response.status).toBe(415)
})

test('refuses broken JSON', async () => {
  const response = await build().request('/thing', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"name":',
  })

  expect(response.status).toBe(400)
})

test('refuses an unknown field with a plain message', async () => {
  const response = await build().request('/thing', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Ada', admin: true }),
  })

  const payload = (await response.json()) as { error: string }

  expect(response.status).toBe(400)
  expect(payload.error).toMatch(/unknown field: admin/)
})
