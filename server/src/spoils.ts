// spoils.ts: Q3b.2 who loots (QUEUE-2026-12-19.md Phase 3b). Builds on Q3b.1 (a killed enemy's body, its gravestone,
// holds the weapon / armour it wore at the condition its fight left them).
// - One party pack (SpoilsState.carry) holds what comes off the field, up to the carry capacity (lootCarryCap).
// - By hand: E next to a body (groundItems.ts tryPickupNearest, after any dropped stack) strips it into the pack; what
//   does not fit stays on the body.
// - After a battle: once a second per hero, the bodies the colony's side made within LOOT_GATHER_RADIUS_TILES are
//   stripped by the troops when no enemy has fought within that radius for LOOT_QUIET_TICKS and one of the hero's
//   followers or the clan's soldiers is there to do it. The best pieces go into the pack first; the rest stays on the
//   bodies, or in a fight at home goes straight to the armoury. Enemies still alive are taken prisoner (captives.ts).
// - The party pack window (client/src/lootPanel.ts, Hero menu): deposit into the colony stock at the Town Center or a
//   storage chest like any goods (condition kept: heroes.ts stockAddPiece), equip (on the hero, tier 2+ as a plain pack
//   item with its condition, or on a chosen soldier, whose old piece goes into the pack) or leave (gone).
// - Bodies holding gear outlast the dawn that clears the other graves (pruneBodiesAtDawn) up to LOOT_BODY_KEEP_TICKS.
// - Q3b.3 both ways (bandLoot.ts): a fallen soldier's body (`fallen`) is gathered like the rest while its side holds
//   the field; with none of its side's fighters near, a band mob near strips it into its band's loot (stripFallen). A
//   hero beaten by a band loses the best BAND_HERO_CARRY_SHARE of the army's carried pieces to it (heroBeaten).
// - Q3b.5 rare pieces (mobLoot.ts, `rare`): hero-only. Deposit puts one in the hero's own pack (heroes.ts grantRareItem),
//   Equip wears it on the hero; no soldier wears one and no trader buys one.
// Cost: nothing unless a body with gear exists; then one pass over the bodies (and, with bodies near a hero, the mobs)
// per hero a second.
import { cellsOf, freeCells, heldBy } from "./prisonStore.js";
import { takeAlong, withHero } from "./captives.js";
import { MARCH } from "@colony/shared/prison";
import { TILE_SIZE, TICK_RATE, cultureName, type ArmourCulture, type BodyGearPiece, type EquipSlot, type LootAct, type LootPieceView, type LootTargetView, type LootView, type MobKind } from "@colony/shared/protocol";
import {
  BAND_HERO_CARRY_SHARE, BAND_STRIP_REACH_TILES, EQUIP_TIERS, LOOT_BODY_KEEP_TICKS, LOOT_BODY_MAX, LOOT_CARRY_HERO, LOOT_CARRY_PER_MULE, LOOT_CARRY_PER_SOLDIER,
  LOOT_CARRY_PER_WAGON, LOOT_GATHER_RADIUS_TILES, LOOT_HAND_REACH_TILES, LOOT_QUIET_TICKS,
  RENOWN_BATTLE_BODIES, RENOWN_BATTLE_MAX,
} from "./constants.js";
import { colonists, gravestones, hearths, mobs, players, sites, state, type Clan } from "./state.js";
import type { Colonist, HearthState, Mob, Player } from "./types.js";
import { clanById, clanOf, clanTownCenters, withClan } from "./clans.js";
import { equipEvent, grantFoundEquipment, grantRareItem, handleEquipItem, rareName, isEquippedKind, mobTakeBetterPiece, pieceCondition, setPieceCondition, stockAddPiece, stockConditions } from "./heroes.js";
import { FOLLOW_MAX, followersOf } from "./followers.js";
import { addRenown, renownOf } from "./renown.js";
import { canBePrisoner, prisonersFrom, ransomOf, RENOWN_PER_FREED } from "./prisoners.js";
import { spawnSoldierAt } from "./creative.js";
import { findAdjacentWalkable } from "./pathfinding.js";
import { tileOfPixel } from "./tiles.js";
import { adjustRelation } from "./sites.js";
import { diploOf, standingTown } from "./diplomacy.js";
import { gameDay } from "./today.js";
import { sendTo } from "./net.js";
import { soldierGearTierCap } from "./soldierLevels.js";
import { isSoldierKind } from "./unitKinds.js";
import { armySoldiers, logisticsOf } from "./armyUpkeep.js";
import { setBodyLooter } from "./groundItems.js";
import { addItem } from "./items.js";
import { emptyWear, packHooks, spoilsOfClan, type SpoilsPiece, type SpoilsState } from "./spoilsData.js";
import { addBandLoot, bandKeyOf, bandLoot, bandLootAtDawn, setHeroBeaten } from "./bandLoot.js";
import { warbands } from "./warbands.js";

