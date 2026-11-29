// Scripted test (2026-11-29): a Lumberjack Post regrows trees around itself even when the world is over its tree
// cap (state.MAX_TREES); big maps' forest regions put far more trees down than the cap, and posts used to grow
// nothing at all. Up to LUMBERJACK_TREES_GUARANTEED (6) trees always grow; above that the cap applies again.
// Needs a FRESH private server: `npm test -- lumberjack-regrow`.
import WebSocket from "ws";

const PORT = process.env.PORT ?? 8080;
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T = { Empty: 0, Tree: 2, Lumberjack: 3 };
const ws = new WebSocket(`ws://localhost:${PORT}`);
const hooks = new Map();
let welcome = null;
let tiles = [];
ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") { welcome = m; tiles = [...m.tiles]; }
  else if (m.type === "tileUpdate") tiles[m.tileY * welcome.worldTilesX + m.tileX] = m.tile;
  else if (m.type === "testHookResult") hooks.set(m.op, m);
});
const hook = async (op, args = {}) => {
  hooks.delete(op);
  ws.send(JSON.stringify({ type: "testHook", op, ...args }));
  for (let i = 0; i < 3000 && !hooks.has(op); i++) await sleep(10);
  return hooks.get(op);
};
await new Promise((r) => ws.on("open", r));
for (let i = 0; i < 500 && !welcome; i++) await sleep(10);
const W = welcome.worldTilesX;
const at = (x, y) => tiles[y * W + x];

// A clear 7x7 yard with a post in the middle, the hero far away.
const P = { x: Math.floor(W / 2) + 12, y: Math.floor(W / 2) + 12 };
for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) await hook("setTileRaw", { tx: P.x + dx, ty: P.y + dy, tile: T.Empty });
await hook("setTileRaw", { tx: P.x, ty: P.y, tile: T.Lumberjack });
await hook("teleportPlayer", { x: 2 * 32 + 16, y: 2 * 32 + 16 });
const around = () => {
  let n = 0;
  for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) if (at(P.x + dx, P.y + dy) === T.Tree) n++;
  return n;
};

// 1. The world is "over the cap" (cap 0): the post still grows its guaranteed 6 trees, and no more.
await hook("maxTrees", { value: 0 });
for (let i = 0; i < 12; i++) await hook("fastForward", { ticks: 200 });
await sleep(200);
const capped = around();
result(capped === 6, `over the world cap: ${capped} trees grew around the post (guaranteed 6)`);

// 2. Room under the cap again: it keeps growing past 6.
await hook("maxTrees", { value: 1e9 });
for (let i = 0; i < 6; i++) await hook("fastForward", { ticks: 200 });
await sleep(200);
const free = around();
result(free > 6, `under the cap: ${free} trees around the post`);

console.log(fails === 0 ? "ALL PASS" : `${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
