#!/bin/bash
set -eu
cd "$(dirname "$0")"
key=$(tr -- '-_' '+/' < studio.pub | tr -d '\n')
test "${#key}" = 43
out=$1
mkdir -p "$out"
sed "s|STUDIO_PUBLIC_KEY|$key=|" Client.swift > "$out/main.swift"
shift
/usr/bin/swiftc -j 2 -O "$@" "$out/main.swift" -o "$out/doom-update"
