// Battles no player is part of (src/autosolve.ts): worked out in numbers, far quicker, with about the result of the same
// battle fought live; live while a hero or a strategy camera is there; a wall between the sides is not fought through.
// Needs a private server: PORT=<free port> COLONY_TEST_HOOKS=1 COLONY_SAVE_DIR=<scratch dir> (npm test does that).
import WebSocket from "ws";
import assert from "node:assert/strict";

const TILE = 32, RUNS = Number(process.env.RUNS ?? 6), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ws = new WebSocket(`ws://localhost:${process.env.PORT ?? 8080}`), hooks = new Map(), events = [];
let welcome, snap = {};
ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") welcome = m;
  else if (m.type === "snapshot") snap = { ...snap, ...m };
  else if (m.type === "event") events.push(m.text);
  else if (m.type === "testHookResult") hooks.get(m.op)?.shift()?.(m);
});
const send = (m) => ws.send(JSON.stringify(m));
const hook = (op, args = {}) => new Promise((ok) => { if (!hooks.has(op)) hooks.set(op, []); hooks.get(op).push(ok); send({ type: "testHook", op, ...args }); });
await new Promise((r) => ws.on("open", r));
while (!welcome || !snap.players) await sleep(20);
send({ type: "pause", paused: true });
await hook("setRaids", { enabled: false });
await hook("setCycleTick", { tick: 0 });
const W = welcome.worldTilesX, px = (t) => (t + 0.5) * TILE, field = { x: 40, y: 40 };
await Promise.all(Array.from({ length: 44 * 44 }, (_, i) => hook("setTileRaw", { tx: field.x - 22 + (i % 44), ty: field.y - 22 + Math.floor(i / 44), tile: 0 })));
const away = () => hook("teleportPlayer", { x: px(W - 20), y: px(W - 20) });
const near = () => hook("teleportPlayer", { x: px(field.x + 25), y: px(field.y) });
await away();
await hook("ignorePlayers", { value: true });

const row = (i, n) => { const w = n > 30 ? 25 : 10; return { dx: (i % w) - Math.min(n, w) / 2, dy: Math.floor(i / w) }; };
let mine = [], theirs = [];
async function armies(men, foes, gap = 6) {
  mine = []; theirs = [];
  let i = 0;
  const n = men.reduce((s, [, k]) => s + k, 0), m = foes.reduce((s, [, k]) => s + k, 0);
  for (const [kind, k, level = 3, gear = 1] of men) for (let j = 0; j < k; j++, i++) { const r = row(i, n); mine.push((await hook("spawnSoldier", { kind, x: px(field.x + r.dx), y: px(field.y + gap / 2 + r.dy), level, gear, stance: "aggressive" })).id); }
  i = 0;
  for (const [kind, k] of foes) for (let j = 0; j < k; j++, i++) { const r = row(i, m); theirs.push((await hook("spawnMob", { kind, tx: Math.floor(field.x + r.dx), ty: Math.floor(field.y - gap / 2 - r.dy) })).id); }
}
const look = async () => {
  const b = await hook("bodyState"), up = (l, ids) => l.filter((u) => ids.includes(u.id) && u.hp > 0);
  return { men: up(b.colonists, mine), foes: up(b.mobs, theirs) };
};
async function sweep() {
  for (const m of (await look()).foes) await hook("damageMob", { mobId: m.id, amount: 1e6 });
  for (const c of (await look()).men) await hook("damageColonist", { id: c.id, amount: 1e6 });
  await hook("fastForward", { ticks: 5 });
}
// Fought to the end (or 100 s): the share of each side's health left and how long it took.
async function fight(on, men, foes) {
  await hook("autosolve", { on });
  await armies(men, foes);
  const full = await look(), start = { men: full.men.reduce((s, u) => s + u.hp, 0), foes: full.foes.reduce((s, u) => s + u.hp, 0) }, wall = performance.now();
  let r, t = 0;
  do { await hook("fastForward", { ticks: 20 }); t++; r = await look(); } while (r.men.length && r.foes.length && t < 100);
  const hp = (l) => l.reduce((s, u) => s + u.hp, 0), out = { men: hp(r.men) / start.men, foes: hp(r.foes) / start.foes, s: t, ms: performance.now() - wall };
  await sweep();
  return out;
}
const mean = (l, k) => l.reduce((s, r) => s + r[k], 0) / l.length;
let off = 0;
for (const [name, men, foes] of [
  ["even", [["militia", 10, 1, 0]], [["armoredOrc", 7]]],
  ["knights, fewer", [["knight", 6, 1, 0]], [["armoredOrc", 14]]],
  ["with archers", [["militia", 6, 1, 0], ["archer", 6, 1, 0]], [["armoredOrc", 6], ["banditArcher", 6]]],
  ["veterans", [["knight", 8, 6, 2]], [["armoredOrc", 8]]],
  ["close win", [["knight", 10, 3, 1], ["archer", 6, 3, 1]], [["armoredOrc", 9]]],
  ["ogres", [["knight", 10, 1, 0]], [["ogre", 4]]],
  ["outnumbered", [["militia", 6, 1, 0]], [["armoredOrc", 10]]],
  ["large", [["militia", 30, 1, 0]], [["armoredOrc", 24]]],
]) {
  const live = [], auto = [];
  for (let i = 0; i < RUNS; i++) { live.push(await fight(false, men, foes)); auto.push(await fight(true, men, foes)); }
  if (process.env.MEASURE) console.log("       " + ["live", "auto"].map((k, i) => `${k}: ${[live, auto][i].map((r) => `${Math.round(r.men * 100)}/${Math.round(r.foes * 100)} ${r.s}s`).join(", ")}`).join("\n       "));
  const show = (l) => `${Math.round(mean(l, "men") * 100)}% of ours, ${Math.round(mean(l, "foes") * 100)}% of theirs (health) left after ${mean(l, "s").toFixed(0)} s`;
  console.log(`     ${name}: live ${show(live)}; worked out ${show(auto)}`);
  const d = Math.abs(mean(live, "men") - mean(live, "foes") - (mean(auto, "men") - mean(auto, "foes")));
  off = Math.max(off, d);
  if (!process.env.MEASURE) {
    assert.ok(d < 0.4, `${name}: about the same result (${d.toFixed(2)} apart)`);
    // (The usual fight: now and then a routed man and a last enemy keep apart till the time is up, live or not.)
    const usual = (l) => l.map((r) => r.s).sort((a, b) => a - b)[l.length >> 1];
    assert.ok(usual(auto) < usual(live), `${name}: over sooner`);
  }
}
console.log(`PASS worked out about as it goes live (at most ${off.toFixed(2)} apart)`);

