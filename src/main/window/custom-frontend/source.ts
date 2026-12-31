// Adapted from T3 Code's DesktopCustomFrontend (MIT, see docs/readme/custom-frontends.md).
import { app, net } from 'electron'
import { readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'

export type Frontend = { source: string; url: string }

function preferencePath(): string {
  return join(app.getPath('userData'), 'custom-frontend.json')
}

export async function resolveFrontend(input: string): Promise<Frontend> {
  if (isAbsolute(input)) {
    const source = await realpath(input)
    const index = join(source, 'index.html')
    if ((await realpath(index)) !== index || !(await stat(index)).isFile()) {
      throw new Error('Choose a build folder containing a regular index.html file.')
    }
    return { source, url: pathToFileURL(index).href }
  }

  const url = URL.parse(input)
  if (
    !url ||
    !['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.href !== `${url.origin}/`
  ) {
    throw new Error('Copy the root URL of a local dev server, such as http://localhost:5173.')
  }
  return { source: url.href, url: url.href }
}

export async function checkFrontend(frontend: Frontend): Promise<void> {
  if (isAbsolute(frontend.source)) {
    const current = await resolveFrontend(frontend.source)
    if (current.source !== frontend.source) {
      throw new Error('The selected build folder has moved.')
    }
    return
  }
  const response = await net.fetch(frontend.url, {
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
    bypassCustomProtocolHandlers: true,
    signal: AbortSignal.timeout(3000)
  })
  void response.body?.cancel().catch(() => {})
  if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html')) {
    throw new Error('The dev server must return an HTML page at its root URL.')
  }
}

export async function savedFrontend(): Promise<Frontend | null> {
  try {
    const source: unknown = JSON.parse(await readFile(preferencePath(), 'utf8'))
    if (typeof source !== 'string') {
      return null
    }
    const frontend = await resolveFrontend(source)
    if (source !== frontend.source) {
      return null
    }
    await checkFrontend(frontend)
    return frontend
  } catch {
    return null
  }
}

export async function saveFrontend(frontend: Frontend | null): Promise<void> {
  return frontend
    ? writeFile(preferencePath(), JSON.stringify(frontend.source), { mode: 0o600 })
    : rm(preferencePath(), { force: true })
}
