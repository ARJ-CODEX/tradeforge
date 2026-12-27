/* TradeForge — Electron desktop shell.
   Loads only the bundled local web app. External navigation is denied by
   default; a small HTTPS allowlist may open in the user's browser. */

const { app, BrowserWindow, Menu, session, shell } = require("electron");
const path = require("path");
const { pathToFileURL } = require("url");

const EXTERNAL_ALLOWLIST = new Map([
  ["github.com", ["/ARJ-CODEX", "/ARJ-CODEX/tradeforge"]],
  ["arj-codex.github.io", ["/tradeforge", "/tradeforge/"]],
  ["arj-apps.pages.dev", ["/"]],
  ["arj-donate.pages.dev", ["/"]],
]);

function isAllowedExternal(urlValue) {
  try {
    const url = new URL(urlValue);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const paths = EXTERNAL_ALLOWLIST.get(url.hostname);
    return Boolean(paths?.some((prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`)));
  } catch {
    return false;
  }
}

function createWindow() {
  const webDir = app.isPackaged
    ? path.join(process.resourcesPath, "web")
    : path.join(__dirname, "..");
  const indexPath = path.join(webDir, "index.html");
  const indexUrl = pathToFileURL(indexPath).href;
  const iconPath = app.isPackaged
    ? path.join(webDir, "icon.png")
    : path.join(__dirname, "build", "icon.png");

  const win = new BrowserWindow({
    title: "TradeForge — Trading Journal & Risk Guard",
    width: 1100,
    height: 800,
    minWidth: 480,
    minHeight: 600,
    backgroundColor: "#0B0B0F",
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternal(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    const target = new URL(url);
    const allowedLocal =
      target.protocol === "file:" &&
      target.pathname === new URL(indexUrl).pathname;
    if (!allowedLocal) {
      event.preventDefault();
      if (isAllowedExternal(url)) void shell.openExternal(url);
    }
  });
  win.webContents.on("will-attach-webview", (event) => event.preventDefault());


  /* Back law (2026-12-17): closing the window asks Stay/Exit in-app first,
     with a warning when unsaved work or a running operation would be lost. */
  {
    const w = win;
    let allowClose = false, exitPromptOpen = false;
    w.on("close", (event) => {
      if (allowClose) return;
      event.preventDefault();
      if (exitPromptOpen) return;
      exitPromptOpen = true;
      w.webContents.executeJavaScript(
        "window.__arjRequestExit ? window.__arjRequestExit() : true")
        .then((ok) => {
          exitPromptOpen = false;
          if (ok) { allowClose = true; if (!w.isDestroyed()) w.close(); }
        })
        .catch(() => {
          exitPromptOpen = false; allowClose = true;
          if (!w.isDestroyed()) w.close();
        });
    });
    w.webContents.on("will-prevent-unload", (event) => {
      if (allowClose) event.preventDefault();
    });
  }

  void win.loadFile(indexPath);
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  Menu.setApplicationMenu(null);
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
