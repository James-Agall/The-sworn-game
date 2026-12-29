// F16 (mines.ts, adventureLoot.ts), in-process in the castle ruin, where Harrow Pike keeps the cells, and in a bandit camp: no key lies about; the prison warden stands by the
// cages with it. Beaten, he drops it where he fell; unseen, his pocket can be picked. Either way it opens the cells, and
// the freed people join the town (F10). A caught hand wakes him. All of it is saved.
import assert from "node:assert/strict";
import { generateWorld } from "./src/worldgen.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadCampTemplates } from "./src/camps.js";
import { colonists, players, state } from "./src/state.js";
import { specialResidences, resetSpecialResidences } from "./src/specialCast.js";
import { enterInterior, exitInterior, handleInteriorUse } from "./src/interiors.js";
import { encounterInteract, mineDebug, mineHeroAttack, mineInteriorMap, mineRecAt, minesForSave, restoreMines, updateMines, PICKPOCKET } from "./src/mines.js";
import { explorationView, hasKeys, resetExploration } from "./src/adventureLoot.js";
import { WARDEN_EXTRAS } from "./src/wardenHooks.js";
import { handleDialogueChoice, lifeOf } from "./src/herolife.js";
import { TileType } from "@colony/shared/protocol";
import type { Player } from "./src/types.js";

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
await generateWorld(42);
resetSpecialResidences();
state.creative = false;
const sent: any[] = [];
const p = { id: "h", profileKey: "h", clan: 0, nickname: "H", x: 0, y: 0, hp: 100, dead: false, attackCooldownTicks: 0, input: { dx: 0, dy: 0 }, socket: { OPEN: 1, readyState: 1, send: (s: string) => sent.push(JSON.parse(s)) } } as unknown as Player;
players.set(p.id, p);
const at = (x: number, y: number) => { p.interior!.x = (x + 0.5) * 32; p.interior!.y = (y + 0.5) * 32; };
const heard = (re: RegExp) => sent.some((m) => re.test(m.text ?? ""));

// 0: a bandit camp's door on a bit of open ground; 1: the castle ruin.
const ruin = specialResidences().find((x) => x.id === "harrow-pike")!;
const spot = Array.from(state.tiles.keys()).find((i) => { const x = i % state.WORLD_TILES_X; return x > 40 && x < state.WORLD_TILES_X - 40 && i > 40 * state.WORLD_TILES_X && state.tiles[i] === TileType.Empty && state.tiles[i + state.WORLD_TILES_X] === TileType.Empty; })!;
state.tiles[spot] = TileType.CampEntrance;
const camps = [{ tx: spot % state.WORLD_TILES_X, ty: Math.floor(spot / state.WORLD_TILES_X) }, { tx: ruin.tx, ty: ruin.ty }];
function enter(i: number) {
  if (p.interior) exitInterior(p);
  Object.assign(p, { x: (camps[i].tx + 0.5) * 32, y: (camps[i].ty + 1.5) * 32, hp: 100, dead: false, adventureSneak: false });
  assert.equal(enterInterior(p, camps[i].tx, camps[i].ty), "");
  const r = mineRecAt(camps[i].tx, camps[i].ty)!, mobs = r.layers[0].mobs, warden = mobs.find((m) => m.warden)!;
  const cage = explorationView(p, false)!.objects.find((o) => o.kind === "cage")!;
  return { r, mobs, warden, cage, key: p.interior!.key };
}
// Beside the cage, with the others out of the way.
function openCage(c: ReturnType<typeof enter>) {
  const I = p.interior!, g = mineInteriorMap(I.tx, I.ty, 1, I.variant), far: { x: number; y: number }[] = [];
  const free = (x: number, y: number) => x > 0 && y > 0 && x < g.map.w && y < g.map.h && !g.solid[y * g.map.w + x];
  for (let y = 1; y < g.map.h; y++) for (let x = 1; x < g.map.w; x++) if (free(x, y) && Math.hypot(x - c.cage.x, y - c.cage.y) > 6) far.push({ x, y });
  c.mobs.forEach((m, i) => { if (m.hp > 0) Object.assign(m, far[i % far.length]); });
  const side = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([dx, dy]) => ({ x: c.cage.x + dx, y: c.cage.y + dy })).find((t) => free(t.x, t.y))!;
  at(side.x, side.y);
  handleInteriorUse(p, c.cage.x, c.cage.y);
  return explorationView(p, false)!.objects.find((o) => o.id === c.cage.id)!.opened;
}

