"""Port known mechanical edits. Leave every other conflict for review."""
import re
from pathlib import Path


def replace(path, old, new):
    text = path.read_text()
    if text.count(old) != 1:
        raise ValueError(f"cannot safely update {path.name}")
    path.write_text(text.replace(old, new))


def repair(root):
    changed = []
    navigation = root / "src/main/window/security/renderer-document-navigation.ts"
    if navigation.exists():
        match = re.search(
            r"(?m)^<<<<<<< HEAD\n( +isRendererDocumentNavigation\(reloadDocument\(webContents\), url\) &&\n)"
            r"=======\n +isRendererDocumentNavigation\(webContents.getURL\(\), url\) &&\n>>>>>>> [^\n]+\n",
            navigation.read_text(),
        )
        if match:
            replace(navigation, match[0], match[1])
            changed.append(navigation)

    renderer = root / "src/renderer"
    host = renderer / "custom-frontend-drafts.html"
    folder = Path(re.search(r'src="/(src/[\w/-]+)/custom-frontend-draft-host.ts"', host.read_text())[1])
    if not (renderer / folder / "native-chat-composer-draft-indexeddb.ts").exists():
        candidates = list((renderer / 'src').rglob('native-chat-composer-draft-indexeddb.ts'))
        if len(candidates) != 1:
            raise ValueError("cannot locate the moved draft store")
        new = candidates[0].parent
        if "from './custom-frontend-draft-storage'" not in (new / "native-chat-composer-draft-storage.ts").read_text():
            raise ValueError("the new draft store no longer loads the custom frontend")
        for name in ("custom-frontend-draft-host.ts", "custom-frontend-draft-storage.ts"):
            old = renderer / folder / name
            if old.is_file() and not (new / name).exists():
                old.rename(new / name)
                changed.extend([old, new / name])
        replace(host, str(folder), str(new.relative_to(renderer)))
        changed.append(host)

    vite = root / "config/doom/electron.vite.config.ts"
    cli = root / "src/main/cli/installation"
    current = re.search(r"'cli/installation/(cli-install-[\w-]+\.ts)', \[\"'orca'\"", vite.read_text())[1]
    marker = "LINUX_CLI_COMMAND_NAME : 'orca'"
    if not (cli / current).is_file() or marker not in (cli / current).read_text():
        matches = [p.name for p in cli.glob("*.ts") if marker in p.read_text() and ".test." not in p.name]
        if len(matches) != 1:
            raise ValueError("cannot identify the new CLI installer")
        replace(vite, f"cli/installation/{current}", f"cli/installation/{matches[0]}")
        changed.append(vite)
    return [str(path.relative_to(root)) for path in changed]
