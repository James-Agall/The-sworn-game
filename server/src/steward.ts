// Q4b.4 The steward (a companion role, companionRoles.ts) runs the home town while the host is away. The town's people,
// builders and garrison work on by themselves (nothing is paused); the steward adds what the player would do by hand:
// repairs, and spending on the objective ordered (STEWARD_OBJECTIVES in shared/src/partyLife.ts). It uses the player's
// own handlers and prices, so it can do nothing the player could not. Orders: stewardOrders.ts. A report goes out each morning.
import { TICK_RATE, TILE_SIZE, TileType, type TileType as Tile } from "@colony/shared/protocol";
import { STEWARD_OBJECTIVES, type StewardObjective } from "@colony/shared/partyLife";
import { clanIdAt, forEachClan } from "./clans.js";
import { roleLevel } from "./companionRoles.js";
import { broadcastEvent } from "./net.js";
import { GAME_DAY_TICKS } from "./constants.js";
import { tileIndicesOf } from "./chunks.js";
import { buildingInfoFor, handleUpgradeBuilding, placementCost, upgradePlacementTile } from "./construction.js";
import { handleRepairBuilding, isMilitaryTile } from "./colonists.js";
import { crierLog } from "./crier.js";
import { handleBuyWithGold } from "./economy.js";
import { blacksmithGearTier, forgeCost, forgeQueueBlocker, handleQueueForge } from "./heroes.js";
import { handleTrainUnit, trainGearInStock, trainInfo } from "./people.js";
import { type Clan, buildingHp, colonists, constructionSites, state } from "./state.js";
import { homes, hostAway, nameOf, stewardId, stewardProblem, stewardWork } from "./stewardOrders.js";
import { newTally, STEWARD_LOG, type StewardState } from "./stewardWords.js";
import { ownerAt, tileIndex } from "./tiles.js";
import { isSoldierKind } from "./unitKinds.js";
import { isWorkBuilding } from "./work.js";
import type { Player } from "./types.js";

// The steward looks round this often a day; level 3 and 4 get two things done each time.
export const STEWARD_ROUNDS = 6;
// What is always left in store, and in the treasury (wages).
const RESERVE = 20, RESERVE_GOLD = 60;
const SITES_AT_ONCE = 2, ARMS_SPARE = 6;
// At most this share of the grown people at home under arms.
const ARMY_SHARE = 1 / 3;
export const TAX_PER_ADULT = 0.5;
const REPORT_AT = 60 * TICK_RATE;

const day = () => Math.floor(state.cycleTick / GAME_DAY_TICKS);

// ---- the work ----
// Acts for the clan through the player's handlers; what they say goes nowhere.
function hands(clan: Clan): Player {
  const tc = homes(clan)[0];
  return { id: "steward", clan: clan.id, profileKey: "steward", x: (tc.x + 0.5) * TILE_SIZE, y: (tc.y + 0.5) * TILE_SIZE, hp: 1, dead: false, socket: { readyState: 3, OPEN: 1, send() {} } } as unknown as Player;
}
const spare = (cost: object) => Object.entries(cost as Record<string, number>)
  .every(([k, n]) => !n || ((state.stock as unknown as Record<string, number>)[k] ?? 0) - n >= (k === "gold" ? RESERVE_GOLD : RESERVE));
const TILES = (Object.values(TileType) as unknown[]).filter((t): t is Tile => typeof t === "number");
const own = (tiles: readonly Tile[]) => tiles.flatMap((t) => tileIndicesOf(t).filter((i) => ownerAt(i) === 0).map((i) => ({ x: i % state.WORLD_TILES_X, y: Math.floor(i / state.WORLD_TILES_X), t })))
  .filter((b) => clanIdAt(b.x, b.y) === state.clan.id);
const sitesNow = () => [...constructionSites.values()].filter((s) => clanIdAt(s.tx, s.ty) === state.clan.id).length;

