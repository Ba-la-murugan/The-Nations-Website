// Prints one Web Push key pair in the format backend/src/push.ts expects:
// the public key as a 65-byte uncompressed P-256 point and the private key as
// the 32-byte scalar, both base64url. Paste the output into backend/.env and
// each setup's Dokploy environment, then clear it from your shell history if
// that history is saved. Never commit it.
import { generateKeyPairSync } from 'node:crypto'

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
const exportedPublic = publicKey.export({ format: 'jwk' })
const exportedPrivate = privateKey.export({ format: 'jwk' })

const point = Buffer.concat([
  Buffer.from([0x04]),
  Buffer.from(exportedPublic.x, 'base64url'),
  Buffer.from(exportedPublic.y, 'base64url'),
])

console.log(`PUSH_PUBLIC_KEY=${point.toString('base64url')}`)
console.log(`PUSH_PRIVATE_KEY=${exportedPrivate.d}`)
console.log('PUSH_SUBJECT=mailto:leaders@thenations.gg')
