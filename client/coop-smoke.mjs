// Q7.9: two players in two browsers for MINUTES (default 2; the queue asks for 30) in one mode: COOP=shared (one town) or
// COOP=separate (the friend founds a town). The host opens the match in Settings, the friend joins by address and password
// from the menu; then both walk, fight, build, till, talk and open their panels. Fails on a page error, a server error, a
// dropped connection or a stalled world. `SWORN_DIST=<build> COOP=shared MINUTES=30 node client/coop-smoke.mjs <port> <shot dir>`
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const port = Number(process.argv[2]), shotDir = process.argv[3];
const shared = (process.env.COOP ?? "shared") !== "separate", minutes = Number(process.env.MINUTES ?? 2);
if (!port || !shotDir) { console.error("usage: node client/coop-smoke.mjs <port> <shot dir>"); process.exit(1); }
process.env.SWORN_MODE = "colony";
process.env.SWORN_FRIENDS_PORT = String(port + 2);
process.env.SWORN_WORLD_SIZE ??= "256";
const g = await startBrowserGame({ port, width: 1280, height: 720, shotDir });
const host = g.page;
const errors = [];
host.on("pageerror", (e) => errors.push(`host: ${e.message}`));

// The host opens it with the button in Settings.
const status = await host.evaluate(async (u) => (await fetch(u)).json(), `http://127.0.0.1:${port}/friends`);
g.check(status.open === false, "closed to begin with");
await host.locator("#set-friends").evaluate((b) => { b.disabled = false; b.click(); });
let open = null;
for (let i = 0; i < 40 && !open?.open; i++) { await sleep(250); open = await host.evaluate(async (u) => (await fetch(u)).json(), `http://127.0.0.1:${port}/friends`); }
g.check(open?.open && open.addresses.length > 0, `the Open button opens it: ${open?.addresses.join(", ")}`);

const context = await host.context().browser().newContext({ viewport: { width: 1280, height: 720 } });
const friend = await context.newPage();
friend.on("pageerror", (e) => errors.push(`friend: ${e.message}`));
await friend.addInitScript(() => {
  const Native = window.WebSocket;
  window.WebSocket = class extends Native { constructor(...a) { super(...a); window.__ws = this; window.__opened = (window.__opened ?? 0) + 1; } };
});
await friend.goto(`http://127.0.0.1:${port + 1}/`);
await friend.locator("#menu-join").click();
await friend.locator("#menu-match-address").fill(open.addresses[0]);
await friend.locator("#menu-match-password").fill(open.password);
if (!shared) await friend.locator('#set-clan button[data-clan="new"]').click();
await friend.locator("#menu-match-refresh").click();
await friend.waitForFunction(() => !document.getElementById("menu-join-go").disabled, null, { timeout: 10000 });
await friend.locator("#menu-join-go").click();
await friend.waitForFunction(() => window.__ws?.readyState === 1, null, { timeout: 60000 });
await sleep(8000);

const count = async (p) => p.evaluate(() => {
  if (!window.__counted) {
    window.__counted = { n: 0, last: performance.now(), worst: 0 };
    window.__ws.addEventListener("message", () => { const c = window.__counted, t = performance.now(); c.worst = Math.max(c.worst, t - c.last); c.last = t; c.n++; });
  }
  return { ...window.__counted, state: window.__ws.readyState, opened: window.__opened ?? 1 };
});
await count(host); await count(friend);
const match = await host.evaluate(async (u) => (await fetch(u)).json(), `http://127.0.0.1:${port}/match`);
g.check(match.players === 2 && (shared ? match.clans.length === 1 : match.clans.length === 2), `two players, ${match.clans.map((c) => `${c.name} ${c.players}`).join(" and ")}`);
await g.shot(`coop-${shared ? "shared" : "separate"}-host.png`);
await friend.screenshot({ path: `${shotDir}/coop-${shared ? "shared" : "separate"}-friend.png` });