function repairs(me: Player, work: StewardState): string {
  for (const [key] of buildingHp) {
    const [x, y] = key.split(",").map(Number);
    if (ownerAt(tileIndex(x, y)) !== 0 || clanIdAt(x, y) !== state.clan.id) continue;
    const info = buildingInfoFor(x, y);
    if (!info?.repair?.enabled) continue;
    handleRepairBuilding(me, x, y);
    work.tally.repairs++;
    return `repairs begun on the ${info.name}`;
  }
  return "";
}
// The upgrades there are to make, best first: workplaces, then homes and the Town Center; `arms`: the training camps.
function upgrades(arms = false) {
  const sum = (c: object) => Object.values(c as Record<string, number>).reduce((n, v) => n + (v ?? 0), 0);
  return own(TILES.filter((t) => upgradePlacementTile(t) !== null && isMilitaryTile(t) === arms)).map((b) => {
    const cost = placementCost(upgradePlacementTile(b.t)!, b.t, b.x, b.y);
    return { ...b, cost, rank: (isWorkBuilding(b.x, b.y) ? 0 : 1e6) + sum(cost) };
  }).sort((a, b) => a.rank - b.rank || a.y - b.y || a.x - b.x);
}
// The first of them the town can spare the goods for.
function upgrade(me: Player, work: StewardState, arms = false): string {
  if (sitesNow() >= SITES_AT_ONCE) return "";
  for (const b of upgrades(arms)) {
    if (!spare(b.cost)) continue;
    const info = buildingInfoFor(b.x, b.y);
    if (!info?.upgrade?.enabled) continue;
    const n = constructionSites.size;
    handleUpgradeBuilding(me, b.x, b.y);
    if (constructionSites.size === n && buildingInfoFor(b.x, b.y)?.level === info.level) continue;
    work.tally.upgrades++;
    return `an upgrade begun on the ${info.name}`;
  }
  return "";
}
function army(me: Player, work: StewardState): string {
  const folk = [...colonists.values()].filter((c) => (c.clan ?? 0) === state.clan.id && !c.follow && !c.marchWith && c.hp > 0 && !c.person?.child);
  const soldiers = () => [...colonists.values()].filter((c) => (c.clan ?? 0) === state.clan.id && !c.follow && !c.marchWith && c.hp > 0 && isSoldierKind(c.kind)).length, armed = soldiers();
  if (armed + 1 <= folk.length * ARMY_SHARE) {
    // Trained soldiers before militia.
    const posts = own(TILES.filter(isMilitaryTile)).map((b) => ({ ...b, info: trainInfo(b.x, b.y) }))
      .filter((b) => b.info && !b.info.reason && b.info.max > 0).sort((a, b) => Number(!!a.info!.gearOptional) - Number(!!b.info!.gearOptional) || b.info!.level - a.info!.level);
    if (posts.length) {
      const { x, y, info } = posts[0];
      handleTrainUnit(me, x, y, 1);
      if (soldiers() > armed) {
        const tc = homes(state.clan).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
        tc.garrisonWant = (tc.garrisonWant ?? 0) + 1;
        work.tally.soldiers++;
        return `a ${info!.kind === "militia" ? "militiaman" : info!.kind} trained for the garrison`;
      }
    }
  }
  const tiers = [1, 2, 3], slot = trainGearInStock("weapon", tiers) <= trainGearInStock("armour", tiers) ? "weapon" as const : "armour" as const;
  if (trainGearInStock(slot, tiers) < ARMS_SPARE) for (const b of own([TileType.Blacksmith])) {
    if (forgeQueueBlocker(b.x, b.y, slot) || !spare(forgeCost(slot, blacksmithGearTier(b.x, b.y)))) continue;
    handleQueueForge(b.x, b.y, slot);
    work.tally.arms++;
    return slot === "weapon" ? "a weapon ordered at the forge" : "armour ordered at the forge";
  }
  if (state.goldShopBuilt && state.stock.iron < RESERVE * 2 && state.stock.gold >= RESERVE_GOLD * 2) { handleBuyWithGold("iron"); return "iron bought for the forge"; }
  return upgrade(me, work, true);
}
function round(clan: Clan, work: StewardState) {
  const me = hands(clan), acts = Math.max(1, Math.ceil(roleLevel("steward", clan) / 2));
  for (let i = 0; i < acts; i++) {
    const did = repairs(me, work) || (work.objective === "industry" ? upgrade(me, work) : work.objective === "army" ? army(me, work) : "");
    if (!did) return;
    work.today.push(did);
  }
}
function collectTax(clan: Clan, work: StewardState) {
  const adults = [...colonists.values()].filter((c) => (c.clan ?? 0) === clan.id && !!c.person && !c.person.child && !isSoldierKind(c.kind) && c.hp > 0).length;
  const gold = Math.floor(adults * TAX_PER_ADULT * (1 + 0.1 * (Math.max(1, roleLevel("steward", clan)) - 1)));
  if (gold <= 0) return;
  state.stock.gold += gold;
  work.tally.tax += gold;
  work.today.push(`${gold} gold in taxes`);
}