type Body = (typeof gravestones)[number];
const holds = (b: Body) => !!b.gear?.length || !!b.carcass;
const RADIUS_PX = LOOT_GATHER_RADIUS_TILES * TILE_SIZE;
const toast = (p: Player, text: string) => sendTo(p, { type: "event", category: "build", text });
const kindLabel = (k: string) => k.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase());
const pieceLabel = (s: { slot: EquipSlot; tier: number; condition: number; rare?: string; culture?: ArmourCulture }) => `${s.rare ? `${rareName(s.rare) ?? "a rare piece"}, ` : s.culture ? `${cultureName(s.culture)} ` : ""}tier ${s.tier} ${s.slot === "weapon" ? "weapon" : "armour"} (${Math.round(s.condition)}%)`;
const GEAR_TIER_KEY: Record<EquipSlot, "armourTier" | "weaponTier"> = { armour: "armourTier", weapon: "weaponTier" };

export function spoilsOf(c: Clan = state.clan): SpoilsState {
  return spoilsOfClan(c);
}
const newPiece = (sp: SpoilsState, p: Omit<SpoilsPiece, "id">): SpoilsPiece => ({ id: `s${sp.next++}`, ...p });
// A body's piece as a spoils piece: what it came off (Q3b.3: a piece a band took is "won back" off the band's body).
const bodyPiece = (sp: SpoilsState, b: Body, g: BodyGearPiece): SpoilsPiece => newPiece(sp, {
  slot: g.slot, tier: g.tier, condition: g.condition, ...(b.id ? { body: b.id } : {}), ...(g.rare ? { rare: g.rare } : {}), ...(g.culture ? { culture: g.culture } : {}),
  from: g.taken ? (b.fallen !== undefined ? g.taken : `${g.taken}, won back`) : kindLabel(b.kind ?? "body").trim(),
});

// Pieces the army can carry: the hero's own, each soldier's back, pack mules and army wagons (Q3.4 logistics).
export function lootCarryCap(c: Clan = state.clan): number {
  const l = logisticsOf(c);
  return withClan(c, () => LOOT_CARRY_HERO + armySoldiers().length * LOOT_CARRY_PER_SOLDIER + l.mules * LOOT_CARRY_PER_MULE + l.wagons * LOOT_CARRY_PER_WAGON);
}

// ---- by hand ----
function nearestBody(p: Player, within = LOOT_HAND_REACH_TILES): Body | null {
  if (p.dead || p.interior) return null;
  let best: Body | null = null, bestD = Math.min(within, LOOT_HAND_REACH_TILES) * TILE_SIZE;
  for (const g of gravestones) {
    if (!holds(g)) continue;
    const d = Math.hypot(g.x - p.x, g.y - p.y);
    if (d <= bestD) { best = g; bestD = d; }
  }
  return best;
}

// Skins the wolves among `bodies`: their meat and hides go to the clan's stores. What it came to, or null with none.
export function skinBodies(clan: Clan, bodies: Body[]): { n: number; meat: number; hide: number } | null {
  const got = { n: 0, meat: 0, hide: 0 };
  for (const b of bodies) {
    if (!b.carcass) continue;
    got.n++; got.meat += b.carcass.meat; got.hide += b.carcass.hide;
    delete b.carcass;
  }
  if (!got.n) return null;
  withClan(clan, () => { state.stock.meat += got.meat; addItem("hide", got.hide); });
  return got;
}
const goodsLabel = (g: { meat: number; hide: number }) => `${g.meat} meat and ${g.hide} hide${g.hide === 1 ? "" : "s"} to your stores`;

