import { WebContentsView, type WebContents } from 'electron'
import { desktopRendererHtmlPath } from '../desktop-bundle-paths'
import { mainDocumentTrust } from './document'

// Await the file-origin BroadcastChannel without polling or copying draft contents into a server origin.
async function relayChanges(host: WebContents, owner: WebContents): Promise<void> {
  while (!host.isDestroyed() && !owner.isDestroyed()) {
    const keys: string[] = await host.executeJavaScript('window.nextDraftChanges()')
    if (
      !owner.isDestroyed() &&
      !host.isDestroyed() &&
      mainDocumentTrust(owner.id, owner.getURL())
    ) {
      owner.send('app:customFrontendDraftsChanged', keys)
    }
  }
}

// A server origin cannot open the desktop's file-origin IndexedDB. Keep it in a bundled page without a preload.
export function installDraftHost(owner: WebContents): void {
  let view: WebContentsView | undefined
  let ready: Promise<void> | undefined
  const close = (): void => {
    view?.webContents.close()
    view = undefined
    ready = undefined
  }
  owner.once('destroyed', close)
  owner.on('did-navigate', (_event, url) => {
    if (!/^https?:/.test(url)) {
      close()
    }
  })
  owner.ipc.handle('app:customFrontendDrafts', async (event, request: unknown) => {
    const frame = event.senderFrame
    if (
      !frame ||
      frame !== owner.mainFrame ||
      !/^https?:/.test(frame.url) ||
      !mainDocumentTrust(owner.id, frame.url) ||
      typeof request !== 'string'
    ) {
      throw new Error('Untrusted draft request')
    }
    if (!view || view.webContents.isDestroyed()) {
      view = new WebContentsView({ webPreferences: { sandbox: true } })
      const host = view.webContents
      host.setWindowOpenHandler(() => ({ action: 'deny' }))
      host.on('will-navigate', (event) => event.preventDefault())
      ready = host.loadFile(desktopRendererHtmlPath('custom-frontend-drafts.html'))
      void ready
        .then(() => relayChanges(host, owner))
        .catch(() => {
          if (!host.isDestroyed()) {
            host.close()
          }
        })
    }
    const host = view.webContents
    await ready
    if (frame !== owner.mainFrame || host.isDestroyed()) {
      throw new Error('Frontend changed during draft request')
    }
    return host.executeJavaScript(`window.handleDraftRequest(${JSON.stringify(request)})`)
  })
}
