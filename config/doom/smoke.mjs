import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import { writeLabProfile } from '../../tests/tools/native-chat-lab/launch/lab-profile.ts'
import { writeLabAgents } from '../../tests/tools/native-chat-lab/launch/lab-agent-commands.mjs'
import { writeLabWorkspace } from '../../tests/tools/native-chat-lab/launch/lab-workspace.mjs'

const contents = resolve(process.argv[2], 'Contents')
const executable = join(contents, 'MacOS/Doom')
const probe = randomBytes(6).toString('hex')
const root = join(homedir(), '.cache', `dm-${probe}`)
const home = join(root, 'home')
const data = join(root, 'data')
const env = {
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
  ORCA_BACKGROUND_LAUNCH: '1',
  DOOM_PROBE: probe,
  DOOM_OFFLINE: '1'
}
const reply = 'The total now rounds to two decimals'
const cli = (...args) =>
  execFileSync(join(contents, 'Resources/bin/doom'), args, {
    env,
    cwd: home,
    encoding: 'utf8',
    timeout: 12000
  })
const check = (condition, message) => {
  if (!condition) {
    throw new Error(message)
  }
}
async function until(description, read) {
  const end = Date.now() + 30000
  do {
    const result = await read()
    if (result) {
      return result
    }
    await delay(350)
  } while (Date.now() < end)
  throw new Error(description)
}

async function main(ws, expression) {
  const socket = new WebSocket(ws)
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('desktop control timed out')), 7000)
      timer.unref()
      socket.onopen = () =>
        socket.send(
          JSON.stringify({
            id: 1,
            method: 'Runtime.evaluate',
            params: { expression, returnByValue: true, awaitPromise: true }
          })
        )
      socket.onerror = () => reject(new Error('desktop control disconnected'))
      socket.onmessage = ({ data }) => {
        const r = JSON.parse(data)
        if (r.id !== 1) {
          return
        }
        clearTimeout(timer)
        if (r.error || r.result.exceptionDetails) {
          reject(
            new Error(
              r.result?.exceptionDetails?.exception?.description || 'desktop evaluation failed'
            )
          )
        } else {
          resolve(r.result.result.value)
        }
      }
    })
  } finally {
    socket.close()
  }
}

function desktop(restore) {
  const { app, BrowserWindow, Menu, dialog } = process.mainModule.require('electron')
  const windows = BrowserWindow.getAllWindows()
  if (windows.some((w) => w.isVisible())) {
    throw new Error('unexpected visible window')
  }
  if (restore === undefined) {
    const os = process.mainModule.require('node:os')
    const fs = process.mainModule.require('node:fs')
    const base = os.userInfo().homedir
    const roots = [
      '.orca',
      '.orca-remote',
      '.claude',
      '.codex',
      '.doom',
      'Library/Keychains',
      'Library/Application Support/orca'
    ]
    for (const path of [...roots.map((r) => `${base}/${r}`), '/Applications/Orca.app']) {
      try {
        fs.statSync(path)
      } catch (e) {
        if (e.code === 'EPERM') {
          continue
        }
      }
      throw new Error(`no sandbox denial at ${path}`)
    }
    return [
      app.getName(),
      app.getPath('home'),
      os.homedir(),
      app.getPath('userData'),
      app.commandLine.hasSwitch('use-mock-keychain'),
      app.getLoginItemSettings().openAtLogin
    ]
  }
  const items = (menu) =>
    menu.items.flatMap((item) => [item, ...(item.submenu ? items(item.submenu) : [])])
  const label = restore ? 'Restore Bundled Frontend' : 'Use Custom Frontend…'
  const action = items(Menu.getApplicationMenu()).find((item) => item.label === label)
  if (!action) {
    throw new Error(`${label} is missing`)
  }
  if (!restore) {
    dialog.showOpenDialog = async () => ({ filePaths: [`${app.getPath('home')}/frontend`] })
    dialog.showMessageBox = async (_, options) => ({
      response:
        options.message === 'Use a custom frontend'
          ? 1
          : options.message.startsWith('Trust this frontend')
            ? 0
            : 2
    })
  }
  action.click(action, windows[0], {})
  return true
}

let child, inspector, browser
async function stop() {
  if (!child) {
    return
  }
  if (browser) {
    await browser.close().catch(() => {})
  }
  if (inspector) {
    await main(
      inspector,
      'setTimeout(()=>process.mainModule.require("electron").app.quit(),100);true'
    ).catch(() => {})
  }
  for (let n = 0; n < 80 && child.exitCode === null && !child.signalCode; n++) {
    await delay(150)
  }
  if (child.exitCode !== 0) {
    if (!child.signalCode) {
      child.kill('SIGKILL')
    }
    throw new Error('Doom failed to quit normally')
  }
  child = inspector = browser = undefined
}
async function launch(custom = false) {
  let log = ''
  child = spawn(
    executable,
    ['--inspect=127.0.0.1:0', '--remote-debugging-port=0', '--disable-gpu', '--noerrdialogs'],
    { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] }
  )
  child.stdout.resume()
  child.stderr.on('data', (bytes) => {
    if (log.length < 32768) {
      log += bytes
    }
  })
  const ws = await until('Doom did not open', () => {
    check(child.exitCode === null && !child.signalCode, 'Doom exited before startup')
    inspector = log.match(/Debugger listening on (ws:\/\/127\.0\.0\.1:[^\s]+)\s/)?.[1]
    return inspector && log.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:[^\s]+)\s/)?.[1]
  })
  browser = await chromium.connectOverCDP(ws, { timeout: 10000 })
  const page = await until(
    custom ? 'trusted interface did not resume' : 'no bundled interface',
    () =>
      browser
        .contexts()[0]
        .pages()
        .find((p) =>
          custom
            ? p.url().includes('/frontend-versions/')
            : p.url().includes('/out/renderer/index.html')
        )
  )
  await page.setViewportSize({ width: 1280, height: 840 })
  await page.waitForFunction(() => window.api?.repos && document.body.innerText.length > 10, null, {
    timeout: 25000
  })
  assert.deepEqual(await main(inspector, `(${desktop.toString()})()`), [
    'Doom',
    home,
    home,
    data,
    true,
    false
  ])
  check(
    (await page.evaluate(() => window.api.updater.getInstallReadiness())).reason ===
      'unsupported-install',
    'installer enabled'
  )
  const status = cli('status')
  check(
    status.includes(`pid: ${child.pid}\n`) && status.includes('runtimeReachable: true'),
    'CLI reached another runtime'
  )
  return page
}

