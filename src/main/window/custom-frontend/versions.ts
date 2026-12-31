import { app } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import {
  copyFile,
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile
} from 'node:fs/promises'
import { isAbsolute, join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runProcess } from '@orca/process-host'
import { resolveFrontend, type Frontend } from './source'

export type Version = { source: string; id: string }
type Selection = { current?: Version; previous?: Version; rejected?: string }
export type Trial = { frontend: Frontend; version: Version; fallback: Selection; rejected?: string }

const store = (): string => join(app.getPath('userData'), 'frontend-versions')
const preference = (): string => join(app.getPath('userData'), 'frontend-resume.json')
let pending: Promise<void> = Promise.resolve()
export function remember(selection: Selection): Promise<void> {
  const save = pending.then(async () => {
    const path = preference()
    const temp = `${path}.${randomUUID()}`
    try {
      await writeFile(temp, JSON.stringify(selection), { mode: 0o600, flag: 'wx', flush: true })
      await rename(temp, path)
    } finally {
      await rm(temp, { force: true }).catch(() => {})
    }
  })
  pending = save.catch(() => {})
  return save
}

async function saved(): Promise<Selection> {
  try {
    await pending
    return JSON.parse(await readFile(preference(), 'utf8'))
  } catch {
    return {}
  }
}

// Never give the desktop bridge to a replacement listener on a remembered development port.
async function listener(url: string): Promise<string> {
  if (process.platform !== 'darwin') {
    return ''
  }
  const parsed = new URL(url)
  const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80')
  const result = await runProcess({
    program: '/usr/sbin/lsof',
    args: ['-nP', '-a', `-iTCP:${port}`, '-sTCP:LISTEN', '-FpDf'],
    timeoutMs: 1500
  })
  const processIds = result.stdout.match(/^p\d+$/gm)
  if (result.code !== 0 || processIds?.length !== 1) {
    return ''
  }
  return createHash('sha256').update(result.stdout).digest('hex')
}

async function copyTree(source: string, target: string): Promise<string> {
  const digest = createHash('sha256')
  async function visit(relative: string): Promise<void> {
    await mkdir(join(target, relative), { mode: 0o700 })
    const entries = await readdir(join(source, relative), { withFileTypes: true })
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = join(relative, entry.name)
      if (entry.isDirectory()) {
        await visit(path)
      } else {
        if (!entry.isFile()) {
          throw new Error('Use a frontend build without links or special files.')
        }
        const file = join(target, path)
        await copyFile(join(source, path), file, constants.COPYFILE_FICLONE)
        const handle = await open(file, 'r')
        try {
          digest.update(JSON.stringify([path, (await handle.stat()).size]))
          for await (const chunk of handle.createReadStream({ autoClose: false })) {
            digest.update(chunk)
          }
        } finally {
          await handle.close()
        }
      }
    }
  }
  await visit('')
  return digest.digest('hex')
}

async function snapshot(source: string): Promise<string> {
  await mkdir(store(), { recursive: true, mode: 0o700 })
  if (
    (await realpath(store())).startsWith(source + sep) ||
    source.startsWith(store()) ||
    source === sep
  ) {
    throw new Error('Select a separate frontend build folder.')
  }
  const temp = join(store(), randomUUID())
  try {
    const id = await copyTree(source, temp)
    await rename(temp, join(store(), id)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOTEMPTY' && error.code !== 'EEXIST') {
        throw error
      }
    })
    return id
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

function local(version: Version): Frontend {
  if (!/^[a-f0-9]{64}$/.test(version.id)) {
    throw new Error('Invalid saved frontend version')
  }
  return {
    source: version.source,
    url: pathToFileURL(join(store(), version.id, 'index.html')).href
  }
}

export async function prepare(frontend?: Frontend, running?: Version): Promise<Trial | undefined> {
  const selection = await saved()
  const { previous, rejected } = selection
  const current = running ?? selection.current
  if (!frontend && !current) {
    return
  }
  const source = frontend?.source ?? current?.source
  if (!source) {
    return
  }
  if (!isAbsolute(source)) {
    const resolved = await resolveFrontend(source)
    const id = await listener(resolved.url).catch(() => '')
    if (!frontend && (!id || current?.id !== id)) {
      throw new Error('The frontend server changed')
    }
    return { frontend: resolved, version: { source, id }, fallback: {} }
  }
  let id: string
  try {
    if ((await resolveFrontend(source)).source !== source) {
      throw new Error('Frontend moved')
    }
    id = await snapshot(source)
  } catch (error) {
    if (frontend || !current) {
      throw error
    }
    id = current.id
  }
  const skip = !frontend && rejected === id && current
  if (skip) {
    id = skip.id
  }
  const version = { source, id }
  const backup = current?.source === source ? (current.id !== id ? current : previous) : undefined
  await prune({ current: version, previous: backup })
  return {
    frontend: local(version),
    version,
    fallback: { current: backup, rejected: id },
    rejected: skip ? rejected : undefined
  }
}

async function prune(keep: Selection): Promise<void> {
  for (const name of await readdir(store()).catch(() => [])) {
    if (/^[a-f0-9]{64}$/.test(name) && name !== keep.current?.id && name !== keep.previous?.id) {
      await rm(join(store(), name), { recursive: true, force: true })
    }
  }
}
