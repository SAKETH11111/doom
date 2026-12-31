#!/usr/bin/env python3
"""Build from pinned refs in a disposable tree. Only the promote command publishes."""
import argparse
from contextlib import contextmanager, redirect_stdout
import fcntl
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tempfile
import time

sys.dont_write_bytecode = True
from delivery import release
from promotion import Installation
from repair import repair

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
CACHE = Path.home() / ".cache/doom-daily"
FORK = "https://github.com/SAKETH11111/doom.git"
UPSTREAM = "https://github.com/stablyai/orca.git"
MAIN = "refs/heads/main"


def run(*args, cwd=REPO, timeout=120, source=None, output=None):
    print("+", *[str(a)[:100] for a in args], flush=True)
    result = subprocess.run(["timeout", "-k", "10", str(timeout), *args], cwd=cwd,
                            stdin=source, stdout=output or subprocess.PIPE, stderr=sys.stdout)
    if output is None:
        text = result.stdout.decode(errors="replace").strip()
        print(text[-2000:], flush=True)
    if result.returncode:
        if args[0] == "node" and output is None and text:
            raise RuntimeError(text.splitlines()[-1])
        raise RuntimeError(f"{args[0]} exited with status {result.returncode}")
    return text if output is None else None


def git(*args, cwd=REPO):
    return run("git", *args, cwd=cwd, timeout=300)


@contextmanager
def checkout(ref):
    with tempfile.TemporaryDirectory(dir=CACHE) as directory:
        tree = Path(directory) / "source"
        try:
            git("worktree", "add", "-q", "--detach", tree, ref)
            yield tree
        finally:
            if (tree / ".git").exists():
                git("worktree", "remove", "--force", tree)


def merge(tree, upstream):
    try:
        git("-c", "merge.directoryRenames=true", "-c", "merge.renameLimit=5000",
            "merge", "--no-ff", "--no-commit", upstream, cwd=tree)
    except RuntimeError:
        if not git("diff", "--name-only", "--diff-filter=U", cwd=tree):
            raise
    paths = repair(tree)
    if paths:
        git("add", "--", *paths, cwd=tree)
    conflicts = git("diff", "--name-only", "--diff-filter=U", cwd=tree)
    if conflicts:
        raise ValueError("unresolved upstream edits in " + conflicts.splitlines()[0])
    if (tree / ".git").exists() and Path(git("rev-parse", "--absolute-git-dir", cwd=tree), "MERGE_HEAD").exists():
        git("commit", "-qm", f"Sync Orca {upstream[:12]} into Doom", cwd=tree)
    candidate = git("rev-parse", "HEAD", cwd=tree)
    git("merge-base", "--is-ancestor", upstream, candidate, cwd=tree)
    return candidate


def assets(tree, upstream, candidate):
    prefix = tree.parent
    with (prefix / "fork.pack").open("wb") as pack, (prefix / "refs").open("w+") as refs:
        refs.write(f"{candidate}\n^{upstream}\n")
        refs.seek(0)
        run("git", "pack-objects", "--threads=2", "--stdout", "--revs",
            cwd=tree, source=refs, output=pack)
    script = (HERE / "aws-assets.sh").read_text()
    args = ["timeout", "750", "bash", "-c", script, "build", upstream, candidate,
            git("rev-parse", "HEAD^{tree}", cwd=tree)]
    with (prefix / "fork.pack").open("rb") as pack, (prefix / "out.zst").open("wb") as archive:
        run("ssh", "-oBatchMode=yes", "-oConnectTimeout=15", "intent-aws-1",
            shlex.join(args), source=pack, output=archive, timeout=800)
    run("tar", "-xf", prefix / "out.zst", cwd=tree)


