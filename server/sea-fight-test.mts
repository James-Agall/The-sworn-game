// Q4c.7 boarding fights, in-process and seeded: a ship with soldiers and one of pirates grapple, their decks become ground, the
// crews fight with the ordinary combat and nobody leaves the decks; the winners have the losers' ship. Strong soldiers win,
// a few militia lose; a boat with nobody to fight is robbed; a host on its voyage is met, fights and sails on; a save in the
// middle keeps both ships and who still stands. `npm test -- sea-fight`.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE, TileType } from "@colony/shared/protocol";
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
import { fights, hands, pirates, piratesForSave, restorePirates } from "./src/pirates.js";
import { decks } from "./src/decks.js";
import { updateColonist } from "./src/colonists.js";
import { updateMob } from "./src/mobs.js";
import { isWalkableTile, separateBodies } from "./src/pathfinding.js";
import { spawnSoldierAt } from "./src/creative.js";
import { updateOrderGroups } from "./src/orders.js";
import { stepHostTravel } from "./src/hostTravel.js";
import { atSea, takeShips } from "./src/seaVoyage.js";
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
  separateBodies(); stepSailing(1 / TICK_RATE); stepBarges(); stepHostTravel(); stepPirates(1 / TICK_RATE);
  if (fights.size) for (const q of [...colonists.values(), ...mobs.values()]) if (q.hp > 0 && !on(q)) strays++;
}
const crewed = (kind: "militia" | "knight", n: number): Boat => {
  const b = addBoat("seaShip", [[mid[0], mid[1] + 4]]);
  for (let i = 0; i < n; i++) { const c = spawnSoldierAt(kind, 0, 0, 0) ?? landed(kind); boardUnit(b, c); }
  return b;
};
const landed = (kind: "militia" | "knight"): Colonist => { for (let i = 0; i < W * W; i += 97) { const c = spawnSoldierAt(kind, (i % W + 0.5) * TS, (Math.floor(i / W) + 0.5) * TS, 0); if (c) return c; } throw new Error("no ground"); };
const clear = () => { mobs.clear(); colonists.clear(); restorePirates(); delete state.progress.boats; };

