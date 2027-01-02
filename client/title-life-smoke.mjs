// The title screen: a living town that follows what the pointer is on, the starts as buttons, pixel lettering, and a
// still picture for people who ask for less motion. Needs no server: the saves are made up here.
//   SWORN_DIST=<built client> node client/title-life-smoke.mjs [--port N] [--out DIR]
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(arg("out", "title-life-shots")), port = Number(arg("port", "32600")), dist = process.env.SWORN_DIST;
if (!dist) throw Error("set SWORN_DIST to a built client");
mkdirSync(OUT, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const web = http.createServer((req, res) => {
  const file = path.join(dist, decodeURIComponent(req.url.split("?")[0]).replace(/^\/$/, "/index.html"));
  if (!file.startsWith(path.resolve(dist)) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream" }); createReadStream(file).pipe(res);
});
await new Promise((r) => web.listen(port, "127.0.0.1", r));
const { chromium } = createRequire(process.env.PW_MODULE_FROM ?? "C:/Users/maxim/projects/auto-loan/package.json")("playwright");
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME ?? path.join(os.homedir(), "AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe") });
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? "PASS" : "FAIL"} ${what}`); }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
async function open(saves, extra = {}) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, ...extra });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => { if (r.status() === 404 && /\/(sprites|fonts)\//.test(r.url())) errors.push("missing " + new URL(r.url()).pathname); });
  await page.route("**/saves", (r) => r.fulfill({ json: { saves }, headers: { "Access-Control-Allow-Origin": "*" } }));
  await page.goto(`http://127.0.0.1:${port}/?server=${encodeURIComponent("ws://127.0.0.1:" + (port + 1))}`); await sleep(1500);
  return page;
}
const scene = (page) => page.evaluate(() => document.getElementById("title-life")?.dataset.scene);
const print = (page) => page.evaluate(() => { const c = document.getElementById("title-life"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 404) h = (h * 31 + d[i]) | 0; return h; });
try {
  const page = await open([]);
  check((await scene(page)) === "town", "no saved game: the title town");
  const a = await print(page); await sleep(500); check(a !== await print(page), "and it moves");
  await page.screenshot({ path: path.join(OUT, "title-town.png") });
  for (const [id, want] of [["menu-join", "join"], ["menu-settings", "settings"], ["menu-guide", "guide"], ["menu-achievements", "achievements"], ["menu-about", "about"], ["menu-exit", "exit"]]) {
    await page.hover("#" + id); await sleep(900); check((await scene(page)) === want, `pointing at ${id}: ${want}`); await page.screenshot({ path: path.join(OUT, `title-${want}.png`) });
  }
  await page.mouse.move(5, 760); await sleep(200); check((await scene(page)) === "town", "pointer away: the town again");
  await page.click("#menu-start");
  const starts = await page.evaluate(() => [...document.querySelectorAll("#menu-starts button")].map((b) => b.dataset.start));
  check(starts.length === await page.evaluate(() => document.getElementById("menu-mode").options.length), `every start is a button (${starts})`);
  for (const s of starts) { await page.hover(`#menu-starts [data-start=${s}]`); await sleep(1700); check((await scene(page)) === s, `pointing at the ${s} start shows it`); await page.screenshot({ path: path.join(OUT, `title-start-${s}.png`) }); }
  await page.click("#menu-starts [data-start=knight]"); await page.mouse.move(5, 760); await sleep(200);
  check((await page.inputValue("#menu-mode")) === "knight" && (await scene(page)) === "knight", "a click picks it, and it stays");
  await page.keyboard.press("ArrowDown"); check((await page.inputValue("#menu-mode")) === "exile", "the arrow keys go through them");
  check(await page.evaluate(() => document.fonts.check('72px "Jacquard 24"')), "the pixel lettering is loaded");
  await page.close();
  const old = await open([{ slot: "autosave-3", autosave: 3, label: "Autosave 3", savedAt: new Date().toISOString(), dayIndex: 22, population: 41, difficulty: "normal" }]);
  check((await scene(old)) === "saved", "a saved game: the town you left"); await sleep(500); await old.screenshot({ path: path.join(OUT, "title-saved-winter.png") }); await old.close();
  const calm = await open([], { reducedMotion: "reduce" }), b = await print(calm); await sleep(500); check(b === await print(calm), "less motion asked for: a still picture"); await calm.close();
  const small = await open([], { viewport: { width: 420, height: 760 } }); await small.screenshot({ path: path.join(OUT, "title-small.png") }); await small.close();
  check(errors.length === 0, `no page errors ${[...new Set(errors)].slice(0, 6).join(" | ")}`);
} catch (e) { check(false, `stopped early: ${e.message.split("\n")[0]}`); }
await browser.close(); web.close(); console.log(bad ? `${bad} FAILED` : "all passed"); process.exit(bad ? 1 : 0);
