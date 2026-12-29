// F11 (newcomers.ts), in-process on a small grass map: from the founding day on, people looking for a home come to the
// edge of the town: the first on day 2, at least two by day 3, then one every day or two. The hero hears who they are;
// one taken in joins the town, one turned away walks off the map, one nobody talks to moves on. Refugees come from a
// sacked town near enough. They survive a save.
process.env.SWORN_NEWCOMERS = "1";
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE, TileType } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { buildingHp, clans, colonists, mobs, players, sites, state } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { answerNewcomer, NEWCOMERS, refugeesFrom, updateNewcomer, updateNewcomers, waitingNewcomers } from "./src/newcomers.js";
import { handleDialogueChoice, handleInteract, lifeOf, questMarksFor } from "./src/herolife.js";
import { progressForSave, restoreProgress } from "./src/progression.js";
import { restoreVisitors, visitorsOf } from "./src/visitors.js";
import { statsConfig } from "./src/personStats.js";
import type { Mob, Player } from "./src/types.js";

const W = 120, H = 120, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(W * H).fill(-1), explored: new Uint8Array(W * H) });
for (const m of [colonists, mobs, players, sites, buildingHp] as Map<any, any>[]) m.clear();
markTileRegistryStale();
state.creative = false;
statsConfig.flat = false;
state.cycleTick = 0;
state.townCenters = [{ id: "tc:0", x: 60, y: 60, level: 1, hp: 500, owner: { clan: 0 } } as any];
state.tiles[60 * W + 60] = TileType.TownCenter;
const sent: any[] = [];
const hero = { id: "hero1", profileKey: "lab", clan: 0, dead: false, hp: 100, x: px(60), y: px(62), input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (t: string) => sent.push(JSON.parse(t)) } } as unknown as Player;
players.set(hero.id, hero);
lifeOf(hero).pack = {};

const dt = 1 / TICK_RATE;
// Steps `days` of the game; nobody walks between the seconds that matter, so days pass quickly.
function run(days: number, each?: () => void) {
  const end = state.cycleTick + days * GAME_DAY_TICKS;
  while (state.cycleTick < end) {
    state.cycleTick++;
    updateNewcomers();
    for (const m of [...mobs.values()]) if (m.visitor?.newcomer) updateNewcomer(m, dt);
    each?.();
  }
}
const arrivals: { day: number; n: number }[] = [];
let known = 0;
const seen = new Set<string>();
const count = () => { for (const m of mobs.values()) if (m.visitor?.newcomer && !seen.has(m.id)) { seen.add(m.id); known++; arrivals.push({ day: Math.floor(state.cycleTick / GAME_DAY_TICKS) + 1, n: known }); } };
run(1, count);
ok(known === 0, "nobody on the founding day");
run(0.5, count);
ok(known >= 1 && arrivals[0].day === 2, `the first comes on day 2 (${arrivals.map((a) => a.day).join(", ")})`);
const first = waitingNewcomers(0)[0];
const tiles = (m: Mob) => Math.hypot(m.x - px(60), m.y - px(60)) / TS;
ok(first.visitor!.leg === "browse" && tiles(first) > 6 && tiles(first) < 25, `and waits at the edge of town, ${tiles(first).toFixed(0)} tiles from its middle`);
ok(sent.some((m) => m.type === "event" && /edge of town, on the .* side, looking for a home/.test(m.text)), "the player is told, and where");
ok(questMarksFor(0).includes(first.id), "with a mark over their head");
run(1, count);
ok(known >= 2 && arrivals.filter((a) => a.day <= 3).length >= 2, `at least two by day 3 (${arrivals.length})`);

// The talk: who they are, then "come in".
hero.x = first.x + TS; hero.y = first.y;
handleInteract(hero, { npcId: first.id });
const page = [...sent].reverse().find((m) => m.type === "dialogue" || m.dialogue)?.dialogue ?? [...sent].reverse().find((m) => m.type === "dialogue");
ok(/Strength \d+, Intelligence \d+, Spirit \d+/.test(page.text) && page.text.includes(first.visitor!.newcomer!.person.name), `they say who they are: ${JSON.stringify(page.text)}`);
const people = colonists.size, person = first.visitor!.newcomer!.person;
handleDialogueChoice(hero, 0);
const joined = [...colonists.values()].find((c) => c.person?.name === person.name);
ok(colonists.size === people + 1 && joined?.kind === "villager" && joined.person?.stats === person.stats && !mobs.has(first.id), "taken in, they are one of the town's people, with the same skills");

// Another is turned away and walks off.
const second = waitingNewcomers(0)[0];
hero.x = second.x + TS; hero.y = second.y;
handleInteract(hero, { npcId: second.id });
handleDialogueChoice(hero, 1);
ok(second.visitor!.leg === "out" && colonists.size === people + 1, "turned away, they set off");
const at = { x: second.x, y: second.y };
let furthest = 0;
run(0.25, () => { if (mobs.has(second.id)) furthest = Math.max(furthest, Math.hypot(second.x - at.x, second.y - at.y) / TS); });
ok(!mobs.has(second.id) && furthest > 12, `and leave the map ${furthest.toFixed(0)} tiles out`);

// Nobody answers: they move on by themselves; while the town is small somebody comes every day or two.
const before = arrivals.length, d0 = Math.floor(state.cycleTick / GAME_DAY_TICKS);
run(8, count);
const days = [...new Set(arrivals.slice(before).map((a) => a.day))];
ok(days.length >= 4 && days.length <= 8, `on ${days.length} of the next 8 days somebody comes (days ${days.join(", ")}, from ${d0 + 1})`);
ok(waitingNewcomers(0).length <= NEWCOMERS.MOST_WAITING, `never more than ${NEWCOMERS.MOST_WAITING} waiting (${waitingNewcomers(0).length})`);

// Refugees.
for (const m of waitingNewcomers(0)) mobs.delete(m.id);
refugeesFrom({ keepX: 60 + NEWCOMERS.REFUGEE_TILES + 5, keepY: 60, name: "Farwick" });
ok(!waitingNewcomers(0).length, "none from a town too far away");
refugeesFrom({ keepX: 110, keepY: 60, name: "Ashford" });
const fled = waitingNewcomers(0);
ok(fled.length >= 2 && fled.every((m) => m.visitor!.newcomer!.fled === "Ashford" && /Ashford/.test(m.visitor!.newcomer!.story)), `${fled.length} flee the raid on Ashford`);

// Saved: the people on their way are mobs like any other, the next day is the clan's.
const copy = JSON.parse(JSON.stringify(fled[0])) as Mob;
mobs.set(copy.id, copy);
restoreVisitors([]);
ok(!visitorsOf(0).length, "a newcomer is not counted as a shopper after a load");
ok(answerNewcomer(copy, true)?.person?.name === copy.visitor!.newcomer!.person.name, "and can still be taken in");
const saved = JSON.parse(JSON.stringify(progressForSave(clans[0])));
restoreProgress(clans[0], saved);
ok(clans[0].progress.newcomers?.next === saved.newcomers.next && saved.newcomers.came > 2, "the next day is kept");
console.log(`ALL PASS (${passed})`);
process.exit(0);