withClan(clans[0], () => {
  // ---- a fight won ----
  const ship = crewed("knight", 12), foe = addPirate(mid[0], mid[1], 9);
  assert.ok(startBoarding(clans[0], [ship], foe), "they grapple");
  assert.ok(mobs.size === 9 && decks.size === 20 && [...colonists.values()].every(on), "both crews stand on the decks");
  assert.deepEqual([...boatsPayloadFor(null), ...piratesPayloadFor(null)].map((r) => r[7]), [2, 2], "both are sent as grappled");
  let hurt = 0, t = 0;
  for (; t < 240 * TICK_RATE && fights.size; t++) { tick(); hurt = Math.max(hurt, [...colonists.values()].filter((c) => c.hp < c.maxHp).length); }
  assert.ok(!fights.size && !pirates.size && state.progress.boats!.length === 2, `the ship is taken (${said.at(-1)})`);
  assert.ok(hurt > 0, "it was a real fight");
  assert.equal(strays, 0, "nobody left the decks");
  assert.ok(decks.size === 0 && mobs.size === 0, "the decks are cleared");
  tick();
  const men = [...colonists.values()].filter((c) => c.hp > 0);
  assert.ok(men.length > 0 && ship.aboard?.length === men.length && men.every((c) => rides(c)), "those who stand are aboard again");
  assert.ok(state.progress.boats!.some((b) => b !== ship && (b.cargo?.gold ?? 0) > 0), "with the pirates' gold in the prize");
  log(`PASS twelve knights take the ship of nine pirates in ${(t / TICK_RATE).toFixed(0)} s (${12 - men.length} fell, ${hurt} hurt)`);

  // ---- the hero falls ----
  clear();
  const own = crewed("knight", 12);
  hero.dead = false; hero.hp = 1; own.pilot = hero.profileKey;
  assert.ok(startBoarding(clans[0], [own], addPirate(mid[0], mid[1], 9)));
  hero.hp = 0; hero.dead = true; hero.downed = { kind: "robbed", since: state.cycleTick, until: state.cycleTick + 9999 };
  for (t = 0; t < 240 * TICK_RATE && fights.size; t++) tick();
  assert.ok(!hero.dead && hero.hp > 0 && own.pilot === hero.profileKey, `the crew gets the hero up: ${said.at(-1)}`);
  clear();
  const alone = addBoat("rowboat", [mid]);
  alone.pilot = hero.profileKey;
  assert.ok(startBoarding(clans[0], [alone], addPirate(mid[0], mid[1], 9)));
  hero.hp = 0; hero.dead = true; hero.downed = { kind: "robbed", since: state.cycleTick, until: state.cycleTick + 9999 };
  for (t = 0; t < 5 * TICK_RATE && fights.size; t++) tick();
  assert.ok(!fights.size && !state.progress.boats && isWalkableTile(Math.floor(hero.x / TS), Math.floor(hero.y / TS)), "beaten alone, washed ashore");
  hero.dead = true; hero.downed = undefined;
  log("PASS a fallen hero is up again on a deck that was held, and washes ashore from a ship that was lost");

  // ---- a fight lost, and saved half way ----
  clear();
  const small = crewed("militia", 3), many = addPirate(mid[0], mid[1], 14);
  assert.ok(startBoarding(clans[0], [small], many));
  for (let i = 0; i < TICK_RATE; i++) tick();
  assert.ok(fights.size === 1, "still fighting after a second");
  const saved = JSON.parse(JSON.stringify(piratesForSave()));
  assert.ok(saved[0].crew.length === hands(many).length && !saved[0].boat.fight, "a save keeps the ship with those who still stand");
  for (t = 0; t < 240 * TICK_RATE && fights.size; t++) tick();
  assert.ok(!state.progress.boats && pirates.has(many.id) && many.crew.length > 0 && !mobs.size, `lost: ${said.at(-1)}`);
  log(`PASS three militia lose their ship to fourteen pirates, of whom ${many.crew.length} are left`);

  // ---- robbed ----
  clear();
  const boat = addBoat("riverBarge", [[mid[0] + 2, mid[1]]]);
  boat.cargo = { wood: 100 }; boat.route = [[mid[0] + 12.5, mid[1] + 0.5], [mid[0] - 11.5, mid[1] + 0.5]]; boat.bound = "there";
  const thief = addPirate(mid[0], mid[1], 8);
  for (let i = 0; i < 15 * TICK_RATE && !boat.robbedUntil; i++) tick();
  assert.ok(boat.robbedUntil && boat.cargo?.wood === 50 && !fights.size && pirates.has(thief.id), `robbed: ${said.at(-1)}`);
  log("PASS a boat with nobody to fight is robbed of half its cargo");

  // ---- a host on its voyage ----
  clear();
  const carrier = addBoat("seaShip", [mid]);
  hero.dead = false;
  const host = Array.from({ length: 14 }, () => { const c = landed("knight"); c.marchWith = hero.profileKey; return c; });
  for (const c of host) colonists.delete(c.id);
  const w = (x: number, y: number, at: number) => ({ x: x + 0.5, y: y + 0.5, t: at, wet: true as const });
  journeys.set(hero.profileKey, { key: hero.profileKey, clan: 0, units: host, start: state.cycleTick, path: [w(mid[0] - 6, mid[1], 0), w(mid[0] + 12, mid[1], 20 * TICK_RATE)], region: 0, name: "Over there", ships: [carrier.id] });
  takeShips(journeys.get(hero.profileKey)!);
  assert.ok(atSea(journeys.get(hero.profileKey)!, state.cycleTick));
  addPirate(mid[0] + 2, mid[1] + 1, 9);
  for (let i = 0; i < 15 * TICK_RATE && !fights.size; i++) tick();
  assert.ok(fights.size === 1 && !journeys.size && !hero.onRoad && on(hero) && host.every((c) => colonists.has(c.id)), "the host stands on its deck to fight");
  for (t = 0; t < 240 * TICK_RATE && fights.size; t++) tick();
  assert.ok(!pirates.size && state.progress.boats!.length === 2, said.at(-1));
  assert.ok(journeys.size === 1 || carrier.pilot === hero.profileKey, "it sails on, or the hero has the helm");
  log(`PASS a host at sea is met by pirates, wins, and ${journeys.size ? "sails on" : `the hero has the helm (${said.at(-1)})`}`);
});
process.exit(0);