// ---- reports ----
const count = (lines: string[]) => [...new Set(lines)].map((l) => { const n = lines.filter((o) => o === l).length; return n > 1 ? `${l} (${n} times)` : l; });
const label = (o: StewardObjective) => STEWARD_OBJECTIVES.find((d) => d.id === o)!.label;
function report(clan: Clan, work: StewardState) {
  const raid = crierLog().filter((e) => e.clan === clan.id && e.kind === "raidOutcome" && e.tick > state.cycleTick - GAME_DAY_TICKS).at(-1);
  if (raid) work.tally.raids++;
  const did = work.today.length ? count(work.today).join(", ") : work.objective === "steady" ? "nothing needed repair" : idleReason(work.objective);
  const text = `${label(work.objective)}: ${did}.${raid ? ` ${raid.text}` : ""}`;
  work.today = [];
  work.log = [...work.log, { day: day() + 1, text }].slice(-STEWARD_LOG);
  broadcastEvent("crier", `${nameOf(clan)}, steward, sends word. ${text}`);
}
function idleReason(o: StewardObjective) {
  if (o === "army" && !own(TILES.filter(isMilitaryTile)).length) return "we have nowhere to train soldiers";
  if (o === "industry") {
    if (sitesNow() >= SITES_AT_ONCE) return "the builders are still at work";
    const why = upgrades().map((b) => buildingInfoFor(b.x, b.y)?.upgrade?.reason).find((x) => x && x !== "Already at level 3" && x !== "Not enough resources");
    return `no upgrade we can make and spare the goods for${why ? ` (${why})` : ""}`;
  }
  return o === "army" ? "as many under arms as the town can spare, and no arms to forge" : "no taxes yet";
}
export function tallyText(t: StewardState["tally"]): string {
  const n = (k: number, one: string, many = one + "s") => (k ? [`${k} ${k === 1 ? one : many}`] : []);
  return [...n(t.upgrades, "upgrade"), ...n(t.soldiers, "soldier trained", "soldiers trained"), ...n(t.arms, "piece of gear ordered", "pieces of gear ordered"),
    ...(t.tax ? [`${t.tax} gold in taxes`] : []), ...n(t.repairs, "repair"), ...n(t.raids, "raid")].join(", ") || "nothing but the daily work";
}

// Once a second (sim.ts).
export function stepSteward() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  forEachClan((clan) => {
    if (!stewardId(clan)) { if (clan.progress.steward) clan.progress.steward.away = undefined; return; }
    const work = stewardWork(clan), away = hostAway(clan), able = !stewardProblem(clan);
    if (away && able && !work.away) Object.assign(work, { away: true, since: day(), tally: newTally(), today: [], reported: day() });
    else if (work.away && (!away || !able)) {
      work.away = undefined;
      if (!away) broadcastEvent("crier", `${nameOf(clan)}, steward, welcomes you home. While you were away: ${tallyText(work.tally)}.`);
      return;
    }
    if (!work.away) return;
    const into = state.cycleTick % GAME_DAY_TICKS;
    if (into % Math.floor(GAME_DAY_TICKS / STEWARD_ROUNDS) < TICK_RATE) round(clan, work);
    if (work.reported !== day() && into >= REPORT_AT) {
      work.reported = day();
      if (work.objective === "taxes") collectTax(clan, work);
      report(clan, work);
    }
  });
}