// E (groundItems.ts tryPickupNearest): strips the nearest body within reach into the army's carry. True if a body
// was there (even when the carry is full).
export function handLootNearest(p: Player, within?: number): boolean {
  const body = nearestBody(p, within);
  if (!body) return false;
  const skinned = skinBodies(clanOf(p), [body]);
  if (skinned) toast(p, `You skin the wolf: ${goodsLabel(skinned)}`);
  if (!body.gear?.length) return true;
  return withClan(clanOf(p), () => {
    const sp = spoilsOf();
    const room = lootCarryCap() - sp.carry.length;
    if (room <= 0) {
      toast(p, `The party pack is full (${sp.carry.length} pieces): deposit it at your Town Center or a storage chest`);
      return true;
    }
    const taken = body.gear!.splice(0, room);
    for (const g of taken) {
      sp.carry.push(bodyPiece(sp, body, g));
      equipEvent({ type: "loot", slot: g.slot, tier: g.tier, detail: `hand ${body.id ?? ""}` });
    }
    if (!body.gear!.length) delete body.gear;
    toast(p, `You strip the body: ${taken.map(pieceLabel).join(", ")}, into the party pack${body.gear?.length ? " (no room for the rest)" : ""}`);
    sendCounts(clanOf(p));
    return true;
  });
}
setBodyLooter(handLootNearest);

// ---- after a battle ----
const lastFight = new Map<string, number>();
const sentCount = new WeakMap<Player, number>();
// Bodies a won field was counted for already (one the pack had no room for is gathered again later).
const counted = new WeakSet<Body>();

// Bodies of the hero's clan's kills (Q3b.3: and of its own fallen), still holding gear, within the gather radius of the hero.
function bodiesNear(p: Player, clan: number): Body[] {
  const out: Body[] = [];
  for (const g of gravestones) if (holds(g) && (g.clan === clan || g.fallen === clan) && Math.abs(g.x - p.x) <= RADIUS_PX && Math.abs(g.y - p.y) <= RADIUS_PX && Math.hypot(g.x - p.x, g.y - p.y) <= RADIUS_PX) out.push(g);
  return out;
}
// An enemy fighting near the hero: one with a target, or hit within the last two seconds.
function fightingNear(p: Player): boolean {
  for (const m of mobs.values()) {
    if (Math.abs(m.x - p.x) > RADIUS_PX || Math.abs(m.y - p.y) > RADIUS_PX) continue;
    if (m.targetId || state.cycleTick - m.lastDamagedTick < 2 * TICK_RATE) return true;
  }
  return false;
}
function troopsNear(p: Player, clan: number): boolean {
  const near = (c: Colonist) => c.hp > 0 && Math.hypot(c.x - p.x, c.y - p.y) <= RADIUS_PX;
  if (followersOf(p).some(near)) return true;
  for (const c of colonists.values()) if ((c.clan ?? 0) === clan && isSoldierKind(c.kind) && near(c)) return true;
  return false;
}

// The pieces of `bodies` go into the party pack, the best first, while it has room; `home`: the rest to the armoury (a
// rare piece never: it waits on its body). How many went where, and how many stay on the bodies.
export function gatherBodies(clan: Clan, bodies: Body[], home = false): { packed: number; stored: number; left: number } {
  const sp = spoilsOf(clan), got = { packed: 0, stored: 0, left: 0 };
  const all = bodies.flatMap((b) => (b.gear ?? []).map((g) => ({ b, g }))).sort((x, y) => +!!y.g.rare - +!!x.g.rare || y.g.tier - x.g.tier || y.g.condition - x.g.condition);
  let room = lootCarryCap(clan) - sp.carry.length;
  for (const { b, g } of all) {
    if (room > 0) { room--; got.packed++; sp.carry.push(bodyPiece(sp, b, g)); }
    else if (home && !g.rare) { got.stored++; withClan(clan, () => stockAddPiece(g.slot, g.tier, g.condition)); }
    else { got.left++; continue; }
    b.gear!.splice(b.gear!.indexOf(g), 1);
    if (!b.gear!.length) delete b.gear;
  }
  return got;
}

