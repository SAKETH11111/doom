// Local build only. Never run the release hooks or the global orca-dev installer.
import '../scripts/test-runtime/environment/remove-live-orca-env.mjs'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'

if (process.platform !== 'darwin') {
  throw new Error('Build Doom on macOS')
}
const root = process.env.DOOM_BUILD_DIR ?? join(homedir(), '.cache', 'doom-build')
mkdirSync(root, { recursive: true })
const stage = mkdtempSync(join(root, 'local-'))
const output = join(stage, 'dist')
Object.assign(process.env, {
  DOOM_OUTPUT: output,
  ORCA_BACKGROUND_LAUNCH: '1',
  ORCA_BUILD_OUTPUT_CACHE: '0',
  CSC_IDENTITY_AUTO_DISCOVERY: 'false',
  RAYON_NUM_THREADS: '2',
  ROLLDOWN_WORKER_THREADS: '2',
  GOMAXPROCS: '2',
  MAKEFLAGS: '-j2',
  npm_config_jobs: '2',
  TMPDIR: stage
})
for (const key of [
  'ORCA_BUILD_IDENTITY',
  'ORCA_POSTHOG_WRITE_KEY',
  'ORCA_DIAGNOSTICS_TOKEN_URL',
  'ORCA_MAC_RELEASE'
]) {
  delete process.env[key]
}
const run = (program, ...args) => execFileSync(program, args, { stdio: 'inherit' })
const require = createRequire(import.meta.url)
const { version } = require('electron/package.json')
const { downloadArtifact } = require('@electron/get')
const { createCanvas, loadImage } = require('@napi-rs/canvas')

// Standard macOS Electron tries to sandbox its helpers a second time and crashes under Seatbelt.
const archive = await downloadArtifact({
  artifactName: 'electron',
  platform: 'mas',
  arch: process.arch,
  version,
  checksums: require('electron/checksums.json')
})
run('ditto', '-x', '-k', archive, join(stage, 'mas'))
if (process.argv.includes('--package-only')) {
  const { ensureUnpackagedProviderExec } =
    await import('../scripts/native-build/posix/unpackaged-provider-exec.mjs')
  const { buildHostProcessQueryMacos } =
    await import('../scripts/native-build/macos/build-process-query-macos.mjs')
  ensureUnpackagedProviderExec()
  buildHostProcessQueryMacos()
} else {
  run(process.execPath, 'config/doom/assets.mjs')
}
copyFileSync('config/doom/start.cjs', 'out/start.cjs')
const icon = createCanvas(1024, 1024)
icon.getContext('2d').drawImage(await loadImage('config/doom/icon.svg'), 0, 0)
writeFileSync('out/doom.png', icon.toBuffer('image/png'))
run(
  'pnpm',
  'exec',
  'electron-builder',
  '--config',
  'config/doom/builder.cjs',
  '--mac',
  'dir',
  '--publish',
  'never'
)
const bundle = join(output, process.arch === 'arm64' ? 'mac-arm64' : 'mac', 'Doom.app')
run('codesign', '--force', '--deep', '--sign', '-', bundle)
run('codesign', '--verify', '--deep', '--strict', bundle)
console.log(bundle)
