# Use a custom desktop frontend

You can try a different interface in the main desktop window while agents keep running. Save drafts first. The switch reloads the window and can discard unsaved UI state.

**Only trust a frontend you control.** It gets the same `window.api` bridge as the built-in interface. It can read conversations and files, run commands and access remote hosts. Trust includes future edits, scripts the page loads and any process that serves the approved origin. Use a dedicated port and restore the bundled frontend before reusing it.

1. Start a compatible renderer and copy its root URL, such as `http://127.0.0.1:5173/`. HTTP and HTTPS on `localhost`, `127.0.0.1` and `[::1]` are supported. For remote development, forward the port to loopback. Alternatively, build the renderer and locate the folder containing `index.html` (normally `out/renderer`). Use relative asset paths in a file build.
2. Choose **View → Use Custom Frontend…**. Press Alt to reveal the menu on Windows or Linux. Choose **Paste URL** or **Choose Folder…**.
3. Check the exact address or resolved folder. Choose **Trust and Use** to switch and save your choice on this device. Cancel leaves the running window unchanged.

Use a renderer built against the same desktop version. The app supplies the preload and desktop services. Other windows, mobile clients and remote hosts keep their own interfaces.

## Recovery

**View → Restore Bundled Frontend** clears the saved choice and reloads the main window, even if the page is blank. The menu belongs to the desktop app.

At startup the app silently falls back to the bundled interface if the server is offline, the build is missing or the folder now resolves elsewhere. The saved choice remains available on the next launch. To retry sooner, choose the source again. To forget it, use Restore.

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
