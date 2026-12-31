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
require('./main/index.js')