if (process.env.MEASURE) for (const n of [40, 100]) for (const on of [false, true]) {
  const r = await fight(on, [["knight", n, 3, 1]], [["armoredOrc", n]]);
  console.log(`     ${n} against ${n}, ${on ? "worked out" : "live"}: ${Math.round(r.ms)} ms of computing for the battle (${r.s} s)`);
}

// ---- live while someone is there ----
await hook("autosolve", { on: true });
events.length = 0;
await armies([["knight", 10, 1, 0]], [["ogre", 4]]);
for (let i = 0; i < 5 && !(await hook("autosolve")).fights.length; i++) await hook("fastForward", { ticks: 20 });
assert.equal((await hook("autosolve")).fights.length, 1, "nobody there: worked out");
await near();
await hook("fastForward", { ticks: 20 });
assert.equal((await hook("autosolve")).fights.length, 0, "the hero comes: live");
await away();
send({ type: "setView", x: field.x, y: field.y, halfW: 20, halfH: 12, strategy: true });
await sleep(150);
await sweep();
await armies([["knight", 10, 1, 0]], [["ogre", 4]]);
await hook("fastForward", { ticks: 40 });
assert.equal((await hook("autosolve")).fights.length, 0, "the strategy camera is on it: live");
send({ type: "setView", x: 0, y: 0, halfW: 1, halfH: 1, strategy: false });
await sleep(50);
await hook("fastForward", { ticks: 400 });
assert.ok(events.some((t) => /out of your sight: \d+ soldiers/.test(t)), `and we are told how it went: ${events.slice(-5).join(" | ")}`);
await sweep();
console.log("PASS live while the hero or the camera is there, a word on the result otherwise");

// ---- a wall between them ----
await Promise.all(Array.from({ length: 44 }, (_, i) => hook("setTileRaw", { tx: field.x - 22 + i, ty: field.y, tile: Number(process.env.WALL_TILE ?? 2) })));
await armies([["militia", 5]], [["banditClubman", 5]], 4);
await hook("fastForward", { ticks: 60 });
const b = await hook("autosolve");
assert.equal(b.fights.length, 0, "no blows through a wall");
console.log("PASS nobody fights through a wall");
await sweep();
ws.close();
process.exit(0);
