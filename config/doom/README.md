# Doom for Mac

Build from the repo root with the pinned pnpm, Node and the Xcode command line tools.

```sh
export ORCA_BACKGROUND_LAUNCH=1
pnpm install --frozen-lockfile --child-concurrency=2
node config/doom/build.mjs
```

The last line names a locally signed Doom.app. Copy it to `~/Applications`. For the CLI, link it once with `ln -s "$HOME/Applications/Doom.app/Contents/Resources/bin/doom" "$HOME/.local/bin/doom"`. The build never installs anything globally. The upstream dev and release commands still build Orca.

## What is private

- The native entry point resolves the account home, installs an inherited macOS sandbox and creates a private `~/.doom`. Sandbox initialization errors and symlinks at the three profile directories stop launch. The CLI starts with a clean environment and uses the same entry point.
- `~/.doom/home` is home for Node, Electron and child processes. Agent hook files go there. `~/.doom/data` holds Chromium state, the runtime endpoint, terminal daemon, bots, items and chats. Temporary files use `~/.doom/tmp`. Back up the whole folder if keeping work.
- The app registers `doom://`, uses `com.intent.doom`, and starts its runtime on loopback port 17668 with the normal fallback ladder. It installs no login job. It omits the shared-permission terminal host, computer-use and menu-bar apps. The terminal daemon runs as a Doom helper. Quit can leave that daemon alive for open terminals.
- The local updater provides no releases or installer. No publish configuration or update manifest is shipped. Keychain access is blocked. Chromium uses mock key storage. Keep passwords out of the embedded browser.
- `DOOM_OFFLINE=1` restricts outbound IP connections to loopback for a smoke run. `ORCA_BACKGROUND_LAUNCH=1` keeps the window hidden. Neither enables debugging. For UI verification launch the executable directly with `--remote-debugging-port=0` and use only the WebSocket URL it prints.

This is a local development build. The policy protects specific paths and services. It does not isolate every Mac resource or make untrusted frontends, projects or shell commands safe. Some upstream labels and protocol names still say Orca. The command line tools, mobile pairing format and internal database filenames retain the upstream wire and storage formats.

## Bring in upstream

After the updater PR is merged, run this on the Mac from a prepared Doom checkout.

```sh
python3 config/doom/daily.py promote
```

Use `check` instead of `promote` to rehearse from the current committed branch. Use `rollback` to exchange the installed and previous app locally. Quit Doom and its terminals before exchanging versions. Rollback leaves Git history and the data folder alone, so it cannot undo a data migration.

The Mac needs a working development install, Git, Node, npm, Python 3.10+, Xcode command line tools, `timeout`, GitHub CLI access to the fork and SSH access to `intent-aws-1`. The expected remotes are `origin` for the Doom fork and `upstream` for Orca. AWS 1 needs the existing checkout at `~/orca/doom`, Node, npm, Git and zstd. The updater schedules nothing and refuses to publish with GitHub Actions enabled.

Each run pins both revisions. It merges into a temporary worktree, follows known moves of the CLI installer and draft store, and refuses ambiguous edits. AWS 1 builds the JavaScript from the candidate commit. The Mac builds native dependencies, packages the app, signs it locally and runs two hidden offline launches in a disposable profile. The CLI must reach that exact process. The real chat simulator must finish. The local interface must receive its bridge, restore the bundled interface and keep the reply across restart. Desktop startup checks the actual home paths, sandbox denials, login item state and unavailable updater.

Only a passing candidate goes through final checks and a leased push to the fork. Promotion uses a same-volume app exchange and retains one previous version under `~/Applications/.doom-versions.noindex`. GitHub and APFS cannot share a single atomic transaction. A refused push restores the old app. If the process dies mid-exchange, the next promotion reads the journal and checks the remote before deciding which copy belongs in Applications. If the result is ambiguous it preserves both copies and stops. Leave the journal in place.

The command prints a short result and keeps details in `~/.cache/doom-daily/latest.log`. For a regression it can rebuild first-parent prefixes to locate the transition, which may take several times as long as a clean run. An unavailable dependency, a failure on the known version, or multiple independent regressions can prevent precise attribution. Run `python3 config/doom/faults.py` to exercise the build and restore failures in temporary commits without publishing.

## Deliver to a second Apple Silicon Mac

The desktop still has no Orca updater. A separate, per-user Mac helper checks this fork's signed releases at login and every four hours. It works without a GitHub login on the receiving Mac because this repository is public. An offline bootstrap may carry the first signed archive. The staged and installed startup checks always use separate offline probe homes. The updater does not copy, migrate or restore the user's chat database.

### Operator setup

1. Prepare a trusted bootstrap on the Studio. Run `bash config/doom/delivery/build-client.sh "$HOME/.cache/doom-bootstrap"`. Deliver only the resulting `doom-update` executable and `config/doom/delivery/install-mac.sh` together. If including a signed build, place its `channel.json` and `Doom.zip` alongside them. Verify the bootstrap checksum through an independent channel before running it. Never take the trust key from a downloaded release.
2. From that verified directory on the destination Mac, run `bash install-mac.sh` once. This expects an existing `~/Applications/Doom.app`. It installs the client under `~/Applications/.doom-delivery.noindex` and the job `com.intent.doom.delivery` under `~/Library/LaunchAgents`. No admin, GitHub, Apple, Claude or Codex login is requested by setup. macOS can show its own background item notification. `--prepare-only` stages the files without registering the job.
3. Enable Studio publication only after approving **public downloads** of the signed desktop binary. The Studio's dedicated Ed25519 private key lives at `~/.local/share/doom-signing/studio.pem`, outside the repository. Its public key must match `delivery/studio.pub`. The operator opts in by creating `~/.local/share/doom-signing/publish-to-github`. The daily command seals the exact verified app before promotion and publishes only after promotion. A failed upload leaves the signed files on the Studio for the next promotion run. Neither `check` nor the client publishes anything.

The client verifies the signed channel, commit, timestamp, length, SHA-256 and bundle signature. It skips stale versions and jumps directly to the latest. It waits for a closed app and idle helpers, checks the candidate, exchanges the directories atomically and checks again at the installed path. A launch during the exchange waits and reopens the selected image. If interrupted the next pass verifies the pending version again, keeping a working install or swapping back. The previous bundle is under `candidate/Doom.app` in the client directory after a successful update. The client is independent of the app and must be replaced via a trusted bootstrap to rotate keys.

### One sign-in per provider

Setup downloads pinned native Claude Code and Codex binaries from the official npm packages, verifies their SHA-512 and macOS signatures and installs them under Doom's private home. It leaves existing executables alone. Inside a **Doom terminal**, use `claude auth login` with a Claude subscription or `codex login` with ChatGPT. Complete the provider's own authorization yourself. A Claude Console flow that creates an API key needs Keychain and is unsupported here.

[Claude documents its macOS file fallback](https://code.claude.com/docs/en/authentication). [Codex supports file storage](https://developers.openai.com/codex/auth). Both default homes are below `~/.doom/home`. Managed agent accounts can use a separate directory under `~/.doom/data`. Files are private to the OS user, **not encrypted by Keychain**. Trusted frontends, terminals and agents running as that user can access them. Use `claude auth status` and `codex login status` to check, and `claude auth logout` or `codex logout` to clear the relevant login.
