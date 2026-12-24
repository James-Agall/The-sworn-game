// Q4.4: losing the home town does not end the game. On the runner's own server (COLONY_TEST_HOOKS=1, builders really
// build): the last Town Center is destroyed; the hero lives, days pass, the soldiers and stores that were left stay the
// clan's and go on following; a new Town Center can be founded far off at once, paid from those stores, and is a
// working town. The hero's death with nobody left to carry on still ends the game.
import WebSocket from "ws";

const PORT = process.env.PORT ?? 8080;
let fails = 0;
const result = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TILE = 32, TOWN_CENTER = 12;

const c = { ws: new WebSocket(`ws://localhost:${PORT}`), welcome: null, snap: null, tiles: [], events: [], hooks: new Map() };
c.ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") (c.welcome = m), (c.tiles = [...m.tiles]);
  else if (m.type === "snapshot") c.snap = m;
  else if (m.type === "tileUpdate") c.tiles[m.tileY * c.welcome.worldTilesX + m.tileX] = m.tile;
  else if (m.type === "event") c.events.push(m.text);
  else if (m.type === "testHookResult") c.hooks.set(m.op, m);
});
const send = (m) => c.ws.send(JSON.stringify(m));
const hook = async (op, args = {}) => {
  c.hooks.delete(op);
  send({ type: "testHook", op, ...args });
  for (let i = 0; i < 1500 && !c.hooks.has(op); i++) await sleep(10);
  if (!c.hooks.has(op)) throw new Error(`no answer to ${op}`);
  return c.hooks.get(op);
};
const fresh = async () => { for (let k = 0; k < 2; k++) { const b = c.snap; while (c.snap === b) await sleep(10); } return c.snap; };
const me = () => c.snap.players.find((p) => p.id === c.welcome.id);

await new Promise((r) => c.ws.on("open", r));
while (!c.welcome || !c.snap) await sleep(20);
await hook("setRaids", { enabled: false });
await hook("setStock", { stock: { wood: 2000, rock: 2000, iron: 500, tools: 100, grain: 900, gold: 700 } });
const W = c.welcome.worldTilesX, old = c.snap.townCenters[0];
const men = [];
for (let i = 0; i < 6; i++) men.push((await hook("spawnSoldier", { kind: "militia", x: me().x + (i - 3) * 20, y: me().y + 40 })).id);
send({ type: "follow", unitIds: men, on: true });
await fresh();
await hook("setGoalIndex", { index: 5 });
const stock0 = await fresh();

// ---- The town falls ----
await hook("damageTownCenter", { tx: old.x, ty: old.y, amount: 1e9 });
let snap = await fresh();
result(snap.townCenters.length === 0, "the last Town Center is destroyed");
result(!me().dead && me().hp > 0, "the hero carries on");
result(c.events.some((t) => /last Town Center has been destroyed/.test(t) && /found a new/i.test(t)), `the notice says what to do: ${c.events.find((t) => /last Town Center/.test(t))}`);
const tick0 = (await hook("fastForward", { ticks: 3000 })).tick;
snap = await fresh();
result(!me().dead && snap.townCenters.length === 0, `150 s later the game goes on (${tick0 ?? "ok"})`);
const alive = () => c.snap.colonists.filter((x) => men.includes(x.id));
result(alive().length === 6 && alive().every((x) => x.follow === c.welcome.id), `the 6 soldiers still follow the hero (${alive().length})`);
const stock1 = snap;
result(stock1.wood >= stock0.wood && stock1.gold > 0, `the stores that were left are still the hero's (wood ${stock0.wood} -> ${stock1.wood}, gold ${stock0.gold} -> ${stock1.gold})`);

// ---- A new town, far off ----
let placed = null;
const spots = [];
for (let y = 5; y < c.welcome.worldTilesY - 5; y += 2) for (let x = 5; x < W - 5; x += 2) {
  let open = Math.hypot(x - old.x, y - old.y) > 20;
  for (let dy = -2; dy <= 2 && open; dy++) for (let dx = -2; dx <= 2; dx++) if (c.tiles[(y + dy) * W + x + dx] !== 0) { open = false; break; }
  if (open) spots.push({ x, y });
}
for (const s of spots.slice(0, 60)) {
  await hook("teleportPlayer", { x: (s.x + 1.5) * TILE, y: (s.y + 0.5) * TILE });
  send({ type: "setTile", tileX: s.x, tileY: s.y, tile: TOWN_CENTER });
  await fresh();
  if (c.tiles[s.y * W + s.x] === TOWN_CENTER) { placed = s; break; }
}
snap = await fresh();
result(placed && snap.townCenters.length === 1, `a new Town Center stands at once ${JSON.stringify(placed)}, ${placed && Math.hypot(placed.x - old.x, placed.y - old.y).toFixed(0)} tiles from the ruins`);
const stock2 = snap;
result(stock2.wood < stock1.wood, `paid from the stores (wood ${stock1.wood} -> ${stock2.wood})`);
await hook("fastForward", { ticks: 400 });
snap = await fresh();
result(snap.colonists.some((x) => x.kind === "builder"), "it has a builder: the town works");
result(alive().length === 6, "the soldiers are still there");

const goal1 = (await hook("goalState")).goalIndex;
result(goal1 >= 5, `the goal track keeps its place (${goal1})`);

// ---- Lost again: this time a camp from the pack (Found a camp), with no stores needed ----
await hook("damageTownCenter", { tx: placed.x, ty: placed.y, amount: 1e9 });
await hook("heroLife", { pack: { wood: 30, rock: 20 } });
await hook("heroLife", { action: "foundCamp" });
snap = await fresh();
result(snap.townCenters.length === 1, "lost again: Found a camp raises a Town Center beside the hero");
const goal2 = (await hook("goalState")).goalIndex;
result(goal2 >= goal1, `and does not start the goals (and their rewards) over (${goal1} -> ${goal2})`);

// ---- The hero's death ----
await hook("damageTownCenter", { tx: snap.townCenters[0].x, ty: snap.townCenters[0].y, amount: 1e9 });
for (const kind of new Set(c.snap.colonists.map((x) => x.kind))) await hook("killColonists", { kind });
await fresh();
await hook("damagePlayer", { amount: 1e6 });
snap = await fresh();
result(me().dead && !(me().heirs ?? []).length, "the hero dies with nobody left: dead, no heir to choose (the game-over screen)");
c.ws.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
