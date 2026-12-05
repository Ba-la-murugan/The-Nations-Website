import { expect, test } from 'vitest'
import { pushEndpointAllowed } from '../src/http/routes-me.ts'

test('only the real push services pass the allowlist', () => {
  expect(pushEndpointAllowed('https://fcm.googleapis.com/fcm/send/abc')).toBe(true)
  expect(pushEndpointAllowed('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true)
  expect(pushEndpointAllowed('https://wns2-abc.notify.windows.com/w/?token=abc')).toBe(true)
  expect(pushEndpointAllowed('https://web.push.apple.com/QG.abc')).toBe(true)

  expect(pushEndpointAllowed('https://evil.test/push')).toBe(false)
  expect(pushEndpointAllowed('http://fcm.googleapis.com/fcm/send/abc')).toBe(false)
  expect(pushEndpointAllowed('javascript:alert(1)')).toBe(false)
  expect(pushEndpointAllowed('not a url')).toBe(false)
})