// Q4.8: the beaten human enemies among `bodies` who are still alive, taken prisoner by `p`'s troops. Their bodies leave
// the field, unless nobody had room for their gear: it lies there still.
function takePrisoners(clan: Clan, bodies: Body[], p: { id: string }, at: "hero" | "troop" = "hero"): number {
  const beaten = bodies.filter((b) => b.clan === clan.id && b.fallen === undefined && canBePrisoner(b.kind));
  const taken = beaten.sort((a, b) => (a.gear?.length ?? 0) - (b.gear?.length ?? 0)).slice(0, prisonersFrom(beaten.length));
  if (!taken.length) return 0;
  takeAlong(clan, p, taken.map((b) => ({ kind: b.kind as MobKind, x: b.x, y: b.y })), at);
  for (const b of taken) {
    if (b.gear?.length) b.kind = "prisoner";
    else gravestones.splice(gravestones.indexOf(b), 1);
  }
  return taken.length;
}
// clearing.ts: troops on their own strip the bodies of their side's making within `r` px (at most `room` pieces, the best
// first), skin the wolves and bind the living behind the soldier `by`.
export function gatherForTroops(clan: Clan, at: { x: number; y: number }, r: number, room: number, by: string): { gear: (BodyGearPiece & { from?: string })[]; bound: number } {
  const bodies = gravestones.filter((g) => holds(g) && (g.clan === clan.id || g.fallen === clan.id) && Math.hypot(g.x - at.x, g.y - at.y) <= r);
  skinBodies(clan, bodies);
  const fresh = bodies.filter((b) => b.gear?.length && !counted.has(b));
  const all = bodies.flatMap((b) => (b.gear ?? []).map((g) => ({ b, g }))).sort((x, y) => +!!y.g.rare - +!!x.g.rare || y.g.tier - x.g.tier || y.g.condition - x.g.condition).slice(0, room);
  for (const { b, g } of all) {
    b.gear!.splice(b.gear!.indexOf(g), 1);
    if (!b.gear!.length) delete b.gear;
  }
  const bound = takePrisoners(clan, fresh, { id: by }, "troop");
  for (const b of fresh) counted.add(b);
  addRenown(clan, Math.min(RENOWN_BATTLE_MAX, Math.floor(fresh.length / RENOWN_BATTLE_BODIES)));
  return { gear: all.map(({ b, g }) => ({ ...g, from: kindLabel(b.kind ?? "body").trim() })), bound };
}
const atHome = (p: Player, clan: Clan) => withClan(clan, () => clanTownCenters().some((t) => Math.hypot((t.x + 0.5) * TILE_SIZE - p.x, (t.y + 0.5) * TILE_SIZE - p.y) <= MARCH.HOME_TILES * TILE_SIZE));

