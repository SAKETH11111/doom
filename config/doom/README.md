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
- The local updater provides no releases or installer. No publish configuration or update manifest is shipped. Do not use this build for credentials. Keychain access is blocked and Chromium uses mock key storage.
- `DOOM_OFFLINE=1` restricts outbound IP connections to loopback for a smoke run. `ORCA_BACKGROUND_LAUNCH=1` keeps the window hidden. Neither enables debugging. For UI verification launch the executable directly with `--remote-debugging-port=0` and use only the WebSocket URL it prints.

This is a local development build. The policy protects specific paths and services. It does not isolate every Mac resource or make untrusted frontends, projects or shell commands safe. Some upstream labels and protocol names still say Orca. The command line tools, mobile pairing format and internal database filenames retain the upstream wire and storage formats.
