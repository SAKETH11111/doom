const { execFileSync } = require('node:child_process')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')

module.exports = function buildReceipt(resources) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  const commit = git('rev-parse', 'HEAD')
  const sequence = Number(git('rev-list', '--count', '--first-parent', commit))
  writeFileSync(join(resources, 'doom-build.json'), JSON.stringify({ commit, sequence }))
}
