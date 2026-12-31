const { execFileSync } = require('node:child_process')
const { copyFileSync, readFileSync, writeFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const base = require('../electron-builder.config.cjs')
const { prunePackagedRuntimeNodeModules } = require('../packaged-runtime-node-modules.cjs')

function replaceRequired(file, from, to) {
  const source = readFileSync(file, 'utf8')
  if (!source.includes(from)) {
    throw new Error(`Review Doom CLI identity in ${file}`)
  }
  writeFileSync(file, source.replace(from, to))
}

const resources = base.mac.extraResources.filter(({ to }) =>
  /^(node_modules\/|ripgrep|skills|plugins|native-chat-visuals)/.test(to)
)
module.exports = {
  appId: 'com.intent.doom',
  productName: 'Doom',
  extraMetadata: { name: 'doom', productName: 'Doom', main: './out/start.cjs' },
  protocols: [{ name: 'Doom', schemes: ['doom'] }],
  directories: { output: process.env.DOOM_OUTPUT },
  electronDist: resolve(process.env.DOOM_OUTPUT, '../mas'),
  npmRebuild: false,
  publish: null,
  files: base.files,
  asarUnpack: base.asarUnpack,
  mac: { icon: 'out/doom.png', identity: null, target: 'dir' },
  extraResources: [...resources, { from: 'config/doom/doom', to: 'bin/doom' }],
  afterPack({ appOutDir, arch }) {
    const contents = join(appOutDir, 'Doom.app/Contents')
    const resources = join(contents, 'Resources')
    require('./delivery/receipt.cjs')(resources)
    prunePackagedRuntimeNodeModules(resources, 'darwin', arch)
    const {
      buildMacNativeAddon
    } = require('../scripts/desktop-distribution/macos/build-macos-native-addon.cjs')
    buildMacNativeAddon(resources, process.arch, 'macos-menu-dead-key', 'orca_menu_dead_key.node')
    buildMacNativeAddon(resources, process.arch, 'macos-history-swipe', 'orca_history_swipe.node')
    const compiled = join(resources, 'app.asar.unpacked/out')
    replaceRequired(
      join(compiled, 'shared/remote-runtime/serve-supervisor/serve-bundle-coordination.js'),
      'com.stablyai.orca.serve',
      'com.intent.doom.serve'
    )
    const commands = join(compiled, 'cli/orchestration/recovery/runtime-compatibility.js')
    replaceRequired(commands, "return 'orca';", "return 'doom';")
    replaceRequired(commands, "? 'orca-ide' : 'orca'", "? 'orca-ide' : 'doom'")
    for (const name of ['provider-exec', 'process-query']) {
      const folder = name === 'process-query' ? 'process-query-macos' : name
      copyFileSync(
        `native/${folder}/.build/darwin-${process.arch}/orca-${name}`,
        join(contents, 'MacOS', `orca-${name}`)
      )
    }
    execFileSync(
      'clang',
      [
        '-O2',
        'config/doom/main.c',
        '-F',
        join(contents, 'Frameworks'),
        '-framework',
        'Electron Framework',
        '-Wl,-rpath,@executable_path/../Frameworks',
        '-o',
        join(contents, 'MacOS/Doom')
      ],
      { stdio: 'inherit' }
    )
  }
}
