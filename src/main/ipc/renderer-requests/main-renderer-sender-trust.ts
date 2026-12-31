import { app, type WebContents } from 'electron'
import { hasFullTrustWindow, windowOfSender } from '../../window/app-window-registry'
import { mainDocumentTrust } from '../../window/custom-frontend/document'

export type FullTrustRendererSender = Pick<WebContents, 'id' | 'isDestroyed' | 'getType' | 'getURL'>

/** True for a renderer of any registered full-trust app window (main, workspace, project, tab). */
export function isFullTrustRendererSender(sender: FullTrustRendererSender): boolean {
  if (sender.isDestroyed() || sender.getType() !== 'window') {
    return false
  }
  const entry = windowOfSender(sender)
  if (entry) {
    return entry.trust === 'full' && mainDocumentTrust(sender.id, sender.getURL()) !== false
  }
  if (hasFullTrustWindow()) {
    return false
  }

  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  if (!rendererUrl || (process.type === 'browser' && app.isPackaged)) {
    // Packaged builds trust only registered full windows, never arbitrary file:// documents.
    return false
  }
  try {
    return new URL(sender.getURL()).origin === new URL(rendererUrl).origin
  } catch {
    return false
  }
}
