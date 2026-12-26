// Q7.7: how camps and forts fight at home: hold the gap in the walls, sally at engines and archers, let them into the camp and
// close in, a last stand round the fire. In-process on a hand-built map: real garrisons judged by the real regiment pass.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { colonists, mobs, players, raidGroups, regiments, sites, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { MORALE_MAX, TACTICS_EVAL_TICKS } from "./src/constants.js";
import { createRaidMob, sideRaids } from "./src/raids.js";
import { spawnColonistForPost } from "./src/colonists.js";
import { updateMob } from "./src/mobs.js";
import { updateRegiments } from "./src/tactics.js";
import { stepGroupTactic } from "./src/groupTactics/index.js";
import { findBreach } from "./src/groupTactics/garrison.js";
import type { Mob, SiteState } from "./src/types.js";

const W = 80, H = 60, HX = 30, HY = 30;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const px = (t: number) => (t + 0.5) * TILE_SIZE;
const far = (a: { x: number; y: number }, tx: number, ty: number) => Math.hypot(a.x - px(tx), a.y - px(ty)) / TILE_SIZE;

function world(walls: "none" | "whole" | "gap", difficulty: typeof state.difficulty = "normal") {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  colonists.clear(); mobs.clear(); players.clear(); raidGroups.clear(); sideRaids.clear(); regiments.clear(); sites.clear();
  markTileRegistryStale();
  state.townCenters = []; state.cycleTick = 1000; state.testPlayersIgnored = true; state.difficulty = difficulty; state.testMoraleFrozen = false;
  if (walls !== "none") for (let d = -7; d <= 7; d++) for (const [x, y] of [[HX + d, HY - 7], [HX + d, HY + 7], [HX - 7, HY + d], [HX + 7, HY + d]]) if (walls === "whole" || x !== HX + 7 || y < HY || y > HY + 1) setTile(y * W + x, T.Wall);
  sites.set("s1", { id: "s1", kind: "fort", faction: "bandit", name: "Blackthorn", x0: HX - 7, y0: HY - 7, x1: HX + 7, y1: HY + 7, keepX: HX, keepY: HY, homeX: px(HX), homeY: px(HY), tier: 1 } as unknown as SiteState);
}
const guard = (kind: Mob["kind"], tx: number, ty: number) => {
  const m = createRaidMob(kind, { x: tx, y: ty }, "none", false);
  Object.assign(m, { groupId: null, regimentId: undefined, raidClan: undefined, siteId: "s1", siteKind: "fort", guardianActive: true, passive: false });
  return m;
};
const soldier = (kind: "knight" | "archer" | "catapult", tx: number, ty: number, hp = 100) => {
  const c = spawnColonistForPost(tx, ty, kind as "knight");
  Object.assign(c, { x: px(tx), y: px(ty), hp, maxHp: hp, clan: 0 });
  return c;
};
const evaluate = () => { state.cycleTick = Math.ceil((state.cycleTick + 1) / TACTICS_EVAL_TICKS) * TACTICS_EVAL_TICKS; updateRegiments(); return regiments.get("s1")!; };
// Only the plan moves them (the fighting itself is mobs.ts's).
const walk = (ms: Mob[], seconds: number) => { const reg = regiments.get("s1")!; for (let i = 0; i < seconds * TICK_RATE; i++) { state.cycleTick++; for (const m of ms) stepGroupTactic(reg, m, 1 / TICK_RATE); } };

