import { app, type BrowserWindow, type Event } from 'electron'
import { pathToFileURL } from 'node:url'
import { installRendererHangStackPolicy } from '../../hang-watchdog/renderer-hang-stack-policy'
import { desktopRendererHtmlPath } from '../desktop-bundle-paths'
import { markRecoveryReloadInFlight } from '../../startup/main-window/main-window-lifecycle-flags'
import { mainWindowLoadErrorCode } from '../renderer-recovery/main-window-load-error-code'
import { isRendererDocumentNavigation } from '../security/renderer-document-navigation'
import { beginFrontendNavigation } from './navigation'
import { installFrontendRecoveryMenu } from './recovery-menu'
import { installDraftHost } from './draft-host'
import { setMainDocument } from './document'
import type { Frontend } from './source'

const active = new WeakMap<BrowserWindow, Frontend | null>()

export function isCustomFrontend(window: BrowserWindow): boolean {
  return !!active.get(window)
}

async function navigate(window: BrowserWindow, frontend: Frontend | null): Promise<void> {
  const contents = window.webContents
  const dev = !app.isPackaged && process.env.ELECTRON_RENDERER_URL
  const url = frontend?.url ?? (dev || pathToFileURL(desktopRendererHtmlPath('index.html')).href)
  const restoring = !frontend && active.get(window)
  const allowRestore = (event: Event): void => event.preventDefault()
  if (restoring) {
    contents.on('will-prevent-unload', allowRestore)
  }
  if (!active.has(window)) {
    installFrontendRecoveryMenu(window, () => isCustomFrontend(window))
    if (app.isPackaged) {
      installDraftHost(contents)
    }
    // A dev reload or redirect may also leave the old document's in-process terminals unattached.
    contents.prependListener('did-finish-load', () => {
      if (active.get(window)) {
        markRecoveryReloadInFlight(contents.id)
      }
    })
  }
  const end = frontend || restoring ? beginFrontendNavigation(contents, url) : undefined
  const protectRestoredPtys = (): void => markRecoveryReloadInFlight(contents.id)
  if (restoring) {
    contents.prependOnceListener('did-finish-load', protectRestoredPtys)
  }
  setMainDocument(contents, url)
  installRendererHangStackPolicy(contents, url)
  active.set(window, frontend)
  let approvedLoads = 0
  const onStart = (
    event: Electron.Event<Electron.WebContentsDidStartNavigationEventParams>
  ): void => {
    if (
      event.isMainFrame &&
      !event.isSameDocument &&
      isRendererDocumentNavigation(url, event.url)
    ) {
      approvedLoads++
    }
  }
  contents.on('did-start-navigation', onStart)
  try {
    await window.loadURL(url)
    contents.navigationHistory.clear()
  } catch (error) {
    // A page may replace itself before loadURL resolves. Never replace its approved successor.
    if (!frontend || approvedLoads < 2 || mainWindowLoadErrorCode(error) !== 'ERR_ABORTED') {
      throw error
    }
  } finally {
    end?.()
    contents.off('did-start-navigation', onStart)
    contents.off('did-finish-load', protectRestoredPtys)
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
