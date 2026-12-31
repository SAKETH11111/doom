"""Plant two disposable one-commit regressions. No permission to publish."""
import os
from pathlib import Path
import sys

sys.dont_write_bytecode = True
from daily import CACHE, Failed, checkout, diagnose, gate, git, remote, run
from repair import replace


def snapshot():
    app = Path.home() / "Applications/Doom.app"
    return remote(), app.stat().st_ino, run("shasum", "-a", "256", app / "Contents/_CodeSignature/CodeResources")


def reject(base, anchor, name, path, old, new, expected):
    original = snapshot()
    with checkout(base) as source:
        replace(source / path, old, new)
        git("commit", "-qam", name, cwd=source)
        broken = git("rev-parse", "HEAD", cwd=source)
        try:
            gate(base, broken, anchor=anchor)
        except Failed as error:
            if error.stage != expected:
                raise
            print(f"Doom stopped while {error.stage}. {diagnose(base, broken, error)}.")
        else:
            raise ValueError("the gate accepted a broken candidate")
    if snapshot() != original:
        raise ValueError("a rejection changed the real installation or main")


def faults():
    base = git("rev-parse", "HEAD")
    anchor = git("merge-base", base, "upstream/main")
    reject(base, anchor, "Change the upstream port constant",
           "src/main/runtime/rpc/server/runtime-rpc-pairing-types.ts",
           "DEFAULT_WS_PORT = 6768", "DEFAULT_WS_PORT = 6767", "compiling the desktop on AWS 1")
    reject(base, anchor, "Disable restore after the custom frontend loads",
           "src/main/window/custom-frontend/menu.ts",
           "async function switchFrontend(restore: boolean): Promise<void> {",
           "async function switchFrontend(restore: boolean): Promise<void> {\n  if (restore) return",
           "restoring the bundled frontend")


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.environ.update(ORCA_BACKGROUND_LAUNCH="1", RAYON_NUM_THREADS="2",
                      ROLLDOWN_WORKER_THREADS="2", GOMAXPROCS="2", MAKEFLAGS="-j2", npm_config_jobs="2")
    faults()
