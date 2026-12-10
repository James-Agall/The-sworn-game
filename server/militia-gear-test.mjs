// Scripted test: crafting plan step 1, tier 1 militia take whatever T1 gear is in stock (weapon only, armour only,
// both or neither); cancel, death in training and disbanding (the camp removed) hand back exactly what was taken.
// Needs a private server with test hooks: `npm test -- militia-gear` (the runner boots one and sets PORT).
import WebSocket from "ws";

const PORT = process.env.PORT;
if (!PORT) throw new Error("PORT not set: run through `npm test -- militia-gear`");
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
const place = async (x, y, tile) => {
  await hook("teleportPlayer", { x: (x - 1) * TILE + TILE / 2, y: (y - 1) * TILE + TILE / 2 });
  send({ type: "setTile", tileX: x, tileY: y, tile });
  await until(() => c.tiles[y * c.W + x] === tile, 1500);
};
const stock = async () => (await hook("setEquipment", {})).equipment;
const train = async (M, extra = {}) => {
  send({ type: "trainUnit", tileX: M.x, tileY: M.y, ...extra });
  await sleep(150);
  return hook("peopleState", { trainAt: M });
};
const trainees = (ps) => ps.persons.filter((p) => p.training);

await new Promise((r) => c.ws.on("open", r));
await until(() => c.welcome && c.snap, 30000);
c.welcome = null;
send({ type: "restart", difficulty: "normal", creative: true });
await until(() => c.welcome && c.snap?.creative, 30000);
send({ type: "pause", paused: true });
await hook("setRaids", { enabled: false });
await hook("ignorePlayers", { value: true });
for (const kind of new Set((c.snap.colonists ?? []).map((u) => u.kind))) await hook("killColonists", { kind });
const tc = c.snap.townCenters[0];
const M = { x: tc.x + 6, y: tc.y + 9 };
for (let y = M.y - 2; y <= M.y + 2; y++) for (let x = M.x - 2; x <= M.x + 2; x++) await hook("setTileRaw", { tx: x, ty: y, tile: T.Empty });
await hook("setInstantBuild", { enabled: true });
await place(M.x, M.y, T.MilitiaPost);
await ff(2);
await hook("setInstantBuild", { enabled: false });
await hook("peopleState", { creative: false });

// 1. weapon only in stock: the first trainee takes the weapon, the second gets nothing; the offer names the weapon.
await hook("peopleState", { spawn: 2 });
await hook("setEquipment", { armour: [0, 0, 0], weapon: [1, 0, 0] });
let ps = await hook("peopleState", { trainAt: M });
result(ps.trainInfo?.reason === "" && ps.trainInfo.hasWeapon === true && ps.trainInfo.hasArmour === false, `offer: weapon in stock, no armour (${JSON.stringify(ps.trainInfo)})`);
ps = await train(M, { count: 2 });
let tr = trainees(ps).map((p) => p.training);
let eq = await stock();
const withW = tr.filter((t) => t.weaponTier === 1 && t.armourTier === 0).length;
const none = tr.filter((t) => t.weaponTier === 0 && t.armourTier === 0 && t.unarmed).length;
result(tr.length === 2 && withW === 1 && none === 1 && eq.weapon[0] === 0, `weapon only: 2 trainees, 1 with the weapon, 1 with nothing, stock weapon ${eq.weapon[0]}`);

// 2. cancel both: exactly the one weapon comes back (no armour minted).
await train(M, { cancel: true });
await train(M, { cancel: true });
eq = await stock();
ps = await hook("peopleState");
result(trainees(ps).length === 0 && eq.weapon[0] === 1 && eq.armour[0] === 0, `cancel refunds what was taken: weapon ${eq.weapon[0]} armour ${eq.armour[0]}`);

// 3. armour only: the militiaman finishes wearing armour, unarmed (no weapon).
await hook("setEquipment", { armour: [1, 0, 0], weapon: [0, 0, 0] });
ps = await train(M);
tr = trainees(ps).map((p) => p.training);
result(tr.length === 1 && tr[0].armourTier === 1 && tr[0].weaponTier === 0 && !tr[0].unarmed, `armour only trainee: ${JSON.stringify(tr[0])}`);
await hook("peopleState", { finishTraining: true });
await ff(2);
ps = await hook("peopleState");
const mil = ps.persons.filter((p) => p.kind === "militia" && p.postX === M.x && p.postY === M.y);
result(mil.length === 1 && mil[0].armourTier === 1 && mil[0].weaponTier === 0 && mil[0].unarmed === true, `armour-only militiaman: ${JSON.stringify(mil.map((p) => [p.armourTier, p.weaponTier, p.unarmed]))}`);

// 4. death in training: both pieces taken, the trainee is killed, both come back.
await hook("setEquipment", { armour: [1, 0, 0], weapon: [1, 0, 0] });
ps = await train(M);
const victim = trainees(ps)[0];
eq = await stock();
const took = eq.armour[0] === 0 && eq.weapon[0] === 0 && victim?.training.weaponTier === 1 && victim?.training.armourTier === 1;
await hook("damageColonist", { id: victim?.id ?? "", amount: 100000 });
eq = await stock();
result(took && eq.armour[0] === 1 && eq.weapon[0] === 1, `death in training refunds both: took ${took}, now armour ${eq.armour[0]} weapon ${eq.weapon[0]}`);

// 5. disband: the camp is removed; the armour-only militiaman goes home and hands back his armour only.
await hook("setEquipment", { armour: [0, 0, 0], weapon: [0, 0, 0] });
await hook("setInstantBuild", { enabled: true });
await place(M.x, M.y, T.Empty);
await ff(2);
eq = await stock();
result(eq.armour[0] === 1 && eq.weapon[0] === 0, `disband returns the armour only: armour ${eq.armour[0]} weapon ${eq.weapon[0]}`);

// 6. the camp levels up (spearmen) while a weapon-only trainee trains: he finishes with the weapon he took and no
// armour (no armour is minted for him).
await place(M.x, M.y, T.MilitiaPost);
await ff(2);
await hook("setInstantBuild", { enabled: false });
await hook("peopleState", { spawn: 1 });
await hook("setEquipment", { armour: [0, 0, 0], weapon: [1, 0, 0] });
ps = await train(M);
tr = trainees(ps).map((p) => p.training);
await hook("setInstantBuild", { enabled: true });
await place(M.x, M.y, T.MilitiaPost);
await ff(2);
ps = await hook("peopleState", { trainAt: M });
const upLevel = ps.trainInfo?.level;
await hook("peopleState", { finishTraining: true });
await ff(2);
ps = await hook("peopleState");
const up = ps.persons.filter((p) => p.postX === M.x && p.postY === M.y && !p.training && p.kind !== "villager");
result(tr.length === 1 && tr[0].weaponTier === 1 && tr[0].armourTier === 0 && upLevel === 2 && up.length === 1 && up[0].weaponTier === 1 && up[0].armourTier === 0,
  `levelled-up camp: trainee ${JSON.stringify(tr[0])}, level ${upLevel}, unit ${JSON.stringify(up.map((p) => [p.kind, p.armourTier, p.weaponTier]))}`);

c.ws.close();
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