// Beaten.
let c = enter(0);
ok(!explorationView(p, false)!.objects.some((o) => o.kind === "key"), "no key lies about in the camp");
ok(c.warden && c.mobs.filter((m) => m.warden).length === 1 && Math.hypot(c.warden.x - c.cage.x, c.warden.y - c.cage.y) < 4.5, `one warden, at his post by the cages (${c.warden.kind})`);
updateMines();
ok(sent.filter((m) => m.type === "interiorMobs").at(-1)?.mobs.some((m: any) => /warden \(keys\)/.test(m.name ?? "")), "his name says he has the keys");
ok(!openCage(c) && heard(/The prison warden carries the keys/), "without the key the cage stays shut, and says who has it");
at(c.warden.x, c.warden.y);
const fell = { x: c.warden.x, y: c.warden.y };
c.warden.hp = 1; p.attackCooldownTicks = 0;
mineHeroAttack(p);
let key = explorationView(p, false)!.objects.find((o) => o.kind === "key")!;
ok(key && Math.hypot(key.x - fell.x, key.y - fell.y) < 2 && !hasKeys(p, c.key), "beaten, he drops the keys where he fell");
const saved = JSON.parse(JSON.stringify(minesForSave()));
restoreMines(saved);
c = enter(0);
key = explorationView(p, false)!.objects.find((o) => o.kind === "key")!;
ok(key && !c.warden, "they still lie there after a load, and nobody takes his post");
at(key.x, key.y);
handleInteriorUse(p, key.x, key.y);
ok(hasKeys(p, c.key), "picked up, they are the hero's");
const people = colonists.size;
ok(openCage(c), "and open the cage");
ok(!state.townCenters.length || colonists.size > people, `whose people join the town (${colonists.size - people})`);

// Pickpocketed.
c = enter(1);
ok(c.warden.specialId === "harrow-pike" && !explorationView(p, false)!.objects.some((o) => o.kind === "key"), "in the castle ruin the jailer Harrow Pike is the warden");
const w = { x: c.warden.x, y: c.warden.y }, near = PICKPOCKET.REACH - 0.6;
c.mobs.forEach((m) => { if (m !== c.warden) { m.x = 1; m.y = 1; } m.awake = false; });
at(w.x + near, w.y);
encounterInteract(p);
ok(!hasKeys(p, c.key) && heard(/Sneak up on the warden/), "standing up straight, there is no picking his pocket");
p.adventureSneak = true;
mineDebug({ roll: 0.99 });
encounterInteract(p);
ok(c.warden.awake && !p.adventureSneak && !hasKeys(p, c.key), "a clumsy hand wakes him");
c.warden.awake = false; p.adventureSneak = true;
mineDebug({ roll: 0 });
encounterInteract(p);
ok(hasKeys(p, c.key) && !c.warden.awake && c.warden.robbed, "a light one has the keys and he never knows");
const again = JSON.parse(JSON.stringify(minesForSave()));
restoreMines(again);
assert.deepEqual(JSON.parse(JSON.stringify(minesForSave())), again);
c = enter(1);
ok(c.warden?.robbed, "saved: he is still the warden, without his keys");
ok(openCage(c), "they open the cage as well");
at(c.warden.x, c.warden.y); c.warden.hp = 1; p.attackCooldownTicks = 0; mineHeroAttack(p);
ok(!explorationView(p, false)!.objects.some((o) => o.kind === "key"), "robbed, he drops no second set");
// F17 (a setting): he can be bought; or he is out, and his keys hang in the guard room.
process.env.SWORN_WARDEN_EXTRAS = "1";
const fresh = (roll: number) => {
  if (p.interior) exitInterior(p);
  restoreMines([]);
  resetExploration();
  lifeOf(p).flags = {};
  mineDebug({ roll });
  return enter(0);
};
c = fresh(0.99);
c.mobs.forEach((m) => { if (m !== c.warden) { m.x = 1; m.y = 1; } });
at(c.warden.x + near, c.warden.y);
updateMines();
ok(!c.warden.awake, "extras: the warden waits to hear an offer");
state.stock.gold = WARDEN_EXTRAS.BRIBE_GOLD - 1;
encounterInteract(p);
const offer = () => sent.filter((m) => m.type === "dialogue" && m.dialogue).at(-1)!.dialogue;
ok(/gold for the keys/.test(offer().choices[0].label) && offer().choices[0].disabled, "too little gold buys nothing");
state.stock.gold = WARDEN_EXTRAS.BRIBE_GOLD + 5;
encounterInteract(p);
handleDialogueChoice(p, 0);
ok(state.stock.gold === 5 && hasKeys(p, c.key) && openCage(c), "enough gold gives the keys, and they open the cage");
c = fresh(0);
key = explorationView(p, false)!.objects.find((o) => o.kind === "key")!;
const room = mineInteriorMap(camps[0].tx, camps[0].ty, 1, p.interior!.variant).map.camp!.areas.find((a) => a.id === "barracks")!;
ok(!c.warden && key.x > room.x && key.x < room.x + room.w && key.y > room.y && key.y < room.y + room.h && !key.marked, "with the warden out his keys hang in the guard room, not marked yet");
at(key.x, key.y);
for (let i = 0; i < 10; i++) { state.cycleTick++; updateMines(); }
ok(explorationView(p, false)!.objects.find((o) => o.kind === "key")!.marked, "marked once the hero has seen them");
handleInteriorUse(p, key.x, key.y);
ok(hasKeys(p, c.key), "and his for the taking");
mineDebug({ roll: null });
console.log(`ALL PASS (${passed})`);
process.exit(0);
