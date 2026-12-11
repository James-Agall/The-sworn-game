// Scripted test: crafting plan step 3, four gear tiers (1 wooden spear / leather, 2 bronze, 3 iron, 4 steel).
// - the tier multipliers (+10/20/40/70% damage, -10/15/30/45% damage taken);
// - the hero carves a wooden spear at a Carpenter's Shop and sews leather armour (hides) at a Tailor Shop: both go
//   into the armoury stock as tier 1, and the recipes sit in the crafting window's "arms" group;
// - basic militia take tier 2 first, then tier 1; disbanding hands back exactly those;
// - an old-format save (3 tiers, no `gearTiers`) loads shifted up one (stock, worn, in training), and saving and
//   loading again does not shift a second time.
// Needs a private server with test hooks: `npm test -- gear-tiers` (the runner boots one and sets PORT / COLONY_SAVE_DIR).
import WebSocket from "ws";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const PORT = process.env.PORT;
const SAVE_DIR = process.env.COLONY_SAVE_DIR;
if (!PORT || !SAVE_DIR) throw new Error("PORT / COLONY_SAVE_DIR not set: run through `npm test -- gear-tiers`");
const T = { Empty: 0, KnightPost: 5, TailorShop: 25, MilitiaPost: 32, CarpentersShop: 191 };
const TILE = 32;
const px = (t) => t * TILE + 16;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const result = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};

const c = { ws: null, welcome: null, snap: null, W: 0, tiles: [], events: [], hooks: new Map(), saves: [] };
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
  else if (m.type === "saveResult") c.saves.push(m);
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
const place = async (x, y, tile) => {
  await hook("teleportPlayer", { x: (x - 1) * TILE + TILE / 2, y: (y - 1) * TILE + TILE / 2 });
  send({ type: "setTile", tileX: x, tileY: y, tile });
  await until(() => c.tiles[y * c.W + x] === tile, 1500);
};
const stock = async () => (await hook("setEquipment", {})).equipment;
const items = async () => (await hook("progression")).items;
const count = (it, id) => (Array.isArray(it[id]) ? it[id].reduce((a, b) => a + b, 0) : it[id] ?? 0);
const life = (args = {}) => hook("heroLife", args);
const trainees = (ps) => ps.persons.filter((p) => p.training);
const saveLoad = async (slot, edit) => {
  const n = c.saves.length;
  send({ type: "saveGame", slot });
  await until(() => c.saves.length > n, 10000);
  if (edit) {
    const file = path.join(SAVE_DIR, `${slot}.json`);
    const save = JSON.parse(readFileSync(file, "utf8"));
    edit(save.state);
    writeFileSync(file, JSON.stringify(save));
  }
  send({ type: "loadGame", slot });
  await until(() => c.saves.length > n + 1, 20000);
  await sleep(300);
  send({ type: "pause", paused: true });
  return c.saves[c.saves.length - 1];
};

await new Promise((r) => c.ws.on("open", r));
await until(() => c.welcome && c.snap, 30000);
c.welcome = null;
send({ type: "restart", difficulty: "normal", creative: true });
await until(() => c.welcome && c.snap?.creative, 30000);
send({ type: "pause", paused: true });
await hook("setRaids", { enabled: false });
await hook("ignorePlayers", { value: true });
for (const kind of new Set((c.snap.colonists ?? []).map((u) => u.kind))) await hook("killColonists", { kind });
await hook("peopleState", { creative: false });
const tc = c.snap.townCenters[0];

// 1. Tier multipliers: bronze / iron / steel keep their old strength, tier 1 is new.
let es = await hook("equipState");
result(JSON.stringify(es.mults.weapon) === "[1,1.1,1.2,1.4,1.7]" && JSON.stringify(es.mults.armour) === "[1,0.9,0.85,0.7,0.55]", `tier multipliers ${JSON.stringify(es.mults)}`);
result(es.equipment.weapon.length === 4 && es.equipment.armour.length === 4, `four stock tiers (${JSON.stringify(es.equipment)})`);

