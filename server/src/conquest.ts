// Q4.11 a taken town is yours, with its buildings and people. A town falls as before (its keep razed, sites.ts), and is
// taken by rebuilding the keep (captureSite: every wall, house, shop and field becomes the clan's). Then:
//   - the residents who did not flee (FOLK_STAY of them) stay on: at the town's own posts first (POST_KIND), the rest as
//     free villagers; what is left in its stores goes into the clan's;
//   - it must be held (TownCenter.hold): for HOLD_DAYS dawns a taken town needs `need` soldiers in it (a garrison, Q4.7,
//     or any others). Each dawn without them some of its folk leave; on the HOLD_STRIKES th it rises and is lost: the folk
//     go, the keep is a ruin and the town its own again, to be taken anew. After that it is a town like your others.
import { reignLine } from "./reignLog.js";
import { TILE_SIZE, TileType, type ColonistKind } from "@colony/shared/protocol";
import type { Colonist, ResourceKey, SiteState, TownCenter } from "./types.js";
import { broadcastEvent, broadcastTileUpdate } from "./net.js";
import { clanIdAtIndex } from "./clans.js";
import { isPersonKind, newPerson, settlementStats, spawnColonistForPost, spawnVillager } from "./colonists.js";
import { setTile } from "./chunks.js";
import { colonists, respawnQueue, sites, state } from "./state.js";
import { gameDay } from "./today.js";
import { hired } from "./townLedger.js";
import { inBounds, ownerAt, setOwner, tileIndex } from "./tiles.js";
import { isSoldierKind } from "./unitKinds.js";
import { rebuildSiteGrounds } from "./sites.js";
import { releaseResourceReservation } from "./economy.js";
import { HOLD_DAYS, townTaken } from "./townTaken.js";
import { worldNews } from "./worldNews.js";

export const FOLK_STAY = 0.5;
export const FOLK_MAX = 16;
export { HOLD_DAYS };
export const HOLD_STRIKES = 3;
export const HOLD_SOLDIERS = { min: 3, max: 6, homesPer: 30 };
export const FOLK_LEAVE_PER_DAWN = 2;
const POST_KIND: Partial<Record<TileType, ColonistKind>> = {
  [TileType.BarnPost]: "farmer", [TileType.ChurchPost]: "bishop", [TileType.BuildersGuild]: "builder", [TileType.Bakery]: "artisan", [TileType.Tavern]: "artisan",
  [TileType.Blacksmith]: "artisan", [TileType.TailorShop]: "artisan", [TileType.Brewery]: "artisan", [TileType.Bloomery]: "artisan", [TileType.CharcoalBurner]: "artisan",
};

const inTown = (s: SiteState, x: number, y: number, margin = 0) => x >= s.x0 - margin && x <= s.x1 + margin && y >= s.y0 - margin && y <= s.y1 + margin;
const at = (c: Colonist) => ({ x: Math.floor(c.x / TILE_SIZE), y: Math.floor(c.y / TILE_SIZE) });
export const siteOfTown = (tc: TownCenter) => [...sites.values()].find((s) => s.captured && s.keepX === tc.x && s.keepY === tc.y);

// Its people now: they work there, or are free villagers about the place.
export function folkOf(tc: TownCenter, s: SiteState): Colonist[] {
  return [...colonists.values()].filter((c) => c.hp > 0 && (c.clan ?? 0) === (tc.clan ?? 0) && c.person && isPersonKind(c.kind) && !isSoldierKind(c.kind) && !c.follow && !c.garrison
    && inTown(s, c.postX, c.postY));
}
export function soldiersIn(tc: TownCenter, s: SiteState): number {
  let n = 0;
  for (const c of colonists.values()) if (c.hp > 0 && (c.clan ?? 0) === (tc.clan ?? 0) && isSoldierKind(c.kind) && !c.levyOf && (c.garrison === tc.id || inTown(s, at(c).x, at(c).y, 4))) n++;
  return n;
}