// ---- Q3b.3: the other way ----
// The nearest mob within `r` px that can carry loot off (not a shopper or a Creative dummy).
function nearestBandMob(x: number, y: number, r: number): Mob | null {
  let best: Mob | null = null, bestD = r;
  for (const m of mobs.values()) {
    if (m.hp <= 0 || m.visitor || m.creativeNeutral || Math.abs(m.x - x) > r || Math.abs(m.y - y) > r) continue;
    const d = Math.hypot(m.x - x, m.y - y);
    if (d <= bestD) { best = m; bestD = d; }
  }
  return best;
}
// The clan's side holds the field round (x, y): one of its heroes, the heroes' followers or its soldiers is near.
function sideHolds(x: number, y: number, clan: number): boolean {
  const near = (o: { x: number; y: number }) => Math.hypot(o.x - x, o.y - y) <= RADIUS_PX;
  for (const p of players.values()) {
    if ((p.clan ?? 0) !== clan || p.dead) continue;
    if (!p.interior && near(p)) return true;
    if (followersOf(p).some((c) => c.hp > 0 && near(c))) return true;
  }
  for (const c of colonists.values()) if ((c.clan ?? 0) === clan && c.hp > 0 && (isSoldierKind(c.kind) || c.kind === "hero") && near(c)) return true;
  return false;
}
// Fallen soldiers' bodies the enemy holds the field round: a band mob near strips them into its band's loot (as much
// as it has room for; the rest stay on the body). At most STRIP_PER_SECOND bodies a second, round the list.
const STRIP_PER_SECOND = 16;
let stripCursor = 0;
function stripFallen() {
  const fallen = gravestones.filter((g) => g.fallen !== undefined && g.gear?.length);
  if (!fallen.length) return;
  for (let i = 0; i < Math.min(STRIP_PER_SECOND, fallen.length); i++) {
    const b = fallen[stripCursor++ % fallen.length];
    const m = nearestBandMob(b.x, b.y, BAND_STRIP_REACH_TILES * TILE_SIZE);
    if (!m || sideHolds(b.x, b.y, b.fallen!)) continue;
    // Q3b.4: the stripping mob first swaps in a piece that serves it better (its old one goes with the rest).
    b.gear = mobTakeBetterPiece(m, b.gear!);
    const before = b.gear!.length, rest = addBandLoot(bandKeyOf(m), b.gear!);
    if (rest.length === before) continue;
    for (const g of b.gear!) if (!rest.includes(g)) equipEvent({ type: "loot", slot: g.slot, tier: g.tier, detail: `band ${bandKeyOf(m)} ${b.id ?? ""}` });
    if (rest.length) b.gear = rest;
    else delete b.gear;
  }
}

// combat.ts damagePlayer (bandLoot.ts onHeroBeaten): the hero fell with a band near. It takes the best share of the
// army's carried pieces (as many as it has room for). Equipped gear and the hero's pack items are untouched (the pack's
// goods are halved as before, people.ts loseCarriedGoods).
setHeroBeaten((p) => {
  const sp = clanOf(p).progress.spoils;
  if (!sp?.carry.length || p.interior) return;
  const m = nearestBandMob(p.x, p.y, RADIUS_PX);
  if (!m) return;
  const best = [...sp.carry].sort((a, b) => b.tier - a.tier || b.condition - a.condition).slice(0, Math.ceil(sp.carry.length * BAND_HERO_CARRY_SHARE));
  const asBody = new Map(best.map((s) => [{ slot: s.slot, tier: s.tier, condition: s.condition, taken: "your party pack", ...(s.rare ? { rare: s.rare } : {}), ...(s.culture ? { culture: s.culture } : {}) } as BodyGearPiece, s]));
  const rest = new Set(addBandLoot(bandKeyOf(m), [...asBody.keys()]));
  const lost = [...asBody].filter(([g]) => !rest.has(g)).map(([, s]) => s);
  if (!lost.length) return;
  for (const s of lost) sp.carry.splice(sp.carry.indexOf(s), 1);
  toast(p, `The enemy takes ${lost.length} piece${lost.length === 1 ? "" : "s"} from the party pack: beat that band to win them back`);
  sendCounts(clanOf(p));
});

// Once a second (sim.ts): each hero near bodies of their side's making gathers them when the field is quiet.
export function updateSpoils() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  const anyBody = gravestones.some(holds);
  if (anyBody) stripFallen();
  for (const p of players.values()) {
    const clan = clanOf(p);
    const count = waitingCount(clan);
    if (sentCount.get(p) !== count) { sentCount.set(p, count); sendTo(p, { type: "loot", count }); }
    if (!anyBody || p.dead || p.interior) continue;
    const bodies = bodiesNear(p, clan.id);
    if (!bodies.length) { lastFight.delete(p.id); continue; }
    if (fightingNear(p) || !lastFight.has(p.id)) { lastFight.set(p.id, state.cycleTick); continue; }
    if (state.cycleTick - lastFight.get(p.id)! < LOOT_QUIET_TICKS || !troopsNear(p, clan.id)) continue;
    const skinned = skinBodies(clan, bodies);
    if (skinned) toast(p, `Your troops skin ${skinned.n === 1 ? "the wolf" : `${skinned.n} wolves`}: ${goodsLabel(skinned)}`);
    const stripped = bodies.filter((b) => b.gear?.length), fresh = stripped.filter((b) => !counted.has(b));
    const got = gatherBodies(clan, stripped, atHome(p, clan)), held = takePrisoners(clan, fresh, p);
    for (const b of fresh) counted.add(b);
    lastFight.delete(p.id);
    if (!got.packed && !got.stored && !fresh.length) continue;
    // Q3b.6: a won field adds to the clan's renown.
    const fame = addRenown(clan, Math.min(RENOWN_BATTLE_MAX, Math.floor(fresh.length / RENOWN_BATTLE_BODIES)));
    const did = [
      ...(got.packed ? [`${got.packed} piece${got.packed === 1 ? "" : "s"} of gear go into the party pack`] : []),
      ...(got.stored ? [`${got.stored} go${got.stored === 1 ? "es" : ""} to the armoury`] : []),
      ...(got.left ? [`the pack is full, so ${got.left} stay${got.left === 1 ? "s" : ""} on the field`] : []),
      ...(held ? [`${held} prisoner${held === 1 ? " follows" : "s follow"} you bound`] : []),
    ];
    toast(p, `${fresh.length ? "The battle is over" : "Your troops strip the field"}: ${did.join("; ")}${fame ? ` (renown +${fame})` : ""}`);
    sendCounts(clan);
  }
}

