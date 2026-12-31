import { Menu, type BrowserWindow } from 'electron'
import { getWindowCloseInFlight } from '../renderer-relays/native-unload-coordinator'

// Frameless Windows/Linux windows normally open the menu through a renderer button.
export function installFrontendRecoveryMenu(window: BrowserWindow, custom: () => boolean): void {
  const contents = window.webContents
  const openView = (): void => {
    Menu.getApplicationMenu()?.getMenuItemById('view')?.submenu?.popup({ window })
  }
  if (process.platform !== 'darwin') {
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || input.control || input.meta || input.shift || !custom()) {
        return
      }
      if (input.alt ? input.code === 'KeyV' : input.key === 'F10') {
        event.preventDefault()
        if (!input.isAutoRepeat) {
          openView()
        }
      }
    })
  }

  // A blank page has no close subscription. Offer recovery instead of bypassing unsaved-work guards.
  let pending: ReturnType<typeof setTimeout> | undefined
  const cancel = (): void => {
    clearTimeout(pending)
    pending = undefined
  }
  contents.ipc.on('window:close-request-received', cancel)
  contents.on('did-navigate', cancel)
  contents.once('destroyed', cancel)
  window.on('close', () => {
    if (pending || !custom() || !window.isVisible()) {
      return
    }
    pending = setTimeout(() => {
      pending = undefined
      if (
        !window.isDestroyed() &&
        window.isVisible() &&
        custom() &&
        getWindowCloseInFlight(contents)?.quitting === false
      ) {
        openView()
      }
    }, 1500)
  })
}
