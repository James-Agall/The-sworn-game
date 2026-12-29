// F12 to F15 (prison.ts), in-process on a small map: prisoners in the player's Prison eat from the town stores; fed they
// come over in the set days, hungry they do not; talking every day is quicker, and quicker still for a hero with a name;
// one who has come over becomes a worker or a soldier as the player chooses. Without a cell they get away. Saved.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE, TileType } from "@colony/shared/protocol";
import { PRISON } from "@colony/shared/prison";
import { FOOD_PER_COLONIST_PER_DAY, GAME_DAY_TICKS } from "./src/constants.js";
import { buildingHp, clans, colonists, mobs, players, sites, state } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { applyDailyFoodConsumption, foodDaysNow, spawnVillager, newPerson } from "./src/colonists.js";
import { withClan } from "./src/clans.js";
import { heldBy, lockUp } from "./src/prisonStore.js";
import { prisonAct, prisonInfo, updatePrisons } from "./src/prison.js";
import { handleDialogueChoice, handleInteract, lifeOf } from "./src/herolife.js";
import { buildingInfoFor } from "./src/construction.js";
import { progressForSave, restoreProgress } from "./src/progression.js";
import { isSoldierKind } from "./src/unitKinds.js";
import type { Player } from "./src/types.js";

const W = 60, H = 60, px = (t: number) => (t + 0.5) * TS;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(W * H).fill(-1), explored: new Uint8Array(W * H) });
const sent: any[] = [];
let hero: Player;
const clan = clans[0], held = () => heldBy(clan);
function fresh(renown = 0, food = 1000) {
  for (const m of [colonists, mobs, players, sites, buildingHp] as Map<any, any>[]) m.clear();
  state.tiles.fill(0);
  state.townCenters = [{ id: "tc:0", x: 30, y: 30, level: 1, hp: 500, owner: { clan: 0 } } as any];
  state.tiles[30 * W + 30] = TileType.TownCenter;
  state.tiles[20 * W + 20] = TileType.Prison;
  markTileRegistryStale();
  state.creative = false;
  state.cycleTick = 0;
  delete clan.progress.prison;
  clan.progress.renown = renown;
  for (const k of ["grain", "meat", "fruit"] as const) state.stock[k] = 0;
  state.stock.grain = food;
  state.stock.gold = 1000;
  hero = { id: "hero1", profileKey: "lab", clan: 0, dead: false, hp: 100, x: px(20), y: px(22), input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (t: string) => sent.push(JSON.parse(t)) } } as unknown as Player;
  players.set(hero.id, hero);
  lifeOf(hero).pack = {};
  spawnVillager(state.townCenters[0], newPerson("start"));
}
const lastTalk = () => { const m = [...sent].reverse().find((x) => x.type === "dialogue"); return m.dialogue ?? m; };
// The choice whose label matches, by its place in the list.
const choose = (re: RegExp) => { const list = lastTalk().choices.map((c: any) => c.label ?? c), i = list.findIndex((l: string) => re.test(l)); assert(i >= 0, `${re} in ${list.join(" | ")}`); handleDialogueChoice(hero, i); };
// Days until the first prisoner is ready (at most `max`); `daily` runs each morning.
function days(max: number, daily?: () => void): number {
  for (let d = 0; d < max; d++) {
    withClan(clan, () => applyDailyFoodConsumption());
    daily?.();
    for (let t = 0; t < GAME_DAY_TICKS; t += TICK_RATE) {
      state.cycleTick = d * GAME_DAY_TICKS + t;
      updatePrisons();
      if (held()[0]?.done >= 1) return d + t / GAME_DAY_TICKS;
    }
  }
  return Infinity;
}

