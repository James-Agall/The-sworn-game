// Q4.9 troop lines (shared troopLines.ts, townLines.ts): on a seeded world the towns raise different lines; two of them
// offer different soldiers at the same standing; one hired through the real handler carries its line's name, strength and
// promotions, keeps them when promoted and through a save. In-process, no server.
import assert from "node:assert/strict";
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { TROOPS } from "@colony/shared/towns";
import { TROOP_LINES, promotionsFor, type LineSoldier, type TroopLineId } from "@colony/shared/troopLines";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld, setWorldSize } from "./src/worldgen.js";
import { clans, colonists, players, sites, state } from "./src/state.js";
import { clanIdAtIndex, withClan } from "./src/clans.js";
import { setTile } from "./src/chunks.js";
import { spawnSoldierAt } from "./src/creative.js";
import { hired } from "./src/townLedger.js";
import { armySnapshot, handleTownHire, handleTownPromote, townsSnapshot } from "./src/townRecruit.js";
import { adjustRelation, relationOf } from "./src/sites.js";
import { setSoldierLevel, soldierLevelOf } from "./src/soldierLevels.js";
import { findAdjacentWalkable } from "./src/pathfinding.js";
import { unitStats } from "./src/units.js";
import { lineOfTown } from "./src/townLines.js";
import type { Colonist, Player } from "./src/types.js";

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
setWorldSize(512);
await generateWorld(11, (fn) => withClan(clans[0], fn));
const events: string[] = [];
const player = { id: "p", clan: 0, dead: false, profileKey: "profile:p", x: 0, y: 0, hp: 100, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (s: string) => { const m = JSON.parse(s); if (m.type === "event") events.push(m.text); } } } as unknown as Player;
players.set("p", player);

// The table itself.
const lines = Object.entries(TROOP_LINES) as [TroopLineId, (typeof TROOP_LINES)[TroopLineId]][];
for (const tier of ["neutral", "friendly", "allied", "vassal"] as const) {
  const n = lines.map(([, l]) => (l.offers[tier] ?? []).reduce((a, [, k]) => a + k, 0));
  ok(new Set(n).size === 1, `${tier}: every line offers as many soldiers (${n[0]})`);
}
for (const [id, l] of lines) {
  const reach = new Set<string>(["militia"]);
  for (let i = 0; i < 5; i++) for (const k of [...reach]) for (const p of promotionsFor(k as LineSoldier, id)) reach.add(p.to);
  const offered = Object.values(l.offers).flatMap((o) => o!.map(([k]) => k));
  assert(offered.every((k) => l.names[k]) && [...reach].every((k) => l.names[k as LineSoldier]), `${id}: every kind it raises has a name`);
  assert(offered.every((k) => reach.has(k)), `${id}: a militiaman can rise to every kind it offers`);
}
ok(true, "every line names its kinds, and its militia can rise to each of them");

withClan(clans[0], () => {
  const towns = [...sites.values()].filter((s) => s.faction === "human" && !s.cleared && !s.captured);
  towns.forEach((s) => (s.sighted = true));
  console.log(`towns: ${towns.map((s) => `${s.name} ${lineOfTown(s)}`).join(", ")}`);
  const count = (l: string) => towns.filter((s) => lineOfTown(s) === l).length;
  ok(lines.every(([id]) => count(id) > 0), `the ${towns.length} towns of a generated world raise all four lines (${lines.map(([id]) => `${id} ${count(id)}`).join(", ")})`);
  const [a, b] = [towns.find((s) => lineOfTown(s) === "hill")!, towns.find((s) => lineOfTown(s) === "guild")!];
  for (const s of [a, b]) adjustRelation(0, s.id, 30 - relationOf(0, s.id));
  const of = (s: typeof a) => townsSnapshot(player).towns.find((t) => t.num === s.num)!;
  const A = of(a), B = of(b), soldiers = (t: typeof A) => t.offers.filter((o) => o.kind !== "villager").map((o) => o.name);
  ok(A.tier === B.tier && soldiers(A).length > 0 && !soldiers(A).some((n) => soldiers(B).includes(n)), `both ${A.tier}: ${A.name} (${TROOP_LINES[A.line].label}) offers ${soldiers(A).join(", ")}; ${B.name} (${TROOP_LINES[B.line].label}) offers ${soldiers(B).join(", ")}`);

  // Hire a militiaman from each through the real handler, the hero at the wall.
  state.stock.gold = 5000;
  const hire = (s: typeof a): Colonist => {
    const at = findAdjacentWalkable(s.keepX, s.keepY)!;
    Object.assign(player, { x: (at.x + 0.5) * TILE_SIZE, y: (at.y + 0.5) * TILE_SIZE });
    const offer = of(s).offers.find((o) => o.kind === "militia")!, had = new Set(hired.keys());
    assert(offer && !offer.blocked, offer?.blocked ?? "a militiaman is on offer");
    handleTownHire(player, s.num, offer.slot);
    return colonists.get([...hired.keys()].find((id) => !had.has(id))!)!;
  };
  for (const s of [a, b]) {
    const id = lineOfTown(s), l = TROOP_LINES[id], c = hire(s);
    const plain = spawnSoldierAt("militia", c.x, c.y, 0, { level: soldierLevelOf(c), gear: soldierLevelOf(c) })!;
    setSoldierLevel(plain, soldierLevelOf(c));
    const m = armySnapshot(player).members.find((x) => x.id === c.id)!;
    ok(c.line === id && m.troop === l.names.militia && events.some((e) => e.includes(l.names.militia!.toLowerCase())), `hired in ${s.name}: ${m.troop}`);
    ok(Math.abs(c.maxHp / plain.maxHp - l.hp) < 0.02 && Math.abs(unitStats(c).damage / unitStats(plain).damage - l.damage) < 1e-6 && Math.abs(unitStats(c).speed / unitStats(plain).speed - l.speed) < 1e-6, `against a plain militiaman: health x${l.hp}, damage x${l.damage}, speed x${l.speed}`);
    const p = promotionsFor("militia", id)[0];
    ok(JSON.stringify(m.promotions.map((x) => [x.to, x.cost])) === JSON.stringify(promotionsFor("militia", id).map((x) => [x.to, x.cost])), `its promotions are its line's: ${m.promotions.map((x) => `${x.name} ${x.cost} gold`).join(", ")}`);
    // Promoted: the line stays (trainers for both ways stand in the village).
    const tc = state.townCenters[0];
    for (const post of [TileType.MilitiaPost, TileType.ArcherPost]) {
      spot: for (let dy = 4; dy < 12; dy++) for (let dx = -6; dx < 6; dx++) {
        const i = (tc.y + dy) * state.WORLD_TILES_X + tc.x + dx;
        if (state.tiles[i] === TileType.Empty && clanIdAtIndex(i) === 0) { setTile(i, post); break spot; }
      }
    }
    setSoldierLevel(c, p.level);
    const gold = state.stock.gold;
    handleTownPromote(player, c.id, p.to);
    const up = colonists.get(c.id)!, row = armySnapshot(player).members.find((x) => x.id === c.id)!;
    ok(up.kind === p.to && up.line === id && state.stock.gold === gold - p.cost && row.troop === l.names[p.to] && row.wage === TROOPS[p.to].wage, `promoted to ${row.troop} for ${p.cost} gold, still of its line`);
    ok(JSON.parse(JSON.stringify(up)).line === id, "the line is part of what a save keeps of a soldier");
  }
});
console.log(`ALL PASS (${passed})`);
process.exit(0);
