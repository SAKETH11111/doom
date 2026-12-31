import { dialog, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import { errorMessage } from '#shared/errors/error-message'
import { mainWindow } from '../app-window-registry'
import { readClipboardPasteContent } from '../clipboard/clipboard-paste-content'
import { navigateWithRendererCheckpoint } from '../renderer-relays/native-unload-coordinator'
import { forgetFrontend, guardFrontendRestore, isCustomFrontend, loadFrontend } from './load'
import { checkFrontend, lastFrontend, resolveFrontend, saveFrontend, type Frontend } from './source'

async function choose(window: BrowserWindow): Promise<Frontend | undefined> {
  const saved = await lastFrontend()
  const { response } = await dialog.showMessageBox(window, {
    message: 'Use a custom frontend',
    detail:
      'Copy a local dev server URL to the clipboard or choose a build folder containing index.html.',
    buttons: ['Paste URL', 'Choose Folder…', 'Cancel', ...(saved ? ['Use Last Source'] : [])],
    cancelId: 2
  })
  if (response === 2) {
    return
  }
  const input =
    response === 0
      ? (await readClipboardPasteContent({}, true)).text.trim()
      : response === 3
        ? saved
        : (await dialog.showOpenDialog(window, { properties: ['openDirectory'] })).filePaths[0]
  if (input === undefined) {
    return
  }
  if (response === 0 && !/^https?:\/\//i.test(input)) {
    throw new Error('Copy the root URL of a local dev server, such as http://127.0.0.1:5173.')
  }
  const frontend = await resolveFrontend(input)
  const approval = await dialog.showMessageBox(window, {
    type: 'warning',
    message: 'Trust this frontend with full desktop access?',
    detail: [
      frontend.source,
      'It can read conversations and files, access connected hosts and run commands. This includes future changes and any server that later uses the same address.',
      `The main window will reload. If the page is blank, restore from View or press ${process.platform === 'darwin' ? '⌘⌥⇧R' : 'Ctrl+Alt+Shift+R'}.`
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

type SwitchAttempt = { restore: boolean; checkpoint?: Promise<boolean> }
const switches = new WeakMap<BrowserWindow, SwitchAttempt>()

async function switchFrontend(restore: boolean): Promise<void> {
  const window = mainWindow()
  const previous = window && switches.get(window)
  if (!window || (previous && (!restore || previous.restore))) {
    return
  }
  const attempt: SwitchAttempt = { restore }
  switches.set(window, attempt)
  const current = (): boolean => !window.isDestroyed() && switches.get(window) === attempt
  const cancelGuard = restore
    ? guardFrontendRestore(window, () => {
        if (current()) {
          switches.delete(window)
        }
      })
    : undefined
  try {
    const frontend = restore ? null : await choose(window)
    if (frontend === undefined || !current()) {
      return
    }
    let saveFailed = false
    if (restore) {
      await forgetFrontend(window)
      await saveFrontend(null).catch(() => {
        saveFailed = true
      })
    }
    // The checkpoint guards the start of navigation. Never hold the lock on a page's load event.
    let load: Promise<void> | undefined
    // Supersede a pending checkpoint only after it has released the old document's input hold.
    await previous?.checkpoint?.catch(() => {})
    if (!current()) {
      return
    }
    attempt.checkpoint = navigateWithRendererCheckpoint(window.webContents, {
      // A broken frontend cannot veto the user's escape. Still request a save first.
      restore: restore && isCustomFrontend(window),
      start: () => {
        if (!current()) {
          throw new Error('Frontend switch superseded')
        }
        load = loadFrontend(window, frontend)
      }
    })
    if (!(await attempt.checkpoint)) {
      throw new Error('The window is already reloading or closing.')
    }
    await load
    if (current() && frontend) {
      await saveFrontend(frontend).catch(() =>
        console.warn('[frontend] Could not save last source')
      )
    }
    if (saveFailed) {
      console.warn('[frontend] Restored but could not clear the last source')
    }
  } catch (error) {
    if (current() && !window.webContents.isCrashed()) {
      await dialog.showMessageBox(window, {
        type: 'warning',
        message: 'Could not switch or save the frontend',
        detail: errorMessage(error)
      })
    }
  } finally {
    cancelGuard?.()
    if (current()) {
      switches.delete(window)
    }
  }
}

export function customFrontendMenuItems(): MenuItemConstructorOptions[] {
  return [
    { label: 'Use Custom Frontend…', click: () => void switchFrontend(false) },
    {
      label: 'Restore Bundled Frontend',
      accelerator: 'CmdOrCtrl+Alt+Shift+R',
      click: () => void switchFrontend(true)
    }
  ]
}
