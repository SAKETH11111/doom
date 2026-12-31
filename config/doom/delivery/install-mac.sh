#!/bin/bash
# Run once from the independently verified bootstrap directory, never from a renderer.
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
cd "$(dirname "$0")"
test "$(uname -m)" = arm64
test -x "$HOME/Applications/Doom.app/Contents/MacOS/Doom"
client="$HOME/Applications/.doom-delivery.noindex"
home="$HOME/.doom/home"
bin="$home/.local/bin"
for folder in "$client" "$HOME/.doom" "$home" "$home/.local" "$bin" "$home/.codex"; do
  test ! -L "$folder"
  mkdir -p "$folder"
done
temp=$(mktemp -d "$client/setup.XXXXXXXX")
trap 'rm -r "$temp"' EXIT

install_agent() {
  local name=$1 url=$2 integrity=$3 member=$4 actual
  if [[ -e "$bin/$name" || -L "$bin/$name" ]]; then
    test -x "$bin/$name" && test ! -L "$bin/$name"
    return
  fi
  curl -q -fsSL --proto '=https' --proto-redir '=https' --retry 2 --max-time 300 "$url" -o "$temp/$name.tgz"
  actual=$(openssl dgst -sha512 -binary "$temp/$name.tgz" | openssl base64 -A)
  [[ "$actual" == "$integrity" ]] || { echo "Unexpected $name package" >&2; exit 1; }
  tar -xf "$temp/$name.tgz" -C "$temp" "$member"
  test -f "$temp/$member" && test ! -L "$temp/$member"
  chmod 700 "$temp/$member"
  codesign --verify --strict "$temp/$member"
  mv "$temp/$member" "$bin/$name"
}

install_agent claude \
  https://registry.npmjs.org/@anthropic-ai/claude-code-darwin-arm64/-/claude-code-darwin-arm64-2.1.358.tgz \
  'ygAGn2BPSlrr3kACiuPG5P3keIb4MEJaUFVWIdquH2Y+3cTrIwWKCowp1HqBfQi3UUS+q0YCMK0v3LqucM0Q2A==' package/claude
install_agent codex \
  https://registry.npmjs.org/@openai/codex/-/codex-0.180.0-darwin-arm64.tgz \
  '19IG8fNGmwNPqdkP9EusfDJKCP1iexr+WqpgUMSBD5fSstK25p4G+g4w43G1Mlu286PI+nFEDWyA1bjVSTxAJA==' package/vendor/aarch64-apple-darwin/bin/codex
if [[ ! -e "$home/.codex/config.toml" && ! -L "$home/.codex/config.toml" ]]; then
  printf 'cli_auth_credentials_store = "file"\n' > "$home/.codex/config.toml"
fi

codesign --verify --strict ./doom-update
install -m 700 ./doom-update "$temp/client"
mv "$temp/client" "$client/doom-update"
if [[ -f channel.json && -f Doom.zip ]]; then
  mkdir -p "$client/bootstrap"
  cp Doom.zip channel.json "$temp/"
  mv "$temp/Doom.zip" "$client/bootstrap/Doom.zip"
  mv "$temp/channel.json" "$client/bootstrap/channel.json"
fi
label=com.intent.doom.delivery
job="$temp/$label.plist"
plutil -create xml1 "$job"
plutil -insert Label -string "$label" "$job"
plutil -insert ProgramArguments -json '[]' "$job"
plutil -insert ProgramArguments.0 -string "$client/doom-update" "$job"
plutil -insert RunAtLoad -bool true "$job"
plutil -insert StartInterval -integer 14400 "$job"
plutil -insert ProcessType -string Background "$job"
plutil -insert StandardOutPath -string "$client/last-run.log" "$job"
plutil -lint "$job"
if [[ "${1:-}" == --prepare-only ]]; then
  mv "$job" "$client/$label.plist"
  exit
fi
domain="gui/$(id -u)"
mkdir -p "$HOME/Library/LaunchAgents"
launchctl bootout "$domain/$label" 2>/dev/null || true
mv "$job" "$HOME/Library/LaunchAgents/$label.plist"
launchctl bootstrap "$domain" "$HOME/Library/LaunchAgents/$label.plist"