// 2. The hero makes the tier-1 pieces at the workshops (inside, at the crafting block): spear from wood, leather from hides.
const S = { x: tc.x + 10, y: tc.y + 6 };
for (let y = S.y - 2; y <= S.y + 3; y++) for (let x = S.x - 2; x <= S.x + 2; x++) await hook("setTileRaw", { tx: x, ty: y, tile: T.Empty });
await hook("setStock", { stock: { wood: 500, rock: 500 } });
await hook("progression", { items: { stoneAxe: 1, shears: 1, hide: 6 } });
await life({ needs: false, pack: {}, skills: { woodcutting: 400, building: 400 } });
await hook("setEquipment", { armour: [0, 0, 0, 0], weapon: [0, 0, 0, 0] });
for (const [tile, id, slot, secs] of [[T.CarpentersShop, "woodenSpear", "weapon", 30], [T.TailorShop, "leatherArmour", "armour", 40]]) {
  await hook("setTileRaw", { tx: S.x, ty: S.y, tile });
  await hook("teleportPlayer", { x: px(S.x), y: px(S.y + 1) });
  await hook("interior", { enter: { tx: S.x, ty: S.y }, atBlock: true });
  send({ type: "heroCraft", recipe: id });
  let l = await life();
  result(!!l.snap.work, `${id}: the hero starts a batch at the workshop (${JSON.stringify(l.snap.work ?? c.events.slice(-1))})`);
  await ff(secs * 20 + 30);
  l = await life();
  const eq = await stock();
  result(!l.snap.work && eq[slot][0] === 1, `${id}: goes into the armoury as tier 1 (${slot} ${JSON.stringify(eq[slot])})`);
  const it = await items();
  result(count(it, id) === 1, `${id}: counted as its item (${count(it, id)}) for caps and orders`);
  await hook("interior", { exit: true });
  await hook("setTileRaw", { tx: S.x, ty: S.y, tile: T.Empty });
}
result(count(await items(), "hide") === 3, `leather armour used 3 hides (${count(await items(), "hide")} left)`);

// 3. Basic militia (a camp trains 2): tier 2 first, then tier 1, each slot on its own; disbanding hands back exactly that.
const M = { x: tc.x + 6, y: tc.y + 9 };
for (let y = M.y - 2; y <= M.y + 2; y++) for (let x = M.x - 2; x <= M.x + 2; x++) await hook("setTileRaw", { tx: x, ty: y, tile: T.Empty });
await hook("setInstantBuild", { enabled: true });
await place(M.x, M.y, T.MilitiaPost);
await ff(2);
await hook("setInstantBuild", { enabled: false });
await hook("peopleState", { spawn: 3 });
await hook("setEquipment", { armour: [0, 1, 0, 0], weapon: [1, 1, 0, 0] });
let ps = await hook("peopleState", { trainAt: M });
result(ps.trainInfo?.reason === "" && ps.trainInfo.hasWeapon && ps.trainInfo.hasArmour && ps.trainInfo.gearTier === 2, `militia offer: gear in stock, level tier 2 (${JSON.stringify(ps.trainInfo)})`);
send({ type: "trainUnit", tileX: M.x, tileY: M.y, count: 2 });
await sleep(150);
ps = await hook("peopleState", { trainAt: M });
const campSoldiers = ps.persons.filter((p) => p.postX === M.x && p.postY === M.y && !p.training && p.kind !== "villager");
const tiers = campSoldiers.map((p) => `${p.weaponTier ?? 0}/${p.armourTier ?? 0}`).sort().join(" ");
result(tiers === "1/0 2/2", `two soldiers (weapon / armour): bronze first, then the wooden spear and no armour: ${tiers}`);
await hook("setInstantBuild", { enabled: true });
await place(M.x, M.y, T.Empty);
await ff(2);
let eq = await stock();
result(JSON.stringify(eq.weapon) === "[1,1,0,0]" && JSON.stringify(eq.armour) === "[0,1,0,0]", `disband hands back the exact tiers: ${JSON.stringify(eq)}`);
await place(M.x, M.y, T.MilitiaPost);
await ff(2);
await hook("setInstantBuild", { enabled: false });

