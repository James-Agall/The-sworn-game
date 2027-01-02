// The town cultures' helmets, shields and cloaks on the hero in the running game: standing, walking, striking and dodging.
//   SWORN_DIST=<built client> node client/culture-gear-smoke.mjs [--port N] [--out DIR]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";
const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(arg("out", "culture-gear-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32580")), width: 1000, height: 700, shotDir: OUT });
const { page, hook, check } = g, px = (t) => (t + 0.5) * 32, clip = { x: 420, y: 270, width: 160, height: 120 };
const take = async (name) => (await page.screenshot({ path: path.join(OUT, `${name}.png`), clip })).toString("base64");
try {
  await hook("setRaids", { enabled: false });
  const tc = (await hook("constructionState")).townCenters[0], me = { x: tc.x + 4, y: tc.y + 9 };
  for (let y = -6; y <= 6; y++) await Promise.all(Array.from({ length: 19 }, (_, i) => hook("setTileRaw", { tx: me.x - 9 + i, ty: me.y + y, tile: 0 })));
  const seen = new Set();
  for (const [culture, tier] of [["hearthmoor", 1], ["riverwatch", 2], ["ironhold", 3]]) {
    await hook("teleportPlayer", { x: px(me.x), y: px(me.y) });
    const r = await hook("wearCulture", { culture, tier });
    check(r.worn.every(Boolean), `${culture}: ${r.worn.join(", ")}`);
    await sleep(3000); seen.add(await take(`${culture}-stand`));
    await page.keyboard.down("d"); await sleep(450); await take(`${culture}-walk`); await page.keyboard.up("d"); await sleep(300);
    await page.mouse.move(700, 350); await page.mouse.down(); await page.mouse.up(); await sleep(160); await take(`${culture}-strike`); await sleep(700);
    await page.keyboard.press("Space"); await sleep(60); await take(`${culture}-dodge1`); await take(`${culture}-dodge2`); await sleep(900);
  }
  check(seen.size === 3, "each culture looks different");
} catch (e) { check(false, `stopped early: ${e.message.split("\n")[0]}`); }
await g.finish();
