import { app, type BrowserWindow, type Event } from 'electron'
import { pathToFileURL } from 'node:url'
import { installRendererHangStackPolicy } from '../../hang-watchdog/renderer-hang-stack-policy'
import { desktopRendererHtmlPath } from '../desktop-bundle-paths'
import { setMainDocument } from './document'
import { savedFrontend, type Frontend } from './source'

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

export async function loadFrontend(window: BrowserWindow, choice?: Frontend | null): Promise<void> {
  let frontend = choice
  if (frontend === undefined) {
    frontend = active.has(window) ? active.get(window) : await savedFrontend()
  }
  if (window.isDestroyed()) {
    return
  }
  if (!frontend) {
    return navigate(window, null)
  }

  // A dev server can accept the probe, then hang during the actual navigation.
  const timer = setTimeout(() => {
    if (!window.isDestroyed() && active.get(window) === frontend) {
      window.webContents.stop()
    }
  }, 15000)
  try {
    await navigate(window, frontend)
  } catch (error) {
    if (window.isDestroyed() || active.get(window) !== frontend) {
      return
    }
    await navigate(window, null)
    if (choice) {
      throw error
    }
  } finally {
    clearTimeout(timer)
  }
}
