import { execFileSync } from 'node:child_process'
const run = (program, ...args) => execFileSync(program, args, { stdio: 'inherit' })
run('pnpm', 'run', 'build:packages')
run(process.execPath, 'config/scripts/cli-build/build-cli.mjs')
run(
  process.execPath,
  'config/scripts/cli-build/verify-cli-bin.mjs',
  '--fix-executable',
  '--fix-package-json'
)
run(
  process.execPath,
  'config/scripts/desktop-build/execution/run-electron-vite-build.mjs',
  '--config',
  'config/doom/electron.vite.config.ts'
)
