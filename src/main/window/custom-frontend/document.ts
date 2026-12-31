import type { WebContents } from 'electron'
import { isRendererDocumentNavigation } from '../security/renderer-document-navigation'

// Authority belongs to one live main window, never to the default session or all localhost pages.
const documents = new Map<number, string>()

export function mainDocumentTrust(id: number, url: string): boolean | undefined {
  const root = documents.get(id)
  return root === undefined ? undefined : isRendererDocumentNavigation(root, url)
}

// Share the proxy guard because Electron allows only one onBeforeRequest listener per session.
export function allowMainDocumentRequest(
  details: Electron.OnBeforeRequestListenerDetails
): boolean {
  return (
    details.resourceType !== 'mainFrame' ||
    details.webContentsId === undefined ||
    mainDocumentTrust(details.webContentsId, details.url) !== false
  )
}

export function setMainDocument(contents: WebContents, url: string): void {
  const id = contents.id
  if (!documents.has(id)) {
    contents.once('destroyed', () => documents.delete(id))
    contents.on('will-redirect', (event) => {
      if (event.isMainFrame && !mainDocumentTrust(id, event.url)) {
        event.preventDefault()
      }
    })
  }
  documents.set(id, url)
}
