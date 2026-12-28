// The perils of the sea, in-process and seeded: storms wear down hulls out at sea but not by the shore, a ship lost takes some
// of its soldiers, fire arrows burn a pirates' ship (or your own), sharks bite at small boats, and the sea serpent holds a
// ship until it is fought off; hosts on their voyage meet storm and serpent too. `npm test -- sea-perils`.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE, TileType } from "@colony/shared/protocol";
import { BOATS } from "@colony/shared/boats";
import { GAME_DAY_TICKS } from "./src/constants.js";
import "./src/groupTactics/index.js";
import { clans, colonists, mobs, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { generateWorld, setWorldSize } from "./src/worldgen.js";
import { WORLDGEN_VERSION } from "./src/worldbase.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadCampTemplates } from "./src/camps.js";
import { addBoat, floats, type Boat } from "./src/boats.js";
import { boardUnit, boatsPayloadFor, rides, stepSailing } from "./src/sailing.js";
import { stepBarges } from "./src/barges.js";
import { addPirate, piratesPayloadFor, startBoarding, stepPirates } from "./src/seaFight.js";
import { beasts, fights, pirates, restorePirates } from "./src/pirates.js";
import { decks } from "./src/decks.js";
import { updateColonist } from "./src/colonists.js";
import { updateMob } from "./src/mobs.js";
import { isWalkableTile, separateBodies } from "./src/pathfinding.js";
import { spawnSoldierAt } from "./src/creative.js";
import { updateOrderGroups } from "./src/orders.js";
import { stepHostTravel } from "./src/hostTravel.js";
import { takeShips } from "./src/seaVoyage.js";
import { openSea, stepStorms } from "./src/seaPerils.js";
import { addBeast, beastsPayloadFor, clearBeasts, stepSeaBeasts } from "./src/seaBeasts.js";
import { boatHands } from "./src/boats.js";
import { calendarDayNow } from "./src/today.js";
import { journeys } from "./src/onRoad.js";
import type { Colonist, Player } from "./src/types.js";

loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
const log = console.log;
console.log = () => {}; setWorldSize(512); await generateWorld(4, (fn) => withClan(clans[0], fn), WORLDGEN_VERSION); console.log = log;
Math.random = (() => { let a = 77; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();
const said: string[] = [];
const hero = { id: "hero", profileKey: "sea-fight", clan: 0, dead: true, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (m: string) => { const j = JSON.parse(m); if (j.text) said.push(j.text); } } } as unknown as Player;
players.set(hero.id, hero); mobs.clear(); colonists.clear();
state.creative = false; state.cycleTick = 3 * GAME_DAY_TICKS;
const W = state.WORLD_TILES_X;
// Open sea, far from any shore.
let mid: [number, number] = [0, 0];
search: for (let y = 30; y < W - 30; y += 3) for (let x = 30; x < W - 30; x += 3) { let ok = true; for (let b = -14; ok && b <= 14; b += 2) for (let a = -14; ok && a <= 14; a += 2) ok = floats(x + a, y + b) && state.tiles[(y + b) * W + x + a] === TileType.SeaWater; if (ok) { mid = [x, y]; break search; } }
assert.ok(mid[0], "open sea");
const on = (q: { x: number; y: number }) => decks.has(Math.floor(q.y / TS) * W + Math.floor(q.x / TS));
let strays = 0;
function tick() {
  state.cycleTick++; state.spellTick++;
  withClan(clans[0], () => { updateOrderGroups(); for (const c of [...colonists.values()]) if (!rides(c)) updateColonist(c, 1 / TICK_RATE); });
  for (const m of [...mobs.values()]) updateMob(m, 1 / TICK_RATE);
  separateBodies(); stepSailing(1 / TICK_RATE); stepBarges(); stepHostTravel(); stepPirates(1 / TICK_RATE); stepStorms(); stepSeaBeasts(1 / TICK_RATE);
  if (fights.size) for (const q of [...colonists.values(), ...mobs.values()]) if (q.hp > 0 && !on(q)) strays++;
}
const crewed = (kind: "militia" | "knight", n: number): Boat => {
  const b = addBoat("seaShip", [[mid[0], mid[1] + 4]]);
  for (let i = 0; i < n; i++) { const c = spawnSoldierAt(kind, 0, 0, 0) ?? landed(kind); boardUnit(b, c); }
  return b;
};
const landed = (kind: "militia" | "knight"): Colonist => { for (let i = 0; i < W * W; i += 97) { const c = spawnSoldierAt(kind, (i % W + 0.5) * TS, (Math.floor(i / W) + 0.5) * TS, 0); if (c) return c; } throw new Error("no ground"); };
const clear = () => { mobs.clear(); colonists.clear(); restorePirates(); clearBeasts(); journeys.clear(); delete state.progress.boats; };

const storm = (on: boolean) => { state.weatherOverride = { kind: on ? "storm" : "clear", day: calendarDayNow() }; };
const run = (seconds: number, until: () => boolean) => { let t = 0; for (; t < seconds * TICK_RATE && !until(); t++) tick(); return t / TICK_RATE; };
const heard = (re: RegExp) => said.some((q) => re.test(q));
assert.ok(openSea(mid[0], mid[1], 8), "the test sea is open");
state.creative = true; // (nothing comes of itself)

withClan(clans[0], () => {
  // ---- storms ----
  storm(true);
  // The coast nearest the open water: sheltered.
  let cove: [number, number] | null = null;
  for (let i = 0; i < W * W && !cove; i++) { const x = i % W, y = Math.floor(i / W); if (state.tiles[i] === TileType.SeaWater && floats(x, y) && !openSea(x, y, 6)) cove = [x, y]; }
  const kinds = ["seaShip", "riverBarge", "fishingBoat", "rowboat"] as const;
  const out = kinds.map((k, i) => addBoat(k, [[mid[0] + i * 3 - 4, mid[1]]])), safe = addBoat("rowboat", [cove!]);
  const from = out.map((b) => b.hp);
  run(15, () => false);
  assert.ok(out.every((b, i) => b.hp === from[i]) && heard(/storm rises/), "a warning, and time to act on it");
  run(222, () => false);
  const left = out.map((b) => (state.progress.boats!.includes(b) ? b.hp / BOATS[b.kind].hp : 0));
  assert.ok(left[0] > 0.3 && left[0] < 0.7, `a sound sea ship comes through an ordinary storm (${left[0]})`);
  assert.ok(left[0] > left[1] && left[3] === 0, "smaller boats fare worse, and a rowboat is lost");
  assert.equal(safe.hp, BOATS.rowboat.hp, "close to land there is no harm");
  log(`PASS a storm of four minutes: hulls left ${kinds.map((k, i) => `${k} ${Math.round(left[i] * 100)}%`).join(", ")}; by the shore 100%`);

  // ---- a ship goes down with soldiers ----
  clear(); said.length = 0;
  const doomed = crewed("knight", 40);
  doomed.hp = 1; hero.dead = false; hero.hp = 100; hero.downed = undefined; doomed.pilot = hero.profileKey;
  run(120, () => !state.progress.boats);
  const alive = [...colonists.values()].filter((c) => c.hp > 0);
  assert.ok(!state.progress.boats && heard(/founders in the storm.*drown/), said.at(-1));
  assert.ok(alive.length > 15 && alive.length < 36 && alive.every((c) => isWalkableTile(Math.floor(c.x / TS), Math.floor(c.y / TS))), `${alive.length} of 40 get ashore`);
  assert.ok(!hero.dead && hero.hp === 60 && isWalkableTile(Math.floor(hero.x / TS), Math.floor(hero.y / TS)), "the hero washes ashore, half drowned");
  assert.ok(boatsPayloadFor(null).some((r) => r[7] === 3 && r[1] === "seaShip"), "the ship is sent as going down");
  log(`PASS a sea ship founders: ${said.at(-1)}`);

  // ---- a host on its voyage loses one of two ships ----
  clear(); said.length = 0;
  const [one, two] = [addBoat("seaShip", [mid]), addBoat("seaShip", [[mid[0] + 3, mid[1]]])];
  const host = Array.from({ length: 70 }, () => { const c = landed("knight"); c.marchWith = hero.profileKey; return c; });
  for (const c of host) colonists.delete(c.id);
  const w = (x: number, y: number, at: number) => ({ x: x + 0.5, y: y + 0.5, t: at, wet: true as const });
  journeys.set(hero.profileKey, { key: hero.profileKey, clan: 0, units: host, start: state.cycleTick, path: [w(mid[0], mid[1], 0), w(mid[0] + 6, mid[1], 90 * TICK_RATE)], region: 0, name: "Over there", ships: [one.id, two.id] });
  takeShips(journeys.get(hero.profileKey)!); hero.hp = 100;
  two.hp = 1;
  run(80, () => state.progress.boats?.length === 1);
  assert.ok(state.progress.boats?.length === 1 && state.progress.boats[0] === one && heard(/founders/), said.at(-1));
  assert.ok(journeys.size === 1 || one.pilot === hero.profileKey, "the other ship is still at sea with the hero");
  assert.ok(host.filter((c) => c.hp > 0).length >= 60, "those on the sound ship are unharmed");
  log(`PASS a fleet loses a ship on its voyage and ${journeys.size ? "sails on" : "the hero has the helm of the other"}`);
  storm(false);

  // ---- fire ----
  clear(); said.length = 0;
  hero.dead = false; hero.hp = 1e6; hero.downed = undefined;
  const raider = crewed("knight", 5), foe = addPirate(mid[0], mid[1], 14);
  raider.pilot = hero.profileKey;
  assert.ok(startBoarding(clans[0], [raider], foe));
  for (const c of colonists.values()) c.hp = c.maxHp = 1e6;
  for (const m of mobs.values()) m.hp = m.maxHp = 1e6;
  let sent = 0;
  const burn = run(150, () => { if (state.cycleTick % (8 * TICK_RATE) === 0) boatHands.inFight(hero, raider); sent = Math.max(sent, piratesPayloadFor(null)[0]?.[8] ?? 0); return !fights.size; });
  assert.ok(!fights.size && !pirates.size && sent > 0.5, `their ship burns down (${said.at(-1)})`);
  assert.ok(heard(/burns to the waterline/) && boatsPayloadFor(null).some((r) => r[6] === -1 && r[7] === 3), "and is seen going down");
  assert.ok(!mobs.size && !decks.size && (state.progress.boats ?? []).every((b) => !b.cargo?.gold && !b.fire && !b.fight), "no prize, no gold, and the clan's ship is loose");
  log(`PASS fire arrows burn a ship of fourteen pirates in ${burn.toFixed(0)} s; the clan's ship has ${Math.round(raider.hp / 4)}% of its hull left`);
  // Hands enough to spare put out a small fire; without them the ship is lost.
  clear(); said.length = 0;
  const many = crewed("knight", 30); assert.ok(startBoarding(clans[0], [many], addPirate(mid[0], mid[1], 14)));
  for (const q of [...colonists.values(), ...mobs.values()]) q.hp = q.maxHp = 1e6;
  many.fire = 0.3;
  run(60, () => !many.fire || !fights.size);
  assert.ok(!many.fire && many.hp > 200, "thirty hands put a fire out");
  clear(); said.length = 0;
  const few = crewed("knight", 4); assert.ok(startBoarding(clans[0], [few], addPirate(mid[0], mid[1], 14)));
  for (const q of [...colonists.values(), ...mobs.values()]) q.hp = q.maxHp = 1e6;
  few.fire = 0.4;
  run(150, () => !fights.size);
  assert.ok(!state.progress.boats && heard(/burns down and sinks/) && !decks.size && !mobs.size, said.at(-1));
  log("PASS thirty hands put a fire out, four lose their ship to it");

  // ---- sharks ----
  clear(); said.length = 0;
  const skiff = addBoat("rowboat", [mid]);
  hero.hp = 100; hero.dead = false; skiff.pilot = hero.profileKey; hero.x = skiff.x * TS; hero.y = skiff.y * TS;
  addBeast("shark", 0, { boat: skiff.id }, mid[0] + 9, mid[1]);
  let bites = 0, near = 0;
  const gone = run(70, () => { if (beastsPayloadFor(null).some((r) => r[5] === 1)) bites++; if (mobs.size) near++; return !beasts.size; });
  assert.ok(!beasts.size && !mobs.size && near > 100 && bites > 10, "it comes, can be struck, and goes again");
  assert.ok(skiff.hp < 60 && skiff.hp > 5, `one shark hurts a rowboat but does not sink it (${skiff.hp})`);
  for (let i = 0; i < 3; i++) addBeast("shark", 0, { boat: skiff.id }, mid[0] + 9 + i, mid[1]);
  run(60, () => !state.progress.boats);
  assert.ok(!state.progress.boats && heard(/bitten to pieces/) && !hero.dead, said.at(-1));
  clear(); said.length = 0;
  const meat = state.stock.meat, hunters = addBoat("fishingBoat", [mid]);
  for (let i = 0; i < 4; i++) boardUnit(hunters, landed("knight"));
  addBeast("shark", 0, { boat: hunters.id }, mid[0] + 9, mid[1]);
  run(70, () => !beasts.size);
  log(`PASS a shark follows a rowboat for ${gone.toFixed(0)} s, three sink it; four knights aboard: ${state.stock.meat > meat ? "they kill it" : "they drive it off"}`);

  // ---- the serpent ----
  clear(); said.length = 0;
  const big = crewed("knight", 12);
  addBeast("seaSerpent", 0, { boat: big.id }, mid[0] + 9, mid[1]);
  const up = run(40, () => !!big.fight);
  assert.ok(up >= 12 && big.fight && decks.size === 10 && [...colonists.values()].every(on), "it follows, then holds the ship and the crew stands on deck");
  assert.equal(boatsPayloadFor(null)[0][7], 4);
  strays = 0;
  const beast = [...mobs.values()][0], full = beast.hp;
  const fought = run(120, () => { for (const q of colonists.values()) if (q.hp > 0 && big.fight && !on(q)) strays++; return !big.fight; });
  assert.ok(!big.fight && !decks.size && !mobs.size && strays === 0, "it ends, and nobody left the deck");
  assert.ok(beast.hp < full, "the knights reach it with their swords");
  tick(); const men = [...colonists.values()].filter((c) => c.hp > 0);
  assert.ok(men.every((c) => rides(c)) && big.hp < 400, "the ship sails on, the worse for it");
  log(`PASS twelve knights and the serpent, ${fought.toFixed(0)} s: ${said.at(-1)} (${12 - men.length} fell, hull ${Math.round(big.hp / 4)}%)`);
  // Too near the land it gives up; a hero beaten alone loses the boat.
  clear(); said.length = 0;
  const coaster = addBoat("fishingBoat", [cove!]); coaster.pilot = hero.profileKey;
  addBeast("seaSerpent", 0, { boat: coaster.id }, cove![0], cove![1]);
  run(8, () => !beasts.size);
  assert.ok(!beasts.size && !coaster.fight, "land in reach is safety");
  clear(); said.length = 0;
  const alone = addBoat("fishingBoat", [mid]); alone.pilot = hero.profileKey; hero.dead = false; hero.hp = 100; hero.x = alone.x * TS; hero.y = alone.y * TS;
  addBeast("seaSerpent", 0, { boat: alone.id }, mid[0] + 6, mid[1]);
  run(40, () => !!alone.fight);
  hero.hp = 0; hero.dead = true; hero.downed = { kind: "robbed", since: state.cycleTick, until: state.cycleTick + 9999 };
  run(5, () => !state.progress.boats);
  assert.ok(!state.progress.boats && heard(/crushed/) && !decks.size && isWalkableTile(Math.floor(hero.x / TS), Math.floor(hero.y / TS)), said.at(-1));
  // A host on its voyage meets it too.
  clear(); said.length = 0; hero.dead = false; hero.hp = 100; hero.downed = undefined;
  const carrier = addBoat("seaShip", [mid]), men2 = Array.from({ length: 12 }, () => { const c = landed("knight"); c.marchWith = hero.profileKey; return c; });
  for (const c of men2) colonists.delete(c.id);
  journeys.set(hero.profileKey, { key: hero.profileKey, clan: 0, units: men2, start: state.cycleTick, path: [w(mid[0], mid[1], 0), w(mid[0] + 6, mid[1], 90 * TICK_RATE)], region: 0, name: "Over there", ships: [carrier.id] });
  takeShips(journeys.get(hero.profileKey)!);
  addBeast("seaSerpent", 0, { journey: hero.profileKey }, mid[0] + 6, mid[1]);
  run(40, () => !!carrier.fight);
  assert.ok(carrier.fight && !journeys.size && !hero.onRoad && on(hero), "the host stands on its deck");
  run(120, () => !carrier.fight);
  assert.ok(journeys.size === 1 || carrier.pilot === hero.profileKey, "and sails on afterwards");
  log("PASS the serpent keeps from the land, crushes the boat of a hero beaten alone, and meets a host on its voyage");

  // ---- they come of themselves ----
  clear(); said.length = 0; state.creative = false; state.cycleTick = 20 * GAME_DAY_TICKS; hero.dead = true;
  const patrol = crewed("knight", 20), fisher = addBoat("fishingBoat", [[mid[0], mid[1] - 5]]);
  boardUnit(fisher, landed("knight"));
  let sharks = 0, serpents = 0;
  run(400, () => { patrol.hp = 400; fisher.hp = 100; for (const q of beasts.values()) q.kind === "shark" ? sharks++ : serpents++; pirates.clear(); return sharks > 0 && serpents > 0; });
  assert.ok(sharks && serpents, "sharks and the serpent are met out at sea");
  log(`PASS sharks and the serpent come of themselves (${said.filter((q) => /Fin|fin|shadow/.test(q)).slice(0, 2).join(" / ")})`);
});
process.exit(0);
