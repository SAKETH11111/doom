const { app } = require('electron')
const { homedir } = require('node:os')
const { join } = require('node:path')

const data = process.env.ORCA_USER_DATA_PATH
const home = process.env.HOME
if (!app.isPackaged || !data || !home || homedir() !== home || join(home, '..', 'data') !== data) {
  throw new Error('Missing Doom launch environment')
}
app.setName('Doom')
app.setPath('home', home)
app.setPath('userData', data)
app.setPath('sessionData', data)
app.setAppLogsPath(join(data, 'logs'))
app.commandLine.appendSwitch('use-mock-keychain')
app.commandLine.appendSwitch('password-store', 'basic')
process.env.ORCA_DISABLE_BUN_AOT_RUNTIME = '1'
process.env.ORCA_CLI_INSTALL_PATH = join(home, '.local/bin/doom')
if (app.getPath('home') !== home || app.getPath('userData') !== data) {
  throw new Error('Doom profile mismatch')
}
// The updater exercises the installed path with a disposable account, never the chat database.
if (process.env.DOOM_TRIAL === '1' && process.env.ORCA_BACKGROUND_LAUNCH === '1') {
  const { dialog } = require('electron')
  const fail = () => app.exit(70)
  dialog.showErrorBox = fail
  dialog.showMessageBox = fail
  dialog.showMessageBoxSync = fail
  setTimeout(fail, 18000).unref()
  app.on('browser-window-created', (_event, window) => {
    window.on('show', fail)
    window.webContents.on('did-finish-load', async () => {
      if (!window.webContents.getURL().endsWith('/out/renderer/index.html')) {
        return
      }
      for (let n = 0; n < 40; n++) {
        const ok = await window.webContents
          .executeJavaScript('!!window.api?.repos && document.body.innerText.length > 40')
          .catch(() => false)
        if (ok && !window.isVisible()) {
          require('node:fs').writeFileSync(join(data, 'trial-ready'), String(process.pid), {
            flag: 'wx',
            mode: 0o600
          })
          app.quit()
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 200))
      }
      fail()
    })
  })
}
require('./main/index.js')