// F12: cells and food.
fresh();
const before = withClan(clan, () => foodDaysNow())!;
ok(lockUp(clan, Array(PRISON.CELLS + 2).fill("banditClubman")) === PRISON.CELLS, `a prison holds ${PRISON.CELLS}; the rest find no cell`);
ok(withClan(clan, () => foodDaysNow())! < before, "the food forecast counts them");
const grain = state.stock.grain;
withClan(clan, () => applyDailyFoodConsumption());
ok(grain - state.stock.grain === (1 + PRISON.CELLS) * Math.ceil(FOOD_PER_COLONIST_PER_DAY), `a day's meals: the villager's and the ${PRISON.CELLS} prisoners' (${grain - state.stock.grain})`);
const info = buildingInfoFor(20, 20, hero)!;
ok(info.prison?.cells === PRISON.CELLS && info.prison.held.length === PRISON.CELLS && /Prison/.test(info.name), "the building panel lists them");

// F13: fed they come over in the set days; hungry they do not.
fresh();
lockUp(clan, ["banditClubman"]);
const fed = days(20);
ok(Math.abs(fed - PRISON.CONVERT_DAYS) < 0.1, `fed: over in ${fed.toFixed(1)} days`);
fresh(0, 0);
lockUp(clan, ["banditClubman"]);
ok(days(12) === Infinity && held()[0].hungry && held()[0].done === 0 && prisonInfo(0).hungry === 1, "hungry: not a step closer after 12 days");

// F14: a talk a day, through the dialogue at the prison door; a hero with a name; a gift.
const talkDaily = (gift = false) => () => {
  handleInteract(hero, {});
  choose(/^Speak to /);
  choose(/^Join us\. You/);
  if (gift) choose(/gold\)\.$/);
};
fresh(0); lockUp(clan, ["banditClubman"]);
const talked = days(20, talkDaily());
fresh(PRISON.RENOWN_FULL); lockUp(clan, ["banditClubman"]);
const famed = days(20, talkDaily());
fresh(PRISON.RENOWN_FULL); lockUp(clan, ["banditClubman"]);
const gifted = days(20, talkDaily(true));
ok(talked < fed - 1 && famed < talked - 0.3 && gifted < famed - 0.3, `days to come over: alone ${fed.toFixed(1)}, talked to daily ${talked.toFixed(1)}, by a hero of renown ${famed.toFixed(1)}, with gifts ${gifted.toFixed(1)}`);
fresh(); lockUp(clan, ["banditClubman"]); updatePrisons();
talkDaily()();
const once = held()[0].done;
handleDialogueChoice(hero, 0);
ok(held()[0].done === once, "a second talk the same day changes nothing");

// F15: one a worker, one a soldier.
fresh();
lockUp(clan, ["banditClubman", "banditArcher", "banditElite"]);
updatePrisons();
const [a, b, c] = held();
ok(/not ready/.test(prisonAct(hero, a.id, "worker")) && held().length === 3, "nobody joins before they have come over");
a.done = b.done = 1;
const people = colonists.size;
handleInteract(hero, {});
choose(new RegExp(a.person!.name));
choose(/as a worker/);
prisonAct(hero, b.id, "soldier");
const who = (h: typeof a) => [...colonists.values()].find((x) => x.person?.name === h.person!.name)!;
ok(colonists.size === people + 2 && who(a).kind === "villager" && who(b).kind === "archer" && isSoldierKind(who(b).kind) && held().length === 1, `one a ${who(a).kind}, one an ${who(b).kind}, each with their own name`);
const gold = state.stock.gold;
prisonAct(hero, c.id, "ransom");
ok(state.stock.gold > gold && !held().length, "a prisoner can still be ransomed");

// Saved; and gone with the prison.
fresh();
lockUp(clan, ["banditClubman", "banditArcher"]);
updatePrisons();
const copy = JSON.parse(JSON.stringify(progressForSave(clan)));
restoreProgress(clan, copy);
ok(JSON.stringify(held()) === JSON.stringify(copy.prison) && held().length === 2, "the prisoners are saved");
state.tiles[20 * W + 20] = 0;
markTileRegistryStale();
updatePrisons();
ok(held().length === 2 && held().every((h) => h.at === "hall") && sent.some((m) => /kept at the Town Hall/.test(m.text ?? "")), "without a prison they are kept at the Town Hall");
state.townCenters = [];
updatePrisons();
ok(!held().length && sent.some((m) => /got away/.test(m.text ?? "")), "without a Town Hall either they get away");
console.log(`ALL PASS (${passed})`);
process.exit(0);