def package(tree):
    version = run("node", "-p", "require('./package.json').packageManager.split('+')[0]", cwd=tree)
    if not re.fullmatch(r"pnpm@[0-9]+\.[0-9]+\.[0-9]+", version):
        raise ValueError("missing pinned pnpm version")
    run("npm", "install", "--prefix", tree.parent, "--no-audit", "--no-fund", version)
    os.environ["PATH"] = str(tree.parent / "node_modules/.bin") + os.pathsep + ORIGINAL_PATH
    os.environ["DOOM_BUILD_DIR"] = str(tree.parent / "package")
    run("pnpm", "install", "--frozen-lockfile", "--ignore-scripts", "--child-concurrency=2",
        cwd=tree, timeout=360)
    run("pnpm", "run", "postinstall", cwd=tree, timeout=360)
    result = run("node", "config/doom/build.mjs", "--package-only", cwd=tree, timeout=450)
    bundle = Path(result.splitlines()[-1])
    if not bundle.is_relative_to(tree.parent / "package") or bundle.name != "Doom.app":
        raise ValueError("packager did not return a staged Doom bundle")
    return bundle


def smoke(bundle):
    run("node", "--import", "tsx", HERE / "smoke.mjs", bundle, timeout=180)


def remote():
    return git("ls-remote", "--exit-code", FORK, MAIN).split()[0]


def actions_off():
    enabled = run("gh", "api", "repos/SAKETH11111/doom/actions/permissions", "--jq", ".enabled")
    if enabled != "false":
        raise ValueError("GitHub Actions must remain disabled")


def push(tree, before, candidate):
    # A lease alone could also permit a rewind. Both histories must be present.
    git("merge-base", "--is-ancestor", before, candidate, cwd=tree)
    actions_off()
    if remote() != before:
        raise ValueError("another push moved the fork")
    git("push", f"--force-with-lease={MAIN}:{before}", FORK, f"{candidate}:{MAIN}", cwd=tree)


def preflight(tree, upstream):
    bun = tree / "node_modules/bun"
    if (bun / "install.js").exists() and (bun / "bin/bun.exe").stat().st_size < 1024:
        run("node", "install.js", cwd=bun)
    try:
        run("pnpm", "check:changed", f"--base={upstream}", "--maxWorkers=2", cwd=tree, timeout=1200)
    except RuntimeError as error:
        sys.stdout.flush()
        log = (CACHE / "latest.log").read_text(errors="replace").split("+ pnpm check:changed")[-1]
        finding = re.search(r"::error file=([^,]+),line=(\d+),title=([^:]+)::", log)
        if finding:
            path, line, rule = finding.groups()
            culprit = git("blame", "--porcelain", "-L", f"{line},{line}", "--", path, cwd=tree).split()[0]
            raise Failed(f"checking {rule} in {path}", f"Change {culprit[:12]} last edited line {line}") from error
        raise Failed("checking the merged source", f"The attempted upstream revision was {upstream[:12]}") from error


class Failed(Exception):
    def __init__(self, stage, reason):
        self.stage = stage
        self.reason = str(reason)
        super().__init__(self.reason)


def gate(base, upstream, on_pass=None, stop_at=None, *, anchor=None):
    stage = "checkout"
    try:
        with checkout(base) as tree:
            stage = "merging upstream"
            candidate = merge(tree, upstream)
            if stop_at == stage:
                return
            stage = "compiling the desktop on AWS 1"
            assets(tree, anchor or upstream, candidate)
            if stop_at == stage:
                return
            stage = "packaging and signing the Mac app"
            bundle = package(tree)
            if stop_at == stage:
                return
            stage = "checking the hidden desktop"
            smoke(bundle)
            if on_pass:
                stage = "publishing the verified app"
                on_pass(tree, bundle, candidate)
            return candidate
    except Failed:
        raise
    except Exception as error:
        if stage == "checking the hidden desktop" and str(error) in (
            "Restoring the bundled frontend", "Switching to the custom frontend",
            "Starting a hidden offline desktop", "Running the simulated chat",
            "Restarting with the same chat"
        ):
            stage = str(error).lower()
        raise Failed(stage, error) from error