// Play: keys, clicks and the orders a player gives, picked by a seeded roll.
let seed = shared ? 7 : 11;
const roll = (n) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
const send = (p, m) => p.evaluate((x) => { if (window.__ws.readyState === 1) window.__ws.send(JSON.stringify(x)); }, m);
async function act(p, who) {
  const pick = roll(12);
  if (pick < 5) { const k = ["KeyW", "KeyA", "KeyS", "KeyD"][roll(4)]; await p.keyboard.down(k); await sleep(500 + roll(1500)); await p.keyboard.up(k); }
  else if (pick === 5) { await p.mouse.move(300 + roll(680), 150 + roll(400)); await p.mouse.down(); await sleep(120); await p.mouse.up(); }
  else if (pick === 6) { await p.keyboard.press(["KeyM", "KeyC", "KeyI", "KeyJ", "KeyK"][roll(5)]); await sleep(700); await p.keyboard.press("Escape"); await sleep(300); await p.evaluate(() => { const b = document.getElementById("menu-resume"); if (b?.offsetParent) b.click(); }); }
  else if (pick === 7) { await p.keyboard.down("KeyE"); await sleep(1200); await p.keyboard.up("KeyE"); }
  else if (pick === 8) { await send(p, { type: "dialogueText", text: "Good day. Any news?" }).catch(() => {}); await sleep(300); }
  else { const at = who.at ?? { x: 0, y: 0 }, x = at.x - 8 + roll(17), y = at.y - 8 + roll(17);
    if (pick === 9) await send(p, { type: "zoneEdit", op: "paint", kind: "growing", crop: "wheat", tiles: [x, y, x + 1, y, x, y + 1, x + 1, y + 1] });
    else if (pick === 10) await send(p, { type: "setTile", tileX: x, tileY: y, tile: [13, 3, 4][roll(3)] });
    else await send(p, { type: "buildingInfo", tileX: x, tileY: y }); }
}
const halls = (await g.hook("constructionState", {})).townCenters ?? [];
const A = { at: halls.find((t) => !t.clan) }, B = { at: halls.find((t) => (t.clan ?? 0) === (shared ? 0 : 1)) };
g.check(A.at && B.at, "each player's town is found");
const end = Date.now() + minutes * 60_000;
let turns = 0, dropped = 0, next = Date.now() + 5 * 60_000;
while (Date.now() < end) {
  await Promise.all([act(host, A).catch((e) => errors.push(`host act: ${e.message.slice(0, 120)}`)), act(friend, B).catch((e) => errors.push(`friend act: ${e.message.slice(0, 120)}`))]);
  turns++;
  if (turns % 20 === 0) for (const p of [host, friend]) if ((await count(p)).state !== 1) dropped++;
  if (Date.now() > next) { next += 5 * 60_000; const c = await count(friend); console.log(`${Math.round((minutes * 60_000 - (end - Date.now())) / 60_000)} min: ${turns} turns each, friend got ${c.n} messages, longest gap ${Math.round(c.worst)} ms, errors ${errors.length}`); }
}
const h = await count(host), f = await count(friend);
await g.shot(`coop-${shared ? "shared" : "separate"}-host-end.png`);
await friend.screenshot({ path: `${shotDir}/coop-${shared ? "shared" : "separate"}-friend-end.png` });
g.check(turns > 0 && dropped === 0 && h.state === 1 && f.state === 1 && f.opened === 1, `${minutes} minutes, ${turns} turns each, nobody dropped`);
g.check(h.n > minutes * 300 && f.n > minutes * 300, `the world kept going: ${h.n} and ${f.n} messages; longest gaps ${Math.round(h.worst)} and ${Math.round(f.worst)} ms`);
g.check(errors.length === 0, `no errors on either side ${[...new Set(errors)].slice(0, 4).join(" | ")}`);
const lines = await host.evaluate(async (u) => (await (await fetch(u)).json()).lines, `http://127.0.0.1:${port}/log`);
const bad = lines.filter((l) => /failed:|TypeError|ReferenceError|RangeError|Unhandled/.test(l));
g.check(bad.length === 0, `no errors in the server's log ${bad.slice(0, 3).join(" | ").slice(0, 400)}`);
await g.finish();
