// Scripted test: soldier levels (2026-12-11): troop-level floor, level 4-10 damage / block bonus, gear capped by level.
import WebSocket from "ws";

const PORT = process.env.PORT;
if (!PORT) throw new Error("PORT not set: run through `npm test -- soldier-levels`");
const T = { Empty: 0, MilitiaPost: 32 };
const TILE = 32;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};

const c = { ws: null, welcome: null, snap: null, W: 0, tiles: [], events: [], hooks: new Map() };
c.ws = new WebSocket(`ws://localhost:${PORT}`);
c.ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "welcome") {
    c.welcome = m;
    c.snap = null;
    c.W = m.worldTilesX;
    c.tiles = [...m.tiles];
  } else if (m.type === "snapshot") c.snap = m;
  else if (m.type === "tileUpdate") c.tiles[m.tileY * c.W + m.tileX] = m.tile;
  else if (m.type === "event") c.events.push(m.text);
  else if (m.type === "testHookResult") c.hooks.set(m.op, m);
});
const send = (m) => c.ws.send(JSON.stringify(m));
const until = async (fn, ms = 5000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(15)) if (fn()) return true;
  return !!fn();
};
const hook = async (op, args = {}) => {
  c.hooks.delete(op);
  send({ type: "testHook", op, ...args });
  await until(() => c.hooks.has(op), 5000);
  return c.hooks.get(op);
};
const ff = (ticks) => hook("fastForward", { ticks });
await until(() => c.welcome && c.snap, 8000);
const me = c.snap.players?.find((p) => p.id === c.welcome.playerId) ?? c.snap.players?.[0];
const x = me.x, y = me.y + 3 * TILE;
await hook("gearPickupConfig", { enabled: false });
await hook("setEquipment", { armour: [0, 0, 0, 0], weapon: [0, 0, 0, 0] }); // without the starting militia gear
// 1. A camp-level-2 soldier starts at level 2 (troop level floor), no bonus.
const s2 = (await hook("spawnSoldier", { kind: "spearman", x, y, level: 2 })).id;
let L = await hook("soldierLevel", { id: s2 });
result(L.level === 2 && L.block === 0, `troop-level-2 spearman starts at level 2 (${JSON.stringify(L)})`);
const base = L.damage;
// 2. Levels 4..10: +5% damage and +3% block per level.
L = await hook("soldierLevel", { id: s2, xp: 320 });
result(L.level === 4 && Math.abs(L.damage / base - 1.05) < 1e-6 && Math.abs(L.block - 0.03) < 1e-9, `level 4: x${(L.damage / base).toFixed(3)} damage, block ${L.block}`);
L = await hook("soldierLevel", { id: s2, xp: 99999 });
result(L.level === 10 && Math.abs(L.damage / base - 1.35) < 1e-6 && Math.abs(L.block - 0.21) < 1e-9, `level 10 cap: x${(L.damage / base).toFixed(3)} damage, block ${L.block}`);
// 3. Gear pickup is capped by level: a level-1 knight takes bronze (T2), not steel; at level 3 he swaps for steel and the bronze goes back.
await hook("killColonists", { kind: "spearman" }); // the level-10 spearman would take the steel
const k = (await hook("spawnSoldier", { kind: "knight", x: x + TILE, y, level: 1 })).id;
await hook("setEquipment", { armour: [0, 1, 0, 1], weapon: [0, 1, 0, 1] });
await hook("gearPickupConfig", { enabled: true });
await ff(61);
L = await hook("soldierLevel", { id: k });
let eq = (await hook("setEquipment", {})).equipment;
result(L.armourTier === 2 && L.weaponTier === 2 && eq.armour.join() === "0,0,0,1", `level-1 knight takes bronze only (${L.armourTier}/${L.weaponTier}, stock ${eq.armour})`);
await hook("soldierLevel", { id: k, xp: 160 });
await ff(61);
L = await hook("soldierLevel", { id: k });
eq = (await hook("setEquipment", {})).equipment;
result(L.level === 3 && L.armourTier === 4 && L.weaponTier === 4 && eq.armour.join() === "0,1,0,0" && eq.weapon.join() === "0,1,0,0", `level-3 knight swaps to steel, bronze back (stock ${eq.armour} / ${eq.weapon})`);
await hook("gearPickupConfig", { enabled: false });
await hook("setEquipment", { armour: [0, 0, 0, 0], weapon: [0, 0, 0, 0] }); // without the starting militia gear

c.ws.close();
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
