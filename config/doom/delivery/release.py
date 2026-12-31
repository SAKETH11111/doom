"""Keep a sealed outbox until a release on the fork is acknowledged."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = Path.home() / ".local/share/doom-signing"
FORK = "SAKETH11111/doom"


def enabled():
    return (ROOT / "publish-to-github").is_file()


def stage(bundle, revision, root=ROOT):
    with tempfile.TemporaryDirectory(dir=root) as temp:
        folder = Path(temp)
        receipt = bundle / "Contents/Resources/doom-build.json"
        if json.loads(receipt.read_text())["commit"] != revision:
            raise ValueError("the release is not from the verified merge")
        shutil.copyfile(receipt, folder / "build.json")
        subprocess.run(["ditto", "-c", "-k", "--keepParent", "--norsrc", bundle, folder / "Doom.zip"],
                       check=True, timeout=180)
        subprocess.run(["node", HERE / "seal.mjs", folder, root / "studio.pem"], check=True, timeout=60)
        outbox = root / revision
        if outbox.exists():
            raise ValueError("this revision is already sealed")
        folder.rename(outbox)


def deliver(revision):
    folder = ROOT / revision
    if not folder.is_dir() or not enabled():
        return
    tag = f"doom-{revision}"
    args = ["gh", "release"]
    target = ["--repo", FORK]
    try:
        # GitHub CLI uploads the assets on a draft before making the release visible.
        subprocess.run(args + ["create", tag, *target, "--target", revision, "--latest",
                               "--title", f"Doom for Mac {revision[:12]}",
                               "--notes", f"Verified arm64 build of {revision}.",
                               folder / "Doom.zip", folder / "channel.json"],
                       check=True, timeout=600)
    except subprocess.SubprocessError:
        # A lost acknowledgement must not cause a second public release or overwrite an existing tag.
        with tempfile.TemporaryDirectory(dir=ROOT) as temp:
            subprocess.run(args + ["download", tag, *target, "--pattern", "channel.json", "--dir", temp],
                           check=True, timeout=60)
            if (Path(temp) / "channel.json").read_bytes() != (folder / "channel.json").read_bytes():
                raise ValueError("the published release does not match the signed build")
    shutil.rmtree(folder)
