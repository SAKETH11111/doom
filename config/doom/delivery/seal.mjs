// The signing key stays on the Studio. Sign exactly the archive that passed the desktop gate.
import { createHash, createPublicKey, sign } from 'node:crypto'
import { createReadStream, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [folder, keyPath] = process.argv.slice(2)
const key = readFileSync(keyPath)
const publicKey = readFileSync(new URL('./studio.pub', import.meta.url), 'utf8').trim()
if (createPublicKey(key).export({ format: 'jwk' }).x !== publicKey) {
  throw new Error('The signing key does not belong to this release channel')
}
const file = join(folder, 'Doom.zip')
const hash = createHash('sha256')
for await (const bytes of createReadStream(file)) {
  hash.update(bytes)
}
const { commit, sequence } = JSON.parse(readFileSync(join(folder, 'build.json'), 'utf8'))
const payload = Buffer.from(
  JSON.stringify({
    channel: 'doom-mac-arm64-v1',
    commit,
    sequence,
    bytes: statSync(file).size,
    sha256: hash.digest('hex')
  })
)
writeFileSync(
  join(folder, 'channel.json'),
  JSON.stringify({
    payload: payload.toString('base64'),
    signature: sign(null, payload, key).toString('base64')
  })
)
