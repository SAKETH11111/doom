# Use a custom desktop frontend

You can try a different interface in the main desktop window while agents keep running. Matching Doom renderers share the saved chat drafts in the installed desktop app. Save other work first. Reloading can discard unsaved UI state.

**Only trust a frontend you control.** It gets the same `window.api` bridge as the built-in interface. It can read conversations and files, run commands and access remote hosts. Trust includes future edits and scripts the page loads. Use a dedicated port. Choose a build folder for unattended restarts, including after a reboot.

1. Start a compatible renderer and copy its root URL, such as `http://127.0.0.1:5173/`. Use HTTP or HTTPS on `127.0.0.1` or `[::1]`. Doom converts `localhost` to `127.0.0.1` before asking for trust. For IPv6, enter `[::1]` explicitly. For remote development, forward the port to loopback. Alternatively, build the renderer and locate the folder containing `index.html` (normally `out/renderer`). Use relative asset paths in a file build.
2. Choose **View → Use Custom Frontend…**. On Windows or Linux, open the application menu at the top left. Choose **Paste URL** or **Choose Folder…**.
3. Check the exact address or resolved folder. Choose **Trust and Use** to switch and remember the source on this device. Cancel leaves the running window unchanged.

Use a renderer built against the same desktop version. An older server renderer can have a separate draft database or show older behavior. An older folder build shares the file origin, but may expect a different API. The app supplies the preload and desktop services. Other windows, mobile clients and remote hosts keep their own interfaces.

## Recovery

**View → Restore Bundled Frontend** clears the saved choice and reloads the main window, even if the page is blank or frozen. On Windows and Linux, press **F10** or **Alt+V** to open View from a custom page. To restore directly, press **Ctrl+Alt+Shift+R** or **⌘⌥⇧R** on macOS. If a custom page ignores the window close button, the desktop offers the View menu. If the page stops responding to script, the desktop app replaces the renderer. Restore requests a save first, but a broken page cannot veto recovery. If it freezes or refuses the save, its latest unsaved edits may be lost.

On a clean restart Doom reopens a healthy trusted interface. It snapshots a build folder, checks for a new version at startup and keeps its previous working copy. Use a self-contained output folder with no symlinks. If a new version is blank or stuck, Doom restores the built-in interface and shows a one-line notice. The next launch uses the last healthy build and skips the rejected files. A crash or force quit can leave the built-in interface selected.

On macOS a development URL can resume while the same local listener is running. After a server restart, port reassignment or failed ownership check, choose **View → Use Custom Frontend… → Use Last Source** to trust it again. The same one-time approval is needed for addresses saved by versions that only remembered the address. A live server can change its content. The listener check is not authentication of that content.

## Attribution

Adapted from [T3 Code’s DesktopCustomFrontend](https://github.com/pingdotgg/t3code/blob/main/apps/desktop/src/app/DesktopCustomFrontend.ts) and [custom frontend guide](https://github.com/pingdotgg/t3code/blob/main/docs/user/custom-frontends.md).

```text
MIT License

Copyright (c) 2026 T3 Tools Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
