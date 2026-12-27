// The Sworn Game desktop app (Electron). Runs the game server inside this process on a free loopback port,
// serves the built client on another, and shows it in a game window. Single-player: nothing listens beyond
// 127.0.0.1. Saves, user templates and logs live in the player's userData folder
// (%APPDATA%\The Sworn Game on Windows), never in the install folder.
const { app, BrowserWindow, dialog, shell } = require("electron");
const http = require("node:http");
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const RES = app.isPackaged ? path.join(process.resourcesPath, "app") : path.join(__dirname, "app");
// Developer self-test (selfTest.cjs, play-test.mjs): a data folder of its own, never the player's.
if (process.env.SWORN_SELFTEST_USER) app.setPath("userData", path.resolve(process.env.SWORN_SELFTEST_USER));
const USER = app.getPath("userData");
const SAVES = path.join(USER, "saves");
const TEMPLATES = path.join(USER, "templates");
const LOGS = path.join(USER, "logs");

if (!app.requestSingleInstanceLock()) app.quit();

// Server output goes to logs/server.log (the previous run is kept as server.prev.log) for bug reports.
function setupLog() {
  fs.mkdirSync(LOGS, { recursive: true });
  const file = path.join(LOGS, "server.log");
  if (fs.existsSync(file)) fs.renameSync(file, path.join(LOGS, "server.prev.log"));
  const out = fs.createWriteStream(file, { flags: "a" });
  for (const level of ["log", "info", "warn", "error"]) {
    const orig = console[level].bind(console);
    console[level] = (...args) => {
      out.write(`[${new Date().toISOString()}] ${args.map((a) => (typeof a === "string" ? a : a instanceof Error ? a.stack : JSON.stringify(a))).join(" ")}\n`);
      orig(...args);
    };
  }
}