// ---- a fort with its wall broken: they close up behind the gap ----
world("gap");
{
  const b = findBreach({ x: HX, y: HY }, { x: HX + 11, y: HY });
  ok(b?.tile.x === HX + 7 && b.in.x === -1, `the gap in the east wall is found, inside is west (${JSON.stringify(b)})`);
  const g = [0, 1, 2, 3].map((i) => guard("banditClubman", HX - 2 + i, HY + 3)).concat([guard("banditArcher", HX, HY - 3)]);
  for (let i = 0; i < 4; i++) soldier("knight", HX + 10, HY - 1 + i, 60);
  const reg = evaluate();
  ok(reg.plan?.id === "hold_breach", `fort, wall broken: ${reg.plan?.id} (${reg.plan?.reason}, odds ${reg.ratio.toFixed(2)})`);
  walk(g, 6);
  const melee = g.filter((m) => m.melee), archer = g.find((m) => !m.melee);
  ok(melee.every((m) => m.x < px(HX + 7) && far(m, HX + 7, HY) < 4), `the fighters stand just inside it, none in it (${melee.map((m) => far(m, HX + 7, HY).toFixed(1))})`);
  if (archer) ok(far(archer, HX + 7, HY) > Math.max(...melee.map((m) => far(m, HX + 7, HY))) - 0.1, "the archer stands behind them");
}
// ---- a fort shot at from outside ----
world("gap");
{
  const g = Array.from({ length: 8 }, (_, i) => guard("banditClubman", HX - 3 + (i % 4), HY - 1 + (i >> 2)));
  const engine = soldier("catapult", HX + 9, HY + 1, 80);
  soldier("archer", HX + 9, HY - 1, 40);
  const reg = evaluate();
  ok(reg.plan?.id === "sally", `an engine outside the walls: ${reg.plan?.id} (${reg.plan?.reason}, odds ${reg.ratio.toFixed(2)})`);
  const out = g.filter((m) => m.tactic === "flank");
  ok(out.length >= 2 && out.length <= 4 && out.every((m) => m.flankTargetId === engine.id), `${out.length} of 8 run at the engine, the rest keep home`);
  for (const m of out) m.tactic = null;
  ok(evaluate().plan?.id !== "sally", "struck: it ends, and there is one sally");
}
world("gap", "easy");
{
  for (let i = 0; i < 8; i++) guard("banditClubman", HX - 3 + (i % 4), HY - 1 + (i >> 2));
  soldier("catapult", HX + 9, HY + 1, 80);
  ok(evaluate().plan?.id !== "sally", "easy: no sally");
}
// ---- an open camp: let them in, then close from both sides ----
world("none");
{
  const g = Array.from({ length: 8 }, (_, i) => guard("banditClubman", HX - 2 + (i % 4), HY - 1 + (i >> 2)));
  const foes = Array.from({ length: 5 }, (_, i) => soldier("knight", HX + 9, HY - 2 + i, 100));
  const reg = evaluate();
  ok(reg.plan?.id === "lure_in", `an open camp: ${reg.plan?.id} (${reg.plan?.reason}, odds ${reg.ratio.toFixed(2)})`);
  walk(g, 6);
  const n = g.filter((m) => m.y < px(HY - 2)).length, s = g.filter((m) => m.y > px(HY + 2)).length;
  ok(n === 4 && s === 4, `half wait on each side of the fire (${n} north, ${s} south)`);
  foes.forEach((c, i) => Object.assign(c, { x: px(HX + 1), y: px(HY - 1 + (i % 3)) }));
  const after = evaluate();
  ok(after.plan?.id !== "lure_in" && after.usedOnce?.includes("lure_in"), `the enemy at the fire: they strike (${after.plan?.id})`);
}
// ---- what is left of them ----
world("none");
{
  const g = Array.from({ length: 8 }, (_, i) => guard("banditClubman", HX - 2 + (i % 4), HY - 1 + (i >> 2)));
  for (let i = 0; i < 6; i++) soldier("knight", HX + 5, HY - 3 + i, 140);
  let reg = evaluate();
  for (const m of g.slice(0, 4)) mobs.delete(m.id);
  reg.morale = 35;
  reg = evaluate();
  ok(reg.plan?.id === "last_stand" && !reg.routed && reg.morale > 45, `half of them dead, at home: ${reg.plan?.id}, morale ${reg.morale.toFixed(0)}`);
  walk(g.slice(4), 5);
  ok(g.slice(4).every((m) => far(m, HX, HY) <= 2.8), "the rest stand round the fire");
}
// ---- the whole fight, seeded: the garrison really fights by them, and it does not hang about for ever ----
for (const [walls, wants] of [["none", ["lure_in"]], ["gap", ["hold_breach", "sally"]]] as const) {
  world(walls);
  const rnd = Math.random; let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const g = Array.from({ length: 9 }, (_, i) => guard("banditClubman", HX - 2 + (i % 3), HY - 1 + Math.floor(i / 3)));
  const foes = Array.from({ length: 5 }, (_, i) => soldier("knight", HX + 14, HY - 2 + i, 160));
  const seen = new Set<string>();
  let hurt = 0;
  for (let i = 0; i < 60 * TICK_RATE && mobs.size && foes.some((c) => c.hp > 0); i++) {
    state.cycleTick++;
    updateRegiments();
    const id = regiments.get("s1")?.plan?.id;
    if (id) seen.add(id);
    for (const m of [...mobs.values()]) updateMob(m, 1 / TICK_RATE);
    // The attackers simply walk to the fire and hit what is near.
    for (const c of foes) {
      if (c.hp <= 0) continue;
      const near = g.filter((m) => m.hp > 0 && mobs.has(m.id)).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
      if (near && Math.hypot(near.x - c.x, near.y - c.y) < TILE_SIZE * 1.4) { if (i % 20 === 0) { near.hp -= 12; hurt++; if (near.hp <= 0) mobs.delete(near.id); } continue; }
      const t = c.x > px(HX + 6) ? { x: px(HX + 6), y: px(HY) } : { x: px(HX), y: px(HY) }, d = Math.hypot(t.x - c.x, t.y - c.y) || 1;
      c.x += ((t.x - c.x) / d) * Math.min(d, 3); c.y += ((t.y - c.y) / d) * Math.min(d, 3);
    }
  }
  Math.random = rnd;
  ok(wants.some((x) => seen.has(x)), `${walls === "none" ? "camp" : "fort"} fight: used ${[...seen].join(", ")}; ${mobs.size} of 9 guards left, ${foes.filter((c) => c.hp > 0).length} of 5 attackers, ${hurt} blows`);
  ok(hurt > 0 && foes.some((c) => c.hp < 160), "and it was a fight on both sides");
}
console.log(`${passed} passed`);
process.exit(0);
