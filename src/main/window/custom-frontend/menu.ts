import { dialog, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import { errorMessage } from '#shared/errors/error-message'
import { mainWindow } from '../app-window-registry'
import { readClipboardPasteContent } from '../clipboard/clipboard-paste-content'
import { navigateWithRendererCheckpoint } from '../renderer-relays/native-unload-coordinator'
import { loadFrontend } from './load'
import { checkFrontend, resolveFrontend, saveFrontend, type Frontend } from './source'

async function choose(window: BrowserWindow): Promise<Frontend | undefined> {
  const { response } = await dialog.showMessageBox(window, {
    message: 'Use a custom frontend',
    detail:
      'Copy a local dev server URL to the clipboard or choose a build folder containing index.html.',
    buttons: ['Paste URL', 'Choose Folder…', 'Cancel'],
    cancelId: 2
  })
  if (response === 2) {
    return
  }
  const input =
    response === 0
      ? (await readClipboardPasteContent({}, true)).text.trim()
      : (await dialog.showOpenDialog(window, { properties: ['openDirectory'] })).filePaths[0]
  if (input === undefined) {
    return
  }
  if (response === 0 && !/^https?:\/\//i.test(input)) {
    throw new Error('Copy the root URL of a local dev server, such as http://localhost:5173.')
  }
  const frontend = await resolveFrontend(input)
  const approval = await dialog.showMessageBox(window, {
    type: 'warning',
    message: 'Trust this frontend with full desktop access?',
    detail: [
      frontend.source,
      'It can read conversations and files, access connected hosts and run commands. This includes future changes and any server that later uses the same address.',
      'Save drafts first. The main window will reload and this choice will persist across restarts.'
    ].join('\n\n'),
    buttons: ['Trust and Use', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  })
  if (approval.response !== 0) {
    return
  }
  await checkFrontend(frontend)
  return frontend
}

let switching = false

async function switchFrontend(restore: boolean): Promise<void> {
  const window = mainWindow()
  if (!window || switching) {
    return
  }
  switching = true
  try {
    const frontend = restore ? null : await choose(window)
    if (frontend === undefined || window.isDestroyed()) {
      return
    }
    await navigateWithRendererCheckpoint(window.webContents, async () => {
      await loadFrontend(window, frontend)
      await saveFrontend(frontend)
    })
  } catch (error) {
    if (!window.isDestroyed()) {
      await dialog.showMessageBox(window, {
        type: 'warning',
        message: 'Could not switch or save the frontend',
        detail: errorMessage(error)
      })
    }
  } finally {
    switching = false
  }
}

export function customFrontendMenuItems(): MenuItemConstructorOptions[] {
  return [
    { label: 'Use Custom Frontend…', click: () => void switchFrontend(false) },
    { label: 'Restore Bundled Frontend', click: () => void switchFrontend(true) }
  ]
}
