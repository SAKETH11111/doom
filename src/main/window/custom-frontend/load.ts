import { app, type BrowserWindow, type Event } from 'electron'
import { pathToFileURL } from 'node:url'
import { installRendererHangStackPolicy } from '../../hang-watchdog/renderer-hang-stack-policy'
import { desktopRendererHtmlPath } from '../desktop-bundle-paths'
import { installDraftHost } from './draft-host'
import { setMainDocument } from './document'
import type { Frontend } from './source'

const active = new WeakMap<BrowserWindow, Frontend | null>()

async function navigate(window: BrowserWindow, frontend: Frontend | null): Promise<void> {
  const contents = window.webContents
  const dev = !app.isPackaged && process.env.ELECTRON_RENDERER_URL
  const url = frontend?.url ?? (dev || pathToFileURL(desktopRendererHtmlPath('index.html')).href)
  const restoring = !frontend && active.get(window)
  const allowRestore = (event: Event): void => event.preventDefault()
  if (restoring) {
    contents.on('will-prevent-unload', allowRestore)
  }
  if (app.isPackaged && !active.has(window)) {
    installDraftHost(contents)
  }
  setMainDocument(contents, url)
  installRendererHangStackPolicy(contents, url)
  active.set(window, frontend)
  try {
    await window.loadURL(url)
    contents.navigationHistory.clear()
  } finally {
    contents.off('will-prevent-unload', allowRestore)
  }
}

// Startup and crash recovery always land on the built-in page. A stored address is not authority.
export async function loadFrontend(
  window: BrowserWindow,
  choice: Frontend | null = null
): Promise<void> {
  try {
    await navigate(window, choice)
  } catch (error) {
    if (choice && !window.isDestroyed() && active.get(window) === choice) {
      await navigate(window, null)
    }
    throw error
  }
}

// Same-process file navigation cannot commit while the old renderer is stuck in script.
export function guardFrontendRestore(window: BrowserWindow, onForced: () => void): () => void {
  const contents = window.webContents
  if (!active.get(window)) {
    return () => {}
  }
  let timer: ReturnType<typeof setTimeout>
  const probe = (budget: number): void => {
    let responsive = false
    void contents.mainFrame.executeJavaScript('1').then(
      () => {
        responsive = true
      },
      () => {}
    )
    timer = setTimeout(() => {
      if (responsive) {
        // A slow checkpoint can still be writing drafts. Give it longer while script responds.
        probe(Math.min(budget * 2, 6000))
        return
      }
      cancel()
      if (!contents.isDestroyed() && !contents.isCrashed()) {
        active.set(window, null)
        onForced()
        // Orca's normal renderer recovery reloads the bundled page and preserves the agent hosts.
        contents.forcefullyCrashRenderer()
      }
    }, budget)
  }
  const cancel = (): void => {
    clearTimeout(timer)
    contents.off('did-navigate', cancel)
    contents.off('render-process-gone', cancel)
    contents.off('destroyed', cancel)
  }
  contents.once('did-navigate', cancel)
  contents.once('render-process-gone', cancel)
  contents.once('destroyed', cancel)
  probe(1500)
  return cancel
}