// construction.ts, once the new Town Center `tc` stands on the keep of human town `s`, in the clan's context.
export function takeTown(s: SiteState, tc: TownCenter) {
  const homes = s.homes?.villagers.length ?? 0;
  const folk = s.folk ?? Math.min(32, Math.max(8, homes));
  const stat = settlementStats().find((x) => x.tc === tc);
  let stay = Math.min(FOLK_MAX, Math.round(folk * FOLK_STAY), stat ? Math.max(4, stat.cap - stat.used - stat.pending) : FOLK_MAX);
  const total = stay;
  posts: for (let y = s.y0; y <= s.y1; y++) {
    for (let x = s.x0; x <= s.x1; x++) {
      if (!inBounds(x, y)) continue;
      const i = tileIndex(x, y), kind = POST_KIND[state.tiles[i] as TileType];
      if (!kind || ownerAt(i) !== 0 || clanIdAtIndex(i) !== (tc.clan ?? 0)) continue;
      if (stay > 0) {
        spawnColonistForPost(x, y, kind).person = newPerson("migrated");
        stay--;
      } else if (stay <= 0) break posts;
    }
  }
  for (; stay > 0; stay--) spawnVillager(tc, newPerson("migrated"));
  const got: string[] = [];
  for (const [k, v] of Object.entries(s.stock) as [ResourceKey, number][]) {
    const n = Math.floor(v ?? 0);
    if (n <= 0) continue;
    state.stock[k] = (state.stock[k] ?? 0) + n;
    s.stock[k] = 0;
    got.push(`${n} ${k}`);
  }
  delete s.vassalOf;
  delete s.vassal;
  delete s.war;
  const need = Math.min(HOLD_SOLDIERS.max, HOLD_SOLDIERS.min + Math.floor(homes / HOLD_SOLDIERS.homesPer));
  tc.hold = { until: gameDay() + HOLD_DAYS, need, strikes: 0 };
  reignLine(state.clan.id, `${s.name} is taken`);
  broadcastEvent("milestone", `${s.name} is yours: ${total} of its people stay on${got.length ? `, its stores hold ${got.join(", ")}` : ""}`);
  broadcastEvent("raid", `Hold ${s.name}: keep ${need} soldiers there for ${HOLD_DAYS} days, or its people leave and then rise (Army window, Garrisons)`);
}

townTaken.run = takeTown;

function leaves(c: Colonist) {
  releaseResourceReservation(c);
  hired.delete(c.id);
  colonists.delete(c.id);
}

// The town is lost: its folk and its ground are its own again; the Town Center is gone, the keep a ruin.
function rise(s: SiteState, tc: TownCenter) {
  const clan = tc.clan ?? 0, folk = folkOf(tc, s);
  s.folk = folk.length;
  folk.forEach(leaves);
  for (let i = respawnQueue.length - 1; i >= 0; i--) if (inTown(s, respawnQueue[i].tx, respawnQueue[i].ty)) respawnQueue.splice(i, 1);
  for (const c of colonists.values()) if (c.garrison === tc.id) delete c.garrison;
  state.townCenters = state.townCenters.filter((t) => t !== tc);
  for (let y = s.y0; y <= s.y1; y++) {
    for (let x = s.x0; x <= s.x1; x++) {
      const i = tileIndex(x, y);
      if (inBounds(x, y) && ownerAt(i) === 0 && clanIdAtIndex(i) === clan && state.tiles[i] !== TileType.Empty) setOwner(i, s.num);
    }
  }
  const keep = tileIndex(s.keepX, s.keepY);
  setTile(keep, TileType.RuinedKeep);
  setOwner(keep, s.num);
  broadcastTileUpdate(s.keepX, s.keepY, TileType.RuinedKeep);
  s.captured = false;
  s.owner = null;
  state.ownerVersion++;
  rebuildSiteGrounds();
  reignLine(state.clan.id, `${s.name} rises and is lost`);
  broadcastEvent("death", `${s.name} has risen against you: the town is lost. Its keep can be rebuilt to take it again`);
  worldNews("settlement", `rise:${s.id}`, `${s.name} has risen and thrown out ${clan === 0 ? "your people" : "its new lords"}`, { x: s.keepX, y: s.keepY });
}

// sim.ts at dawn, per clan.
export function holdDawnForClan() {
  for (const tc of state.townCenters.filter((t) => t.hold && (t.clan ?? 0) === state.clan.id)) {
    const s = siteOfTown(tc), h = tc.hold!;
    if (!s) { delete tc.hold; continue; }
    if (soldiersIn(tc, s) >= h.need) {
      if (gameDay() >= h.until) {
        delete tc.hold;
        broadcastEvent("milestone", `The people of ${s.name} accept you: the town no longer needs watching`);
      }
      continue;
    }
    h.strikes++;
    if (h.strikes >= HOLD_STRIKES) { rise(s, tc); continue; }
    const gone = folkOf(tc, s).sort((a, b) => Number(b.kind === "villager") - Number(a.kind === "villager")).slice(0, FOLK_LEAVE_PER_DAWN);
    const names = gone.map((c) => c.person!.name);
    gone.forEach(leaves);
    // A neglected day does not count towards the days it must be held.
    h.until = Math.max(h.until, gameDay() + 1);
    broadcastEvent("raid", `Unrest in ${s.name}: fewer than ${h.need} soldiers there${names.length ? `, and ${names.join(" and ")} left` : ""}. ${HOLD_STRIKES - h.strikes === 1 ? "One more such dawn and it rises" : `${HOLD_STRIKES - h.strikes} more such dawns and it rises`}`);
  }
}