def diagnose(base, upstream, failure):
    # Rebuild the same fork with first-parent prefixes. Never publish a diagnostic candidate.
    known = git("merge-base", base, upstream)
    changes = git("rev-list", "--first-parent", "--reverse", f"{known}..{upstream}").splitlines()
    if not changes or failure.stage in ("checkout", "publishing the verified app"):
        return f"The attempted upstream revision was {upstream[:12]}"
    if len(changes) > 1:
        try:
            gate(base, known, stop_at=failure.stage)
        except Failed:
            return f"The known version also failed, so no upstream change was identified through {upstream[:12]}"
    low, high = 0, len(changes)-1
    while low < high:
        mid = (low+high)//2
        try:
            gate(base, changes[mid], stop_at=failure.stage)
        except Failed as probe:
            if probe.stage != failure.stage:
                return f"The failure could only be narrowed to {changes[low][:12]} through {changes[high][:12]}"
            high = mid
        else:
            low = mid+1
    commit = changes[high]
    title = re.sub(r"[.!?]+", " ", git("show", "-s", "--format=%s", commit).splitlines()[0]).strip()
    return f"The first failing revision was {commit[:12]} ({title})"


def update(mode):
    installed = Installation(Path.home() / "Applications")
    if mode == "rollback":
        installed.rollback()
        return "Switched back to the previous Doom app."
    for name, url in [("origin", FORK), ("upstream", UPSTREAM)]:
        if git("remote", "get-url", name).removesuffix(".git") != url.removesuffix(".git"):
            raise ValueError(f"unexpected {name} repository")
    if mode == "promote":
        installed.recover(remote)
    before = remote()
    git("fetch", "--no-tags", "--filter=blob:none", "origin", MAIN)
    git("cat-file", "-e", f"{before}^{{commit}}")
    git("fetch", "--no-tags", "--filter=blob:none", "upstream", MAIN)
    upstream = git("rev-parse", "refs/remotes/upstream/main")
    base = before if mode == "promote" else git("rev-parse", "HEAD")
    if mode == "promote":
        git("cat-file", "-e", f"{before}:config/doom/daily.py")
        actions_off()
        release.deliver(before)
        if git("merge-base", before, upstream) == upstream:
            return "Doom already includes this upstream revision."

    def finish(tree, bundle, candidate):
        preflight(tree, upstream)
        if mode == "check":
            return
        if release.enabled():
            release.stage(bundle, candidate)
        installed.publish(bundle, before, candidate, remote,
                          lambda: push(tree, before, candidate))
        release.deliver(candidate)

    try:
        candidate = gate(base, upstream, finish)
    except Failed as error:
        if error.stage.startswith("checking ") and error.stage != "checking the hidden desktop":
            raise
        if error.stage == "publishing the verified app":
            raise Failed(error.stage, f"Revision {upstream[:12]} stopped because {error.reason}") from error
        try:
            detail = diagnose(base, upstream, error)
        except Exception:
            detail = f"The attempted upstream revision was {upstream[:12]}"
        raise Failed(error.stage, detail) from error
    verb = "Published" if mode == "promote" else "Rehearsed"
    return f"{verb} Doom {candidate[:12]} with Orca {upstream[:12]}."


ORIGINAL_PATH = os.environ["PATH"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["check", "promote", "rollback"])
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.environ.update(ORCA_BACKGROUND_LAUNCH="1", RAYON_NUM_THREADS="2", ROLLDOWN_WORKER_THREADS="2",
                      GOMAXPROCS="2", MAKEFLAGS="-j2", npm_config_jobs="2", GIT_TERMINAL_PROMPT="0")
    start = time.monotonic()
    with (CACHE / "lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            with (CACHE / "latest.log").open("w") as log, redirect_stdout(log):
                message = update(args.mode)
        except Failed as error:
            print(f"Doom stopped while {error.stage}. {error.reason}.", file=sys.stderr)
            return 1
        except Exception as error:
            print(f"Doom stopped before completing {args.mode}. {error}.", file=sys.stderr)
            return 1
    print(message, f"Finished in {time.monotonic()-start:.0f} seconds.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
