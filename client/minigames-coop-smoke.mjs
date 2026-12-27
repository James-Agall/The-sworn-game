#!/usr/bin/env node
// Phase 7b with Q7.9: two browsers in one town; the host plays a mini game and the world runs on for both. Then alone again
// (the friend leaves in the middle of a round): that round's world goes on too, and the next one makes it wait.
//   SWORN_DIST=<build> node node_modules/tsx/dist/cli.mjs client/minigames-coop-smoke.mjs <port> <shot dir>
import { TileType as T } from "../shared/src/protocol.ts";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const port = Number(process.argv[2]), shotDir = process.argv[3];
process.env.SWORN_MODE = "colony";
process.env.SWORN_FRIENDS_PORT = String(port + 2);
process.env.SWORN_WORLD_SIZE ??= "256";
const g = await startBrowserGame({ port, width: 1280, height: 720, shotDir });
const { page: host, hook, check } = g;
const listen = (p) => p.evaluate(() => { window.__mini = []; window.__ws.addEventListener("message", (e) => {
  if (typeof e.data !== "string") return;
  const c = /"cycleProgress":([\d.e-]+)/.exec(e.data); if (c) window.__clock = Number(c[1]);
  if (e.data.includes('"miniGame"')) { const m = JSON.parse(e.data); if (m.type === "miniGame") window.__mini.push(m); }
}); });
const clock = async (p, ms = 1500) => { const a = await p.evaluate(() => window.__clock); await sleep(ms); return (await p.evaluate(() => window.__clock)) - a; };
const send = (p, m) => p.evaluate((x) => window.__ws.send(JSON.stringify(x)), m);
const url = `http://127.0.0.1:${port}/friends`, friends = () => host.evaluate(async (u) => (await fetch(u)).json(), url);
try {
  await listen(host);
  await hook("setRaids", { enabled: false });
  await host.locator("#set-friends").evaluate((b) => { b.disabled = false; b.click(); });
  let open = null;
  for (let i = 0; i < 40 && !open?.open; i++) { await sleep(250); open = await friends(); }
  const friend = await (await host.context().browser().newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await friend.addInitScript(() => { const N = window.WebSocket; window.WebSocket = class extends N { constructor(...a) { super(...a); window.__ws = this; } }; });
  await friend.goto(`http://127.0.0.1:${port + 1}/`);
  await friend.locator("#menu-join").click();
  await friend.locator("#menu-match-address").fill(open.addresses[0]);
  await friend.locator("#menu-match-password").fill(open.password);
  await friend.locator("#menu-match-refresh").click();
  await friend.waitForFunction(() => !document.getElementById("menu-join-go").disabled, null, { timeout: 10000 });
  await friend.locator("#menu-join-go").click();
  await friend.waitForFunction(() => window.__ws?.readyState === 1, null, { timeout: 60000 });
  await sleep(5000);
  await listen(friend);
  const tc = (await hook("constructionState", {})).townCenters[0];
  // (a bit of clear ground for the range, whatever stands there)
  const x = tc.x + 6, y = tc.y + 6;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) await send(host, { type: "testHook", op: "setTileRaw", tx: x + dx, ty: y + dy, tile: T.Empty });
  await send(host, { type: "testHook", op: "setTileRaw", tx: x, ty: y, tile: T.ArcherPost });
  await hook("teleportPlayer", { x: (x + 0.5) * 32, y: (y + 2.2) * 32 });
  await sleep(1200);
  const start = async () => {
    await host.evaluate(() => { window.__mini = []; });
    await send(host, { type: "miniGame", op: "open", tx: x, ty: y });
    await host.waitForSelector("#mini-game .mini-main:enabled", { timeout: 5000 }).catch(async () => { throw new Error(`no offer: ${JSON.stringify(await host.evaluate(() => window.__mini))} ${JSON.stringify(await hook("constructionState", {})).slice(0, 300)}`); });
    await host.locator("#mini-game .mini-main").click();
    await host.waitForSelector("#mini-game canvas", { timeout: 5000 });
    await sleep(600);
    return host.evaluate(() => ({ paused: window.__mini.findLast((m) => m.op === "round")?.paused, text: document.querySelector("#mini-game").innerText }));
  };
  const two = await start();
  check(two.paused === false && !/world waits/.test(two.text), "two players: the round does not say the world waits");
  const [a, b] = await Promise.all([clock(host), clock(friend)]);
  check(a !== 0 && b !== 0, `two players: the day's clock runs on for both (${a}, ${b})`);
  await g.shot("mini-coop.png");
  await host.getByRole("button", { name: "Finish now" }).click();
  await sleep(900);
  check(await host.evaluate(() => window.__mini.some((m) => m.op === "result" || m.op === "refused")), "the round is settled");
  await host.keyboard.press("Escape");
  await start();
  await friend.close();
  await sleep(1500);
  check((await clock(host)) !== 0, "the friend leaves in the middle of a round: the world still goes on");
  await host.keyboard.press("Escape");
  await sleep(400);
  check((await start()).paused === true && (await clock(host)) === 0, "alone again: the next round makes the world wait");
} catch (e) { check(false, String(e).slice(0, 400)); }
await g.finish();