async function verify() {
  check(!existsSync(join(contents, 'Resources/app-update.yml')), 'an update feed was packaged')
  mkdirSync(root, { mode: 0o700 })
  mkdirSync(home, { mode: 0o700 })
  mkdirSync(data, { mode: 0o700 })
  const workspace = writeLabWorkspace(join(home, 'demo-app'))
  const commands = writeLabAgents({
    binDir: join(home, 'bin'),
    socketPath: join(home, 'hub.sock'),
    workspace,
    agents: ['claude']
  })
  writeLabProfile({ commands, userDataPath: data, theme: 'dark' })
  mkdirSync(join(home, 'frontend'))
  writeFileSync(
    join(home, 'frontend/index.html'),
    `<title>Doom smoke</title><p>Local interface</p>
     <script>window.api.ui.onWindowCloseRequested(() => window.api.ui.confirmWindowClose())</script>`
  )
  console.log('Starting a hidden offline desktop')
  const page = await launch()
  const result = await page.evaluate((path) => window.api.repos.add({ path }), workspace)
  check(!result.error, 'demo project could not be added')
  await until('demo workspace unavailable', () => cli('worktree', 'list').includes(workspace))
  console.log('Running the simulated chat')
  const turn = JSON.parse(
    cli(
      'agent',
      'launch',
      '--agent',
      'claude',
      '--surface',
      'chat',
      '--worktree',
      `path:${workspace}`,
      '--prompt',
      'Is the rounding fixed?',
      '--json'
    )
  )
  const session = turn.result?.outcome?.sessionId
  check(session && turn.result.outcome.kind === 'structured', 'simulator did not open a chat')
  const finished = () => {
    const message = cli('agent', 'list')
    return message.includes(session) && message.includes('done') && message.includes(reply)
  }
  await until('simulated chat did not finish', finished)
  console.log('Switching to the custom frontend')
  await main(inspector, `(${desktop.toString()})(false)`)
  await page.waitForURL('**/frontend-versions/*/index.html', { timeout: 15000 })
  check(
    await page.evaluate(
      () => document.body.innerText.includes('Local interface') && !!window.api?.repos
    ),
    'custom frontend lost its desktop bridge'
  )
  await delay(1400)
  await stop()
  const choice = JSON.parse(readFileSync(join(data, 'frontend-resume.json'), 'utf8'))
  check(choice.current?.source === join(home, 'frontend'), 'healthy interface did not rearm')
  console.log('Reopening the trusted frontend')
  const resumed = await launch(true)
  await resumed.getByText('Local interface').waitFor({ timeout: 8000 })
  console.log('Restoring the bundled frontend')
  await main(inspector, `(${desktop.toString()})(true)`)
  await resumed.waitForURL('**/out/renderer/index.html', { timeout: 15000 })
  await resumed.waitForFunction(
    () => window.api?.repos && document.body.innerText.length > 10,
    null,
    {
      timeout: 20000
    }
  )
  await until('chat lost after restore', finished)
  const preview = resumed.getByText(/Is the rounding fixed\? - Done/).first()
  if (!(await preview.isVisible())) {
    await resumed
      .getByRole('button', { name: 'Toggle sidebar', exact: true })
      .click({ timeout: 5000 })
  }
  await preview.click({ timeout: 8000 })
  await resumed.getByText(reply, { exact: false }).last().waitFor({ timeout: 8000 })
  console.log('Restarting with the same chat')
  await stop()
  const restored = await launch()
  await until('chat lost after restart', finished)
  await restored.waitForFunction((text) => document.body.innerText.includes(text), reply, {
    timeout: 12000
  })
  console.log('Recovering a frozen interface')
  await main(inspector, `(${desktop.toString()})(false)`)
  await restored.waitForURL('**/frontend-versions/*/index.html', { timeout: 10000 })
  await delay(900)
  await browser.close()
  browser = undefined
  await main(
    inspector,
    `process.mainModule.require('electron').BrowserWindow.getAllWindows()[0].webContents.executeJavaScript('setTimeout(()=>{while(true){}},40);true')`
  )
  await until(
    'frozen frontend did not recover',
    async () =>
      await main(
        inspector,
        `(async()=>{
      const w=process.mainModule.require('electron').BrowserWindow.getAllWindows()[0]
      if (!w || w.isVisible()) return false
      const content = await Promise.race([w.webContents.executeJavaScript("document.body?.innerText.includes('Custom interface unavailable')").catch(()=>false),new Promise(r=>setTimeout(()=>r(false),250))])
      return content && w.webContents.getURL().includes('/out/renderer/index.html')
    })()`
      ).catch(() => false)
  )
  await stop()
  await launch()
  await until('chat lost after recovery', finished)
  await stop()
  console.log('Verified isolated homes, updater, CLI, simulated chat, frontend swap and restart')
}
try {
  await verify()
} finally {
  try {
    await stop()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
