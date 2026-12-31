#!/bin/bash
# stdin carries only fork objects. Keep stdout for the archive.
set -euo pipefail
export ORCA_BACKGROUND_LAUNCH=1 ORCA_BUILD_OUTPUT_CACHE=0 RAYON_NUM_THREADS=2 ROLLDOWN_WORKER_THREADS=2 GOMAXPROCS=2 MAKEFLAGS=-j2 npm_config_jobs=2
export GIT_TERMINAL_PROMPT=0
repo="$HOME/orca/doom"
mkdir -p "$HOME/.cache/doom-sync"
scratch=$(mktemp -d "$HOME/.cache/doom-sync/aws.XXXXXXXX")
trap 'rm -r "$scratch"' EXIT
{
  if ! git -C "$repo" cat-file -e "$1^{commit}" 2>/dev/null; then
    git -C "$repo" fetch --no-tags upstream main
  fi
  # Borrow the existing objects read-only. Keep trial commits out of the shared repository.
  git init --quiet "$scratch/src"
  cd "$scratch/src"
  git -C "$repo" rev-parse --path-format=absolute --git-path objects > .git/objects/info/alternates
  git remote add upstream https://github.com/stablyai/orca.git
  git config remote.upstream.promisor true
  git config remote.upstream.partialclonefilter blob:none
  git index-pack --stdin
  git switch -q --detach "$2"
  test "$(git write-tree)" = "$3"
  version=$(node -p 'require("./package.json").packageManager.split("+")[0]')
  [[ "$version" =~ ^pnpm@[0-9]+\.[0-9]+\.[0-9]+$ ]]
  npm install --prefix "$scratch" --no-audit --no-fund "$version"
  export PATH="$scratch/node_modules/.bin:$PATH"
  pnpm install --ignore-scripts --frozen-lockfile --child-concurrency=2
  node config/doom/assets.mjs
} >&2
tar -cf - out | zstd -T2 -3