// At dawn (sim.ts, in place of clearing every grave): only bodies still holding gear or a carcass stay, LOOT_BODY_KEEP_TICKS at
// most, the newest LOOT_BODY_MAX.
export function pruneBodiesAtDawn() {
  // Q3b.3: bands gone from the world lose their loot; the rest wears a little.
  bandLootAtDawn((id) => warbands.has(id));
  const keep = gravestones.filter((g) => holds(g) && state.cycleTick - (g.t ?? -Infinity) < LOOT_BODY_KEEP_TICKS);
  // Over the limit, wolves go before gear.
  keep.sort((a, b) => +!!a.gear?.length - +!!b.gear?.length);
  gravestones.length = 0;
  gravestones.push(...keep.slice(-LOOT_BODY_MAX));
}

// ---- the party pack window ----
// The number the Hero menu shows: the pieces in the pack and the prisoners walking with the hero.
const waitingCount = (clan: Clan) => (clan.progress.spoils?.carry.length ?? 0) + withHero(clan).length;
function sendCounts(clan: Clan) {
  const count = waitingCount(clan);
  for (const p of players.values()) if (clanOf(p) === clan && sentCount.get(p) !== count) { sentCount.set(p, count); sendTo(p, { type: "loot", count }); }
}
const wearsStockGear = (c: Colonist) => isEquippedKind(c.kind) || c.kind === "militia";
// Who a piece can be equipped on: the hero, then the hero's followers and the clan's soldiers near (24 at most).
function equipTargets(p: Player): Colonist[] {
  const out = followersOf(p).filter(wearsStockGear);
  const seen = new Set(out.map((c) => c.id));
  for (const c of colonists.values()) {
    if (out.length >= 24) break;
    if (seen.has(c.id) || (c.clan ?? 0) !== (p.clan ?? 0) || c.hp <= 0 || c.levyOf || !wearsStockGear(c)) continue;
    if (Math.hypot(c.x - p.x, c.y - p.y) <= RADIUS_PX) out.push(c);
  }
  return out.slice(0, 24);
}
const unitLabel = (c: Colonist) => {
  const g = (slot: EquipSlot) => (c[GEAR_TIER_KEY[slot]] ? `T${c[GEAR_TIER_KEY[slot]]} ${Math.round(pieceCondition(c, slot))}%` : "none");
  return `${kindLabel(c.kind).trim()} ${c.id.replace(/\D/g, "").slice(-3)} (wears up to T${soldierGearTierCap(c)}; armour ${g("armour")}, weapon ${g("weapon")})`;
};
const view = (s: SpoilsPiece): LootPieceView => ({ id: s.id, slot: s.slot, tier: s.tier, condition: Math.round(s.condition), from: s.from, ...(s.rare ? { name: rareName(s.rare) ?? "Rare piece" } : {}), ...(s.culture ? { culture: s.culture } : {}) });
const order = (a: SpoilsPiece, b: SpoilsPiece) => (a.slot === b.slot ? 0 : a.slot === "weapon" ? -1 : 1) || b.tier - a.tier || b.condition - a.condition;

