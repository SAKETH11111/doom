import { readFileSync } from 'node:fs'
import { defineConfig } from 'electron-vite'
import { electronViteConfig } from '../../electron.vite.config'

// Keep upstream and Doom builds independent. Stop packaging if upstream moves an identity seam.
const edits = new Map([
  [
    'startup/profile-startup/dev-instance-identity.ts',
    ["BASE_APP_NAME = 'Orca'", "BASE_APP_NAME = 'Doom'"]
  ],
  [
    'runtime/rpc/server/runtime-rpc-pairing-types.ts',
    ['DEFAULT_WS_PORT = 6768', 'DEFAULT_WS_PORT = 17668']
  ],
  ['cli/packaged-assets/bundled-cli-launcher-path.ts', ["'bin', 'orca'", "'bin', 'doom'"]],
  ['cli/installation/cli-install-constants.ts', ['/usr/local/bin/orca', '/usr/local/bin/doom']],
  ['cli/installation/cli-install-environment.ts', ["'orca'", "'doom'"]],
  ['skills/sharing/skill-share-link.ts', ['orca:', 'doom:']],
  ['plugins/catalog/plugin-install-link.ts', ['orca:', 'doom:']],
  [
    'menu/register-app-menu.ts',
    ['id: CHECK_FOR_UPDATES_ID,', 'id: CHECK_FOR_UPDATES_ID, visible: false,']
  ]
])
const updater = 'main/updater/updater-service.ts'
const required = new Set([...edits.keys(), updater])
const { main, preload, renderer } = electronViteConfig

const desktop = {
  name: 'doom-desktop',
  enforce: 'pre' as const,
  load(id: string) {
    if (!id.endsWith(`/${updater}`)) {
      return null
    }
    required.delete(updater)
    return readFileSync('config/doom/local-updates.ts', 'utf8')
  },
  transform(code: string, id: string) {
    if (!id.includes('/src/') || !id.endsWith('.ts')) {
      return null
    }
    let source = code.replaceAll('com.stablyai.orca', 'com.intent.doom')
    for (const [file, [from, to]] of edits) {
      if (!id.endsWith(`/${file}`)) {
        continue
      }
      if (!source.includes(from)) {
        throw new Error(`Review Doom identity in ${file}`)
      }
      source = source.replaceAll(from, to)
      required.delete(file)
    }
    return source === code ? null : source
  },
  buildEnd(error?: Error) {
    if (!error && required.size) {
      throw new Error(`Missing Doom overrides: ${[...required].join(', ')}`)
    }
  }
}

const interfaceBrand = {
  name: 'doom-interface',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (id.endsWith('/plugin-install-link.ts') || id.endsWith('/skill-share-link.ts')) {
      return code.replaceAll('orca:', 'doom:')
    }
    if (/\/(TitlebarLeftControls|OnboardingFlow|landing-layout)\.tsx$/.test(id)) {
      return code
        .replace(/\bOrca\b/g, 'Doom')
        .replaceAll("'ORCA'", "'DOOM'")
        .replaceAll('resources/logo.svg', 'config/doom/icon.svg')
    }
    return null
  }
}
export default defineConfig({
  main: { ...main, plugins: [desktop, main?.plugins] },
  preload,
  renderer: { ...renderer, plugins: [interfaceBrand, renderer?.plugins] }
})
