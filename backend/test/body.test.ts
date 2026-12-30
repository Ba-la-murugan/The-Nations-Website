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

test('aborts a streamed body without Content-Length as soon as it exceeds maxBytes', async () => {
  let chunksPulled = 0
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      chunksPulled += 1
      if (chunksPulled > 10) {
        controller.close()
        return
      }
      controller.enqueue(new TextEncoder().encode('x'.repeat(1024)))
    },
  })

  const response = await build(2048).request('/thing', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: stream,
    duplex: 'half',
  } as RequestInit)

  expect(response.status).toBe(413)
  expect(chunksPulled).toBeLessThanOrEqual(4)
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

test('refuses an unknown field and prototype keys with 400', async () => {
  const response = await build().request('/thing', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Ada', admin: true }),
  })

  const payload = (await response.json()) as { error: string }
  expect(response.status).toBe(400)
  expect(payload.error).toMatch(/unknown field: admin/)

  for (const raw of [
    '{"name":"Ada","__proto__":{"admin":true}}',
    '{"name":"Ada","constructor":{"prototype":{"admin":true}}}',
    '{"name":"Ada","toString":"x"}',
  ]) {
    const res = await build().request('/thing', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: raw,
    })
    expect(res.status).toBe(400)
  }
})