export function lootView(p: Player, result?: string, atStore = false): LootView {
  return withClan(clanOf(p), () => {
    const sp = spoilsOf(), held = withHero(state.clan).map((h) => h.kind);
    const targets: LootTargetView[] = [{ id: "hero", label: "Yourself (tier 2+)" }, ...equipTargets(p).map((c) => ({ id: c.id, label: unitLabel(c) }))];
    return {
      atStore, carried: [...sp.carry].sort(order).map(view), carryCap: lootCarryCap(), targets,
      stock: { armour: [...state.equipment.armour], weapon: [...state.equipment.weapon] },
      // Q3b.4: worn pieces in the armoury and the army's repair kits.
      stockWorn: { armour: state.equipment.armour.map((_, i) => stockConditions("armour", i + 1).length), weapon: state.equipment.weapon.map((_, i) => stockConditions("weapon", i + 1).length) },
      kits: sp.kits ?? 0, ...(result ? { result } : {}),
      // Q4.8: the prisoners walking with the hero.
      ...(held.length ? { captives: { n: held.length, who: prisonerNames(held), ransom: ransomOf(held) } } : {}),
      renown: renownOf(state.clan), freeCells: freeCells(state.clan), cells: cellsOf(state.clan.id),
    };
  });
}

// Equips one piece; "" when done, else why not.
function equipPiece(p: Player, s: SpoilsPiece, to: string, sp: SpoilsState): string {
  // Q3b.5: a rare piece is the hero's alone (a soldier's kit counts tiers only).
  if (s.rare) {
    if (to !== "hero") return "A rare piece is for a hero: wear it yourself or put it in your own pack";
    const item = grantRareItem(p, s.rare, s.condition);
    if (!item) return "Your pack is full";
    handleEquipItem(p, item.id, item.slot === "weapon" ? "weapon" : "chest");
    return "";
  }
  if (to === "hero") {
    if (s.tier < 2) return "Wood and leather are soldiers' kit: give it to a soldier or deposit it";
    const item = grantFoundEquipment(p, s.slot === "weapon" ? "weapon" : "chest", Math.min(3, s.tier - 1) as 1 | 2 | 3, undefined, s.culture);
    if (!item) return "Your pack is full";
    if (s.condition < 100) item.condition = s.condition;
    handleEquipItem(p, item.id, s.slot === "weapon" ? "weapon" : "chest");
    return "";
  }
  const c = colonists.get(to);
  if (!c || c.hp <= 0 || (c.clan ?? 0) !== (p.clan ?? 0) || !wearsStockGear(c) || !equipTargets(p).includes(c)) return "That soldier is not with you";
  if (s.tier > soldierGearTierCap(c)) return `That soldier wears up to tier ${soldierGearTierCap(c)} at their level`;
  const key = GEAR_TIER_KEY[s.slot];
  const cur = c[key] ?? 0;
  if (cur > 0) sp.carry.push(newPiece(sp, { slot: s.slot, tier: cur, condition: pieceCondition(c, s.slot), from: `${kindLabel(c.kind).trim()}'s old kit` }));
  c[key] = s.tier;
  setPieceCondition(c, s.slot, s.condition);
  if (s.slot === "weapon") c.unarmed = undefined;
  equipEvent({ type: "pickup", id: c.id, slot: s.slot, tier: s.tier, detail: `loot ${cur}->${s.tier}` });
  return "";
}