// 4. Old-format save: a knight wearing iron armour / a steel weapon, a trainee with bronze (injected), stock of every metal.
await hook("setEquipment", { armour: [0, 0, 1, 0], weapon: [0, 0, 0, 1] });
const K = { x: tc.x - 6, y: tc.y + 9 };
for (let y = K.y - 2; y <= K.y + 2; y++) for (let x = K.x - 2; x <= K.x + 2; x++) await hook("setTileRaw", { tx: x, ty: y, tile: T.Empty });
await hook("spawnSoldier", { kind: "knight", x: px(K.x), y: px(K.y) });
es = await hook("equipState");
const knight = es.units.find((u) => u.kind === "knight");
result(knight?.armourTier === 3 && knight?.weaponTier === 4, `knight takes iron armour and a steel weapon (${JSON.stringify(knight)})`);
await hook("peopleState", { spawn: 1 });
ps = await hook("peopleState");
const recruit = ps.persons.find((p) => p.kind === "villager" && !p.training);
result(!!recruit, "a villager to put in training in the old save");
await hook("setEquipment", { armour: [0, 5, 4, 3], weapon: [0, 2, 1, 7] });
const before = { eq: await stock(), knight };
// Turn the save into the 3-tier format: drop the tier-1 counter, every tier down one, no gearTiers flag.
const old = (st) => {
  delete st.gearTiers;
  const down = (t) => (t > 0 ? t - 1 : t);
  for (const e of [st.equipment, ...(st.clans ?? []).map((cl) => cl.equipment)]) {
    e.armour = e.armour.slice(1);
    e.weapon = e.weapon.slice(1);
  }
  for (const u of st.colonists) {
    // Mid-training when saved (training took days then): holding bronze.
    if (u.id === recruit?.id) {
      u.training = { tx: M.x, ty: M.y, kind: "militia", level: 1, ticksLeft: 500, ticksTotal: 500, weaponTier: 2, armourTier: 2 };
      u.postX = M.x;
      u.postY = M.y;
    }
    if (u.armourTier !== undefined) u.armourTier = down(u.armourTier);
    if (u.weaponTier !== undefined) u.weaponTier = down(u.weaponTier);
    if (u.training) {
      if (u.training.armourTier !== undefined) u.training.armourTier = down(u.training.armourTier);
      if (u.training.weaponTier !== undefined) u.training.weaponTier = down(u.training.weaponTier);
    }
  }
};
let sv = await saveLoad("slot1", old);
const check = async (label) => {
  const e = await hook("equipState");
  const k = e.units.find((u) => u.id === before.knight?.id);
  await ff(2);
  const people = (await hook("peopleState")).persons;
  const t = people.find((p) => p.postX === M.x && p.postY === M.y && p.kind === "militia");
  result(JSON.stringify(e.equipment) === JSON.stringify(before.eq), `${label}: stock ${JSON.stringify(e.equipment)} (expected ${JSON.stringify(before.eq)})`);
  result(k?.armourTier === 3 && k?.weaponTier === 4, `${label}: knight wears ${k?.armourTier}/${k?.weaponTier} (expected 3/4)`);
  result(t?.weaponTier === 2 && t?.armourTier === 2 && !people.some((p) => p.training), `${label}: the trainee finished, wearing ${t?.weaponTier}/${t?.armourTier} (expected 2/2)`);
};
result(sv?.ok !== false, `old-format save loads (${JSON.stringify(sv)})`);
await check("old save");
sv = await saveLoad("slot1");
await check("saved again and reloaded (no second shift)");
const file = JSON.parse(readFileSync(path.join(SAVE_DIR, "slot1.json"), "utf8"));
result(file.state.gearTiers === 4 && file.state.equipment.armour.length === 4, `the save now says gearTiers ${file.state.gearTiers}`);

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
c.ws.close();
process.exit(fails ? 1 : 0);
