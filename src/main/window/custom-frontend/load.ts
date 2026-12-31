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
import { mainWindow } from '../app-window-registry'
import { prepare, remember, type Trial, type Version } from './versions'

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

const running = new WeakMap<BrowserWindow, Version>()
const watches = new WeakMap<BrowserWindow, () => void>()
const attempts = new WeakMap<BrowserWindow, symbol>()

// Electron also requests recovery after a renderer death. Both callers must await one navigation.
const restoring = new WeakMap<BrowserWindow, Promise<void>>()
function normal(window: BrowserWindow, explain: boolean): Promise<void> {
  const pending = restoring.get(window)
  if (pending) {
    return pending
  }
  const promise = restoreNormal(window, explain).finally(() => restoring.delete(window))
  restoring.set(window, promise)
  return promise
}
async function restoreNormal(window: BrowserWindow, explain: boolean): Promise<void> {
  if (window.isDestroyed()) {
    return
  }
  await navigate(window, null)
  if (explain && !window.isDestroyed() && !isCustomFrontend(window)) {
    await window.webContents
      .executeJavaScriptInIsolatedWorld(1001, [
        {
          code: `(() => {
      const line = document.createElement('div')
      line.setAttribute('role', 'status')
      line.textContent = 'Custom interface unavailable. Doom restored the built-in interface.'
      line.style.cssText = 'position:fixed;z-index:2147483647;bottom:36px;left:50%;transform:translateX(-50%);background:var(--popover);color:var(--popover-foreground);border:1px solid var(--border);padding:8px 12px;border-radius:8px;pointer-events:none'
      document.body.append(line)
      setTimeout(() => line.remove(), 7000)
    })()`
        }
      ])
      .catch(() => {})
  }
}

// Only a healthy, cleanly closed window arms the next launch. A dead process leaves its fallback.
async function supervise(window: BrowserWindow, trial: Trial, attempt: symbol): Promise<void> {
  const contents = window.webContents
  const { version, frontend, fallback } = trial
  await remember(fallback)
  if (window.isDestroyed() || attempts.get(window) !== attempt) {
    return
  }
  const complete = Promise.withResolvers<void>()
  let timer: ReturnType<typeof setTimeout>
  let pulse: ReturnType<typeof setTimeout>
  let stopped = false
  let healthy = false
  let lastResponse = 0
  let generation = 0
  const cancel = (): void => {
    stopped = true
    clearTimeout(timer)
    clearTimeout(pulse)
    running.delete(window)
    watches.delete(window)
    contents.off('render-process-gone', gone)
    window.off('closed', closed)
    app.off('will-quit', closed)
  }
  const closed = (): void => {
    cancel()
    if (healthy && version.id && Date.now() - lastResponse < 2600) {
      const save = remember({
        current: version,
        previous: fallback.current,
        rejected: trial.rejected
      }).catch(() => console.warn('[frontend] Could not save a healthy interface'))
      const drain = (event: Event): void => {
        if (!event.defaultPrevented) {
          event.preventDefault()
          void save.then(() => app.quit())
        }
      }
      app.once('will-quit', drain)
      void save.then(() => app.off('will-quit', drain))
    }
    complete.resolve()
  }
  const recover = (stuck: boolean): void => {
    if (stopped) {
      return
    }
    cancel()
    if (window.isDestroyed()) {
      complete.resolve()
      return
    }
    const restore = (): void => {
      setImmediate(() => {
        void normal(window, true).then(complete.resolve, complete.reject)
      })
    }
    if (stuck && !contents.isCrashed()) {
      contents.once('render-process-gone', restore)
      contents.forcefullyCrashRenderer()
    } else {
      restore()
    }
  }
  const gone = (): void => recover(false)
  // After sleep or a blocked main loop, give a new request a full chance to return.
  const confirm = (): void => {
    if (stopped) {
      return
    }
    clearTimeout(pulse)
    if (contents.isDevToolsOpened()) {
      timer = setTimeout(confirm, 1500)
      return
    }
    timer = setTimeout(() => recover(true), 1400)
    probe()
  }
  function probe(): void {
    if (stopped) {
      return
    }
    const request = ++generation
    void contents
      .executeJavaScriptInIsolatedWorld(1001, [
        {
          code: `
      document.readyState === 'complete' && !!document.body &&
      (!!document.body.innerText.trim() || !!document.querySelector('canvas,svg,img,video,input')) &&
      !document.querySelector('vite-error-overlay, nextjs-portal [data-nextjs-dialog]')
    `
        }
      ])
      .then(
        (ready) => {
          if (stopped || request !== generation) {
            return
          }
          if (ready) {
            lastResponse = Date.now()
            running.set(window, version)
            if (!healthy) {
              healthy = true
              complete.resolve()
            }
            clearTimeout(timer)
            timer = setTimeout(confirm, 1600)
          }
          pulse = setTimeout(probe, ready ? 900 : 200)
        },
        () => {
          if (!stopped && request === generation) {
            pulse = setTimeout(probe, 250)
          }
        }
      )
  }
  watches.set(window, () => {
    cancel()
    complete.resolve()
  })
  window.once('closed', closed)
  app.once('will-quit', closed)
  contents.prependOnceListener('render-process-gone', gone)
  timer = setTimeout(confirm, 2400)
  void navigate(window, frontend).then(probe, () => recover(false))
  return complete.promise
}

export async function loadFrontend(window: BrowserWindow, choice?: Frontend | null): Promise<void> {
  const startup = !active.has(window) && window === mainWindow()
  const attempt = Symbol()
  attempts.set(window, attempt)
  if (choice === null || (!choice && !startup)) {
    watches.get(window)?.()
    return normal(window, false)
  }
  try {
    const trial = await prepare(choice, running.get(window))
    if (window.isDestroyed() || attempts.get(window) !== attempt) {
      return
    }
    if (!trial) {
      return await normal(window, false)
    }
    watches.get(window)?.()
    await supervise(window, trial, attempt)
  } catch (error) {
    if (window.isDestroyed() || attempts.get(window) !== attempt) {
      return
    }
    console.warn('[frontend] Could not activate custom interface', error)
    await forgetFrontend(window)
    await normal(window, true)
  }
}

export async function forgetFrontend(window: BrowserWindow): Promise<void> {
  watches.get(window)?.()
  try {
    await remember({})
  } catch (error) {
    console.warn('[frontend] Could not save Restore', error)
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
        contents.once('render-process-gone', () => {
          setImmediate(() => {
            void normal(window, false).catch(console.warn)
          })
        })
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