const STORE_WHY = "Stand next to your Town Center or a storage chest to deposit";
// Everything into the armoury; rare pieces into the hero's own pack while it has room. What happened, in words.
function depositPack(p: Player): string {
  return withClan(clanOf(p), () => {
    const sp = spoilsOf(), left = sp.carry.filter((s) => s.rare && !grantRareItem(p, s.rare, s.condition));
    const plain = sp.carry.filter((s) => !s.rare), n = sp.carry.length - left.length;
    for (const s of plain) stockAddPiece(s.slot, s.tier, s.condition);
    sp.carry.splice(0, sp.carry.length, ...left);
    sendCounts(state.clan);
    if (!n) return left.length ? "Your own pack is full" : "The party pack is empty";
    return `${n} piece${n === 1 ? "" : "s"} ${n > plain.length ? "deposited (rare pieces to your own pack)" : "deposited in the armoury"}${left.length ? "; your own pack is full for the rest" : ""}`;
  });
}
packHooks.deposit = depositPack;
// `atStore`: the hero stands where goods can be deposited (herolife.ts nearOwnStore).
export function handleLootAct(p: Player, msg: { act?: unknown; id?: unknown; to?: unknown }, atStore = false) {
  const act = msg.act as LootAct;
  if (act === "close") return;
  if (act === "open") return sendTo(p, { type: "loot", view: lootView(p, undefined, atStore) });
  const clan = clanOf(p);
  const result = withClan(clan, (): string => {
    const sp = spoilsOf();
    if (act === "ransom" || act === "free") return settlePrisoners(act);
    if (act === "depositAll") return atStore ? depositPack(p) : STORE_WHY;
    const idx = sp.carry.findIndex((s) => s.id === msg.id), s = sp.carry[idx];
    if (!s) return "That piece is gone";
    if (act === "deposit") {
      if (s.rare) {
        if (!grantRareItem(p, s.rare, s.condition)) return "Your own pack is full";
        sp.carry.splice(idx, 1);
        return `${pieceLabel(s)} put in your own pack`;
      }
      if (!atStore) return STORE_WHY;
      sp.carry.splice(idx, 1);
      stockAddPiece(s.slot, s.tier, s.condition);
      return `${pieceLabel(s)} deposited in the armoury`;
    }
    if (act === "leave") {
      sp.carry.splice(idx, 1);
      return `${pieceLabel(s)} left on the field`;
    }
    if (act === "equip") {
      if (typeof msg.to !== "string") return "Choose who wears it";
      sp.carry.splice(idx, 1);
      const why = equipPiece(p, s, msg.to, sp);
      if (why) {
        sp.carry.splice(idx, 0, s);
        return why;
      }
      return `${pieceLabel(s)} equipped`;
    }
    return "";
  });
  sendCounts(clan);
  sendTo(p, { type: "loot", view: lootView(p, result || undefined, atStore) });
}

// ---- Q4.8 prisoners ----
function prisonerNames(kinds: MobKind[]): string {
  const count = new Map<string, number>();
  for (const k of kinds) { const l = kindLabel(k).trim(); count.set(l, (count.get(l) ?? 0) + 1); }
  return [...count].map(([l, n]) => `${n} ${l}`).join(", ");
}
// Those walking with the hero: ransomed (gold now) or let go (renown). One by one at the Town Hall or Prison (prison.ts).
function settlePrisoners(act: "ransom" | "free"): string {
  const held = withHero(state.clan);
  if (!held.length) return "They have gone";
  state.clan.progress.prison = heldBy(state.clan).filter((h) => !held.includes(h));
  const label = `${held.length} prisoner${held.length === 1 ? "" : "s"}`;
  if (act === "free") return `${label} let go: renown +${addRenown(state.clan, RENOWN_PER_FREED * held.length)}`;
  const gold = ransomOf(held.map((h) => h.kind));
  state.stock.gold += gold;
  return `${label} ransomed for ${gold} gold`;
}

// Test hook / tests: the spoils of a clan and the bodies with gear.
export function spoilsDebug(clanId = 0) {
  const sp = clanById(clanId).progress.spoils;
  return {
    carry: structuredClone(sp?.carry ?? []), wear: structuredClone(sp?.wear ?? emptyWear()),
    bodies: gravestones.filter((g) => g.gear?.length).map((g) => ({ id: g.id, x: g.x, y: g.y, clan: g.clan, fallen: g.fallen, gear: structuredClone(g.gear!) })),
    bands: Object.fromEntries(Array.from(bandLoot, ([k, l]) => [k, structuredClone(l)])),
    captives: structuredClone(heldBy(clanById(clanId))), renown: clanById(clanId).progress.renown ?? 0,
    tiers: EQUIP_TIERS,
  };
}
export function resetSpoilsTimers() {
  lastFight.clear();
  stripCursor = 0;
}
