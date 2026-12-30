// F18 (FIXES-2026-12-28): a player's first hour on a normal new world with raids. The script (pacing-run.mts) follows the
// goal card until the town is a Village: places buildings, puts villagers to work, takes in people looking for a home.
// Then, in the same world: strategy mode and back, a won fight whose prisoner goes to the prison, and a mine walled in
// with a gate and watched by militia on a patrol zone. (The same in the browser: client/modes-, goals-, prison-smoke.mjs.)
for (const k of ["SWORN_RANKS", "SWORN_NEWCOMERS", "SWORN_PERKS"]) process.env[k] = "1";
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TileType as T } from "@colony/shared/protocol";
import { RANK_GOALS, RANK_NAMES } from "@colony/shared/ranks";
import { runPacing } from "./pacing-run.mts";
import { clans, colonists, mobs, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { setTile, tileIndicesOf } from "./src/chunks.js";
import { tileIndex } from "./src/tiles.js";
import { stepSimulation } from "./src/sim.js";
import { seedDice, unseedDice } from "./src/repeatable.js";
import { planPaused, setPlanning } from "./src/planning.js";
import { spawnMobAt, spawnSoldierAt } from "./src/creative.js";
import { handlePlaceStructure, handleSetTile } from "./src/construction.js";
import { handleZoneEdit, watchZones } from "./src/zones.js";
import { handleWatchAction } from "./src/watch.js";
import { assignedWorkType } from "./src/work.js";
import { heldBy, inCell } from "./src/prisonStore.js";
import { townNeeds } from "./src/stewardAdvice.js";
import { GAME_DAY_TICKS } from "./src/constants.js";

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const C = clans[0], on = <R,>(f: () => R) => withClan(C, f);

// ---- the goal card, to a Village ----
const run = await runPacing({ seed: 1, days: 3 }), m = run.milestones;
for (const g of RANK_GOALS[0]) ok(m[`goal: ${g.label}`] <= 4 || m.Village <= 4, `${g.label}: day ${m[`goal: ${g.label}`] ?? m.Village}`);
ok(C.progress.rank! >= 1, `the town is a ${RANK_NAMES[C.progress.rank!]} on day ${m.Village}`);
ok(C.progress.newcomers!.came > 0 && [...colonists.values()].some((c) => c.person?.origin === "immigrant"), `${C.progress.newcomers!.came} times people came looking for a home, and some were taken in`);
const working = [...colonists.values()].filter((c) => (c.clan ?? 0) === 0 && assignedWorkType(c));
ok(working.length > 0 && m.bricks < 4, `${working.length} villagers at their posts; the first bricks on day ${m.bricks}`);
ok(on(() => townNeeds()).length > 0, `the steward would say: ${on(() => townNeeds())[0].line}`);

seedDice(7);
const p = players.get("script")!, tc = state.townCenters[0], at = (x: number, y: number) => state.tiles[tileIndex(x, y)];
state.testRaidsDisabled = true;
for (const x of [...mobs.values()]) mobs.delete(x.id);
const step = (n: number, until = () => false) => { for (let k = 0; k < n && !until(); k++) stepSimulation(); };

// ---- strategy mode and back ----
setPlanning(p, true);
ok(planPaused(), "strategy mode stops the day");
setPlanning(p, false);
ok(!state.isPaused, "back with the hero it goes on");

// ---- a prisoner ----
// Built at once from here on, with what it costs in store: the building itself was tested above.
state.instantBuild = true;
Object.assign(state.stock, { wood: 2000, rock: 2000, iron: 500, grain: 3000 });
const free = (x: number, y: number, r: number) => { for (let b = y - r; b <= y + r; b++) for (let a = x - r; a <= x + r; a++) if (at(a, b) !== T.Empty) return false; return true; };
const room = (r: number, from: number) => { for (let d = from; d < 40; d++) for (let y = -d; y <= d; y++) for (let x = -d; x <= d; x++) if (Math.max(Math.abs(x), Math.abs(y)) === d && free(tc.x + x, tc.y + y, r)) return { x: tc.x + x, y: tc.y + y }; throw new Error("no open ground"); };
const put = (t: T, x: number, y: number) => { p.x = (x + 0.5) * TS; p.y = (y + 2.5) * TS; on(() => handleSetTile(p, x, y, t, true)); return at(x, y) === t; };
const jail = room(2, 6);
ok(put(T.Prison, jail.x, jail.y), "a Prison stands");
Object.assign(p, { x: (tc.x + 0.5) * TS, y: (tc.y + 2.5) * TS, hp: 100, dead: false });
for (let k = 0; k < 5; k++) spawnSoldierAt("knight", p.x + (k - 2) * TS, p.y + 2 * TS, 0);
const gang = Array.from({ length: 6 }, (_, k) => spawnMobAt("banditClubman", tc.x - 3 + k, tc.y + 8)!);
step(GAME_DAY_TICKS / 2, () => heldBy(C).length > 0 && gang.every((g) => !mobs.has(g.id)));
ok(gang.every((g) => !mobs.has(g.id)) && heldBy(C).length, `six bandits beaten, ${heldBy(C).length} taken alive`);
step(GAME_DAY_TICKS, () => heldBy(C).length > 0 && heldBy(C).every(inCell));
ok(heldBy(C).length > 0 && heldBy(C).every(inCell), `a guard leads them to the prison: ${heldBy(C).length} in the cells`);

// ---- a mine, walled in and watched ----
const ring = (M: { x: number; y: number }) => { const t: number[] = []; for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (Math.max(Math.abs(x), Math.abs(y)) === 4) t.push(M.x + x, M.y + y); return t; };
// (the nearest patch of woods or meadow, cleared of its trees and bushes)
const WILD = new Set<number>([T.Empty, T.Tree, T.Rock, T.BerryBush]);
const wild = (x: number, y: number) => { for (let b = y - 6; b <= y + 6; b++) for (let a = x - 6; a <= x + 6; a++) if (!WILD.has(at(a, b))) return false; return true; };
const M = (() => { for (let d = 14; d < 60; d++) for (let y = -d; y <= d; y++) for (let x = -d; x <= d; x++) if (Math.max(Math.abs(x), Math.abs(y)) === d && wild(tc.x + x, tc.y + y)) return { x: tc.x + x, y: tc.y + y }; throw new Error("no wild ground"); })();
for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) setTile(tileIndex(M.x + x, M.y + y), T.Empty);
setTile(tileIndex(M.x, M.y), T.IronOre);
for (let x = M.x - 5; x < M.x; x++) setTile(tileIndex(x, M.y), T.Road);
ok(put(T.IronMinePost, M.x, M.y), "a mine outside the town");
p.x = (M.x - 5.5) * TS; p.y = (M.y + 1.5) * TS;
on(() => handlePlaceStructure(p, T.Wall, ring(M)));
ok(at(M.x - 4, M.y) === T.Gate && at(M.x + 4, M.y) === T.Wall && at(M.x, M.y - 4) === T.Wall, "a wall round it, with a gate on the road");
const W = room(2, 6);
ok(put(T.CityWatch, W.x, W.y), "a City Watch");
const area: number[] = [];
for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) area.push(M.x + x, M.y + y);
handleZoneEdit(p, { op: "paint", kind: "watch", tiles: area });
const zone = watchZones(0).at(-1)!, men = [0, 1, 2].map((k) => spawnSoldierAt("militia", (M.x - 5.5) * TS, (M.y - 1 + k) * TS, 0)!);
const answer = handleWatchAction(p, { op: "assign", tileX: W.x, tileY: W.y, zoneId: zone.id, ids: men.map((q) => q.id) });
// (One bandit is what this is about: a band that happens to cross the mine is kept off it.)
const thieves = new Set<string>();
const quiet = () => { for (const q of [...mobs.values()]) if (!thieves.has(q.id) && !q.visitor && Math.hypot(q.x / TS - M.x, q.y / TS - M.y) < 14) mobs.delete(q.id); };
step(GAME_DAY_TICKS / 4, () => (quiet(), false));
ok(men.every((q) => q.watch?.zoneId === zone.id && Math.hypot(q.x / TS - M.x, q.y / TS - M.y) < 9), `three militia walk their round there (${answer})`);
const thief = spawnMobAt("banditClubman", M.x - 7, M.y)!;
thieves.add(thief.id);
step(GAME_DAY_TICKS / 4, () => (quiet(), !mobs.has(thief.id)));
ok(!mobs.has(thief.id), "and beat the bandit who comes up the road");
ok(state.townCenters.length > 0 && tileIndicesOf(T.IronMinePost).includes(tileIndex(M.x, M.y)), "town and mine stand");
unseedDice();
console.log(`ALL PASS (${passed})`);
process.exit(0);