// The page keeps its settings by its address, port included: the same port each launch, or they are all lost. The one
// used last time is kept in client-port.txt; another is taken (and kept) only when something else holds it.
async function clientPortKept() {
  const file = path.join(USER, "client-port.txt");
  let port = 0;
  try { port = Number(fs.readFileSync(file, "utf8")) || 0; } catch { /* first launch */ }
  if (port > 1023 && port < 65536 && await freePort(port).catch(() => 0)) return port;
  port = await freePort();
  try { fs.writeFileSync(file, String(port)); } catch (err) { console.warn("client port not kept", err); }
  return port;
}
function freePort(wanted = 0) {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on("error", reject);
    s.listen(wanted, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".ico": "image/x-icon", ".wasm": "application/wasm",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".ogg": "audio/ogg",
  ".wav": "audio/wav", ".txt": "text/plain; charset=utf-8",
};
function serveClient(root, port) {
  return new Promise((resolve) => {
    http.createServer((req, res) => {
      let rel;
      try { rel = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { res.writeHead(400).end(); return; }
      let file = path.join(root, rel);
      if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
      try { if (fs.statSync(file).isDirectory()) file = path.join(file, "index.html"); fs.statSync(file); }
      catch { res.writeHead(404).end("Not found"); return; }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" }); // the address stays the same after an update
      fs.createReadStream(file).pipe(res);
    }).listen(port, "127.0.0.1", resolve);
  });
}

// The server's SIGINT handler writes the shutdown autosave, then exits the process (and so the app).
let quitting = false;
function saveAndQuit() {
  if (quitting) return;
  quitting = true;
  setTimeout(() => app.exit(0), 8000).unref(); // never hang on quit
  process.emit("SIGINT");
}

async function start() {
  setupLog();
  const serverPort = await freePort();
  const clientPort = await clientPortKept();
  Object.assign(process.env, {
    PORT: String(serverPort),
    COLONY_HOST: "127.0.0.1",
    COLONY_SAVE_DIR: SAVES,
    COLONY_CAMP_USER_DIR: path.join(TEMPLATES, "camps"),
    COLONY_BUILDING_USER_DIR: path.join(TEMPLATES, "buildings"),
    COLONY_SETTLEMENT_USER_DIR: path.join(TEMPLATES, "settlements"),
    COLONY_SITE_USER_DIR: path.join(TEMPLATES, "sites"),
    COLONY_POI_USER_DIR: path.join(TEMPLATES, "pois"),
    SWORN_MODS_DIR: path.join(USER, "mods"),
    COLONY_CASTLE_RUIN_USER_DIR: path.join(TEMPLATES, "castle-ruins"),
  });
  delete process.env.COLONY_TEST_HOOKS;
  fs.mkdirSync(SAVES, { recursive: true });
  console.log(`The Sworn Game ${app.getVersion()} - server :${serverPort}, client :${clientPort}, saves ${SAVES}`);

  await import(pathToFileURL(path.join(RES, "server", "dist", "server.mjs")).href);
  await serveClient(path.join(RES, "client"), clientPort);

  const selfTestPlay = process.env.SWORN_SELFTEST_USER ? process.env.SWORN_SELFTEST_PLAY : undefined;
  const win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 1024, minHeight: 640,
    title: "The Sworn Game", backgroundColor: "#000000", autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, "build", "icon.ico"),
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true,
      ...(selfTestPlay ? { offscreen: true } : {}) }, // a hidden window draws about once a second, an off-screen one normally
  });
  win.removeMenu();
  win.on("page-title-updated", (e) => e.preventDefault()); // keep "The Sworn Game", not the page's <title>
  // Page warnings / errors go to the same log, so a player's bug report includes them.
  win.webContents.on("console-message", (e) => {
    const level = e.level ?? "";
    if (level === "warning" || level === "error" || level === 2 || level === 3) console.log(`[page:${level}] ${e.message} (${e.sourceId ?? ""}:${e.lineNumber ?? ""})`);
  });
  win.webContents.on("render-process-gone", (_e, d) => console.error(`[page] renderer gone: ${d.reason}`));
  // Developer self-test: SWORN_SELFTEST_SHOT=<png path> renders without ever showing a window, saves a
  // picture of the page after a few seconds, then quits (used to check a build without disturbing the screen).
  const selfTestShot = process.env.SWORN_SELFTEST_SHOT;
  if (selfTestPlay) {
    win.webContents.once("did-finish-load", () => void require("./selfTest.cjs")(win, selfTestPlay, process.env.SWORN_SELFTEST_OUT || path.join(USER, "shots")).finally(saveAndQuit));
  } else if (selfTestShot) {
    win.webContents.setBackgroundThrottling(false);
    win.webContents.once("did-finish-load", () => setTimeout(async () => {
      try { fs.writeFileSync(selfTestShot, (await win.webContents.capturePage()).toPNG()); console.log(`[selftest] saved ${selfTestShot}`); }
      catch (err) { console.error("[selftest] capture failed", err); }
      saveAndQuit();
    }, Number(process.env.SWORN_SELFTEST_DELAY_MS || 8000)));
  } else win.once("ready-to-show", () => { win.maximize(); win.show(); });
  win.webContents.on("before-input-event", (e, input) => {
    if (input.type === "keyDown" && input.key === "F11") { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  // Links open in the player's browser, never inside the game window.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) void shell.openExternal(url); return { action: "deny" }; });
  win.on("close", (e) => { if (!quitting) { e.preventDefault(); saveAndQuit(); } });
  await win.loadURL(`http://127.0.0.1:${clientPort}/?server=${encodeURIComponent(`ws://127.0.0.1:${serverPort}`)}`);
}

app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on("window-all-closed", () => saveAndQuit());
app.whenReady().then(start).catch((err) => {
  console.error("startup failed", err);
  dialog.showErrorBox("The Sworn Game could not start", `${err?.stack || err}\n\nLog: ${path.join(LOGS, "server.log")}`);
  app.exit(1);
});
