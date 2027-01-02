// The painted hero moves and the falls of the dead: every drawing loads, and the game plays them where they belong.
//   SWORN_DIST=<built client> node client/hero-moves-smoke.mjs [--port N] [--out DIR]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";
const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(arg("out", "hero-moves-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32560")), width: 1000, height: 700, shotDir: OUT });
const { page, hook, check } = g, px = (t) => (t + 0.5) * 32;
const clip = { x: 340, y: 220, width: 320, height: 240 };
const burst = async (name, n) => { for (let i = 0; i < n; i++) await page.screenshot({ path: path.join(OUT, `moves-${name}-${i}.png`), clip }); };
try {
  await hook("setRaids", { enabled: false });
  const tc = (await hook("constructionState")).townCenters[0], me = { x: tc.x + 4, y: tc.y + 9 };
  for (let y = -6; y <= 6; y++) await Promise.all(Array.from({ length: 19 }, (_, i) => hook("setTileRaw", { tx: me.x - 9 + i, ty: me.y + y, tile: 0 })));
  await hook("teleportPlayer", { x: px(me.x), y: px(me.y) });
  await sleep(1200);
  const art = await page.evaluate(async () => {
    const names = { fall: 5, rise: 4, dodge: 5, kick: 4, cast: 6, build: 6, gather: 5 }, bad = [];
    await Promise.all([0, 1, 2, 3].flatMap((t) => Object.entries(names).flatMap(([n, c]) => Array.from({ length: c }, async (_, i) => {
      const im = new Image(); im.src = `/hero-sprites/extra/t${t}-${n}${i}.png`;
      try { await im.decode(); if (im.width !== 320 || im.height !== 256) bad.push(im.src); } catch { bad.push(im.src); }
    }))));
    return bad;
  });
  check(art.length === 0, `all 140 hero move drawings load (${art.slice(0, 3)})`);
  await page.mouse.move(700, 350);
  await page.keyboard.press("Space"); await burst("dodge", 4);
  const wolf = await hook("spawnMob", { kind: "goblin", tx: me.x + 2, ty: me.y });
  await sleep(700); await burst("foe", 1);
  await page.evaluate(() => { window.__falls = []; const J = JSON.parse; JSON.parse = function (...a) { const r = J.apply(this, a); if (r?.falls?.length) window.__falls.push(...r.falls); return r; }; });
  await hook("damageMob", { mobId: wolf.id, amount: 1e6 }); await burst("death", 5); await sleep(900); await burst("body", 1);
  const falls = await page.evaluate(() => window.__falls);
  check(falls.includes("m:" + wolf.id), `the server says who fell (${falls})`);
  await sleep(4500); await burst("gone", 1);
} catch (e) { check(false, `stopped early: ${e.message.split("\n")[0]}`); }
await g.finish();
