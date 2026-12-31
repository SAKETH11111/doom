"""Commit one tested tree. The previous app stays on the same volume for rollback."""
import ctypes
import json
import os
from pathlib import Path
import shutil
import subprocess
import uuid


def exchange(left, right):
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.renamex_np(os.fsencode(left), os.fsencode(right), 2):  # RENAME_SWAP
        raise OSError(ctypes.get_errno(), "macOS could not exchange the app bundles")


def record(path, value):
    temp = path.with_suffix(".tmp")
    with temp.open("w") as f:
        json.dump(value, f)
        f.flush()
        os.fsync(f.fileno())
    os.replace(temp, path)


class Installation:
    def __init__(self, directory):
        self.app = directory / "Doom.app"
        self.store = directory / ".doom-versions.noindex"
        self.pending = self.store / "pending.json"
        self.previous = self.store / "previous.json"

    def check(self, other):
        for app in [self.app, other]:
            if app.is_symlink() or not (app / "Contents/MacOS/Doom").is_file():
                raise ValueError("expected a local Doom bundle")
            subprocess.run(["codesign", "--verify", "--deep", "--strict", "-R",
                            '=identifier "com.intent.doom"', app], check=True, timeout=45)
        processes = subprocess.check_output(["ps", "-axo", "comm="], timeout=10).decode()
        if any(str(app) + "/" in processes for app in [self.app, other]):
            raise ValueError("quit Doom and its terminals before changing versions")

    def rollback(self):
        if self.pending.exists():
            raise ValueError("finish recovery before rolling back")
        backup = Path(json.loads(self.previous.read_text())["backup"])
        self.check(backup)
        exchange(self.app, backup)

    def recover(self, remote):
        if not self.pending.exists():
            return
        op = json.loads(self.pending.read_text())
        backup = Path(op["backup"])
        tip = remote()
        if tip not in (op["before"], op["after"]):
            raise ValueError("the fork moved during recovery, inspect both saved bundles")
        if {self.app.stat().st_ino, backup.stat().st_ino} != {op["old"], op["new"]}:
            raise ValueError("the app changed during recovery, inspect both saved bundles")
        committed = tip == op["after"]
        if committed != (self.app.stat().st_ino == op["new"]):
            self.check(backup)
            exchange(self.app, backup)
        if committed:
            old = json.loads(self.previous.read_text()) if self.previous.exists() else {}
            os.replace(self.pending, self.previous)
            if old.get("backup"):
                prior = Path(old["backup"])
                if prior.parent.parent == self.store and prior.name == "Doom.app" and prior != backup:
                    shutil.rmtree(prior.parent, ignore_errors=True)
        else:
            self.pending.unlink()
            shutil.rmtree(backup.parent, ignore_errors=True)

    def publish(self, bundle, before, after, remote, push):
        if self.pending.exists() or before == after or remote() != before:
            raise ValueError("the fork changed before promotion")
        backup = self.store / uuid.uuid4().hex / "Doom.app"
        backup.parent.mkdir(parents=True, mode=0o700)
        try:
            subprocess.run(["cp", "-cR", bundle, backup], check=True, timeout=120)
            self.check(backup)
            record(self.pending, dict(backup=str(backup), before=before, after=after,
                                      old=self.app.stat().st_ino, new=backup.stat().st_ino))
        except BaseException:
            shutil.rmtree(backup.parent, ignore_errors=True)
            raise
        try:
            exchange(self.app, backup)
            push()
        except BaseException:
            # A lost push reply can mean GitHub accepted the commit. Keep both copies until known.
            if self.app.stat().st_ino == json.loads(self.pending.read_text())["new"]:
                exchange(self.app, backup)
            self.recover(remote)
            if not self.previous.exists() or json.loads(self.previous.read_text())["backup"] != str(backup):
                raise
        else:
            self.recover(lambda: after)
