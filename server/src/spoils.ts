// spoils.ts: Q3b.2 who loots (QUEUE-2026-12-19.md Phase 3b). Builds on Q3b.1 (a killed enemy's body, its gravestone,
// holds the weapon / armour it wore at the condition its fight left them).
// - By hand: E next to a body (groundItems.ts tryPickupNearest, after any dropped stack) strips it; its pieces go
//   with the army (carried), as many as the carry capacity takes; the rest stay on the body.
// - After a battle: once a second per hero, the bodies the colony's side made within LOOT_GATHER_RADIUS_TILES are
//   gathered by the troops onto the clan's loot pile when no enemy has fought within that radius for LOOT_QUIET_TICKS
//   and one of the hero's followers or the clan's soldiers is there to do it. Each piece leaves its body as it goes
//   to the pile or the carry, so nothing is counted twice.
// - The loot screen (client/src/lootPanel.ts) sorts each piece: keep (into the colony stock, its condition kept:
//   heroes.ts stockAddPiece), equip (on the hero, tier 2+ as a plain pack item with its condition, or on a chosen
//   soldier, whose old piece comes back onto the pile), carry (with the army) or leave (left on the field: gone).
// - Bodies holding gear outlast the dawn that clears the other graves (pruneBodiesAtDawn) up to LOOT_BODY_KEEP_TICKS.
// - Q3b.3 both ways (bandLoot.ts): a fallen soldier's body (`fallen`) is gathered like the rest while its side holds
//   the field; with none of its side's fighters near, a band mob near strips it into its band's loot (stripFallen). A
//   hero beaten by a band loses the best BAND_HERO_CARRY_SHARE of the army's carried pieces to it (heroBeaten).
// - Q3b.5 rare pieces (mobLoot.ts, `rare`): hero-only. Keep puts one in the hero's pack (heroes.ts grantRareItem),
//   Equip wears it on the hero; no soldier wears one and no trader buys one.
// Cost: nothing unless a body with gear exists; then one pass over the bodies (and, with bodies near a hero, the mobs)
// per hero a second.
import { TILE_SIZE, TICK_RATE, cultureName, type ArmourCulture, type BodyGearPiece, type EquipSlot, type LootAct, type LootPieceView, type LootTargetView, type LootView, type MobKind } from "@colony/shared/protocol";
import {
  BAND_HERO_CARRY_SHARE, BAND_STRIP_REACH_TILES, EQUIP_TIERS, LOOT_BODY_KEEP_TICKS, LOOT_BODY_MAX, LOOT_CARRY_HERO, LOOT_CARRY_PER_MULE, LOOT_CARRY_PER_SOLDIER,
  LOOT_CARRY_PER_WAGON, LOOT_GATHER_RADIUS_TILES, LOOT_HAND_REACH_TILES, LOOT_PILE_MAX, LOOT_QUIET_TICKS,
  RAID_RETURN_SECONDS, RELATION_CAPTIVES_MAX, RELATION_PER_CAPTIVE, RENOWN_BATTLE_BODIES, RENOWN_BATTLE_MAX, RENOWN_PER_CAPTIVE,
} from "./constants.js";
import { clans, colonists, gravestones, hearths, mobs, players, sites, state, type Clan } from "./state.js";
import type { Colonist, HearthState, Mob, Player } from "./types.js";
import { clanById, clanOf, withClan } from "./clans.js";
import { equipEvent, grantFoundEquipment, grantRareItem, handleEquipItem, rareName, isEquippedKind, mobTakeBetterPiece, pieceCondition, setPieceCondition, stockAddPiece, stockConditions } from "./heroes.js";
import { FOLLOW_MAX, followersOf } from "./followers.js";
import { addRenown, renownOf } from "./renown.js";
import { settleCaptives } from "./people.js";
import { canBePrisoner, prisonersFrom, prisonerTroop, ransomOf, RENOWN_PER_FREED } from "./prisoners.js";
import { spawnSoldierAt } from "./creative.js";
import { findAdjacentWalkable } from "./pathfinding.js";
import { tileOfPixel } from "./tiles.js";
import { adjustRelation } from "./sites.js";
import { diploOf, standingTown } from "./diplomacy.js";
import { gameDay } from "./today.js";
import { broadcastEvent, sendTo } from "./net.js";
import { soldierGearTierCap } from "./soldierLevels.js";
import { isSoldierKind } from "./unitKinds.js";
import { armySoldiers, logisticsOf } from "./armyUpkeep.js";
import { setBodyLooter } from "./groundItems.js";
import { addItem } from "./items.js";
import { emptyWear, spoilsOfClan, type CaptiveGroup, type SpoilsPiece, type SpoilsState } from "./spoilsData.js";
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
      toast(p, `The army carries all it can (${sp.carry.length} pieces): sort the spoils first`);
      return true;
    }
    const taken = body.gear!.splice(0, room);
    for (const g of taken) {
      sp.carry.push(bodyPiece(sp, body, g));
      equipEvent({ type: "loot", slot: g.slot, tier: g.tier, detail: `hand ${body.id ?? ""}` });
    }
    if (!body.gear!.length) delete body.gear;
    toast(p, `You strip the body: ${taken.map(pieceLabel).join(", ")}, carried with the army${body.gear?.length ? " (no room for the rest)" : ""}`);
    sendCounts(clanOf(p));
    return true;
  });
}
setBodyLooter(handLootNearest);

// ---- after a battle ----
const lastFight = new Map<string, number>();
const sentCount = new WeakMap<Player, number>();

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

// Moves every piece of `bodies` onto the clan's pile (up to LOOT_PILE_MAX). Returns how many moved.
export function gatherBodies(clan: Clan, bodies: Body[]): number {
  const sp = spoilsOf(clan);
  let n = 0;
  for (const b of bodies) {
    while (b.gear?.length && sp.pile.length < LOOT_PILE_MAX) {
      const g = b.gear.shift()!;
      sp.pile.push(bodyPiece(sp, b, g));
      n++;
    }
    if (b.gear && !b.gear.length) delete b.gear;
  }
  return n;
}

// Q4.8: the beaten human enemies among `bodies` who are still alive, taken prisoner by `p`'s troops. Call after
// gatherBodies: they were stripped like the rest; their bodies leave the field.
function takePrisoners(clan: Clan, bodies: Body[], p: Player): number {
  const beaten = bodies.filter((b) => b.clan === clan.id && b.fallen === undefined && canBePrisoner(b.kind) && !b.gear?.length);
  const taken = beaten.slice(0, prisonersFrom(beaten.length));
  if (!taken.length) return 0;
  const sp = spoilsOf(clan), at = tileOfPixel(p.x, p.y);
  for (const b of taken) gravestones.splice(gravestones.indexOf(b), 1);
  (sp.captives ??= []).push({ id: `c${sp.next++}`, n: taken.length, enemy: taken.map((b) => b.kind as MobKind), hearth: "", x: at.x, y: at.y, from: "the battle", by: p.id, shown: true });
  return taken.length;
}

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
  const asBody = new Map(best.map((s) => [{ slot: s.slot, tier: s.tier, condition: s.condition, taken: "your army's carry", ...(s.rare ? { rare: s.rare } : {}), ...(s.culture ? { culture: s.culture } : {}) } as BodyGearPiece, s]));
  const rest = new Set(addBandLoot(bandKeyOf(m), [...asBody.keys()]));
  const lost = [...asBody].filter(([g]) => !rest.has(g)).map(([, s]) => s);
  if (!lost.length) return;
  for (const s of lost) sp.carry.splice(sp.carry.indexOf(s), 1);
  toast(p, `The enemy takes ${lost.length} piece${lost.length === 1 ? "" : "s"} the army carried: beat that band to win them back`);
  sendCounts(clanOf(p));
});

// Once a second (sim.ts): each hero near bodies of their side's making gathers them when the field is quiet.
export function updateSpoils() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  for (const clan of clans) if (clan.progress.spoils?.captives?.length) stepCaptivesHome(clan);
  const anyBody = gravestones.some(holds);
  if (anyBody) stripFallen();
  for (const p of players.values()) {
    const clan = clanOf(p);
    const count = waitingCount(clan.progress.spoils);
    if (sentCount.get(p) !== count) { sentCount.set(p, count); sendTo(p, { type: "loot", count }); }
    // Q3b.6: captives this hero just freed: the screen opens on them.
    const fresh = clan.progress.spoils?.captives?.find((g) => g.by === p.id && !g.shown && g.returnIn === undefined);
    if (fresh && !p.dead) { fresh.shown = true; sendTo(p, { type: "loot", view: lootView(p) }); }
    if (!anyBody || p.dead || p.interior) continue;
    const bodies = bodiesNear(p, clan.id);
    if (!bodies.length) { lastFight.delete(p.id); continue; }
    if (fightingNear(p) || !lastFight.has(p.id)) { lastFight.set(p.id, state.cycleTick); continue; }
    if (state.cycleTick - lastFight.get(p.id)! < LOOT_QUIET_TICKS || !troopsNear(p, clan.id)) continue;
    const skinned = skinBodies(clan, bodies);
    if (skinned) toast(p, `Your troops skin ${skinned.n === 1 ? "the wolf" : `${skinned.n} wolves`}: ${goodsLabel(skinned)}`);
    const stripped = bodies.filter((b) => b.gear?.length);
    const n = gatherBodies(clan, stripped), held = takePrisoners(clan, bodies, p);
    lastFight.delete(p.id);
    if (!n) continue;
    // Q3b.6: a won field adds to the clan's renown.
    const fame = addRenown(clan, Math.min(RENOWN_BATTLE_MAX, Math.floor(stripped.length / RENOWN_BATTLE_BODIES)));
    toast(p, `The battle is over: your troops gather ${n} piece${n === 1 ? "" : "s"} from ${stripped.length} bod${stripped.length === 1 ? "y" : "ies"}${fame ? ` (renown +${fame})` : ""}${held ? ` and hold ${held} prisoner${held === 1 ? "" : "s"}` : ""}`);
    sendCounts(clan);
    sendTo(p, { type: "loot", view: lootView(p) });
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

// ---- the loot screen ----
// What the "Spoils (N)" button counts: the pieces and the captives waiting for a choice.
const waitingCount = (sp: SpoilsState | undefined) => (sp?.pile.length ?? 0) + (sp?.carry.length ?? 0) + (sp?.captives?.filter((g) => g.returnIn === undefined).length ?? 0);
function sendCounts(clan: Clan) {
  const count = waitingCount(clan.progress.spoils);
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

export function lootView(p: Player, result?: string): LootView {
  return withClan(clanOf(p), () => {
    const sp = spoilsOf();
    const targets: LootTargetView[] = [{ id: "hero", label: "Yourself (tier 2+)" }, ...equipTargets(p).map((c) => ({ id: c.id, label: unitLabel(c) }))];
    return {
      pile: [...sp.pile].sort(order).map(view), carried: [...sp.carry].sort(order).map(view), carryCap: lootCarryCap(), targets,
      stock: { armour: [...state.equipment.armour], weapon: [...state.equipment.weapon] },
      // Q3b.4: worn pieces in the armoury and the army's repair kits.
      stockWorn: { armour: state.equipment.armour.map((_, i) => stockConditions("armour", i + 1).length), weapon: state.equipment.weapon.map((_, i) => stockConditions("weapon", i + 1).length) },
      kits: sp.kits ?? 0, ...(result ? { result } : {}),
      // Q3b.6: freed captives waiting for a choice, and those on their way home.
      ...(sp.captives?.length ? { captives: sp.captives.map((g) => ({ id: g.id, n: g.n, from: g.from, ...(g.enemy ? { enemy: { ransom: ransomOf(g.enemy), who: prisonerNames(g.enemy) } } : {}), ...(g.homeName ? { home: g.homeName } : {}), ...(g.returnIn !== undefined ? { returning: g.returnIn } : {}) })) } : {}),
      renown: renownOf(state.clan), partyRoom: Math.max(0, FOLLOW_MAX - followersOf(p).length),
    };
  });
}

// Equips one piece; "" when done, else why not.
function equipPiece(p: Player, s: SpoilsPiece, to: string, sp: SpoilsState): string {
  // Q3b.5: a rare piece is the hero's alone (a soldier's kit counts tiers only).
  if (s.rare) {
    if (to !== "hero") return "A rare piece is for a hero: wear it yourself or keep it in your pack";
    const item = grantRareItem(p, s.rare, s.condition);
    if (!item) return "Your pack is full";
    handleEquipItem(p, item.id, item.slot === "weapon" ? "weapon" : "chest");
    return "";
  }
  if (to === "hero") {
    if (s.tier < 2) return "Wood and leather are soldiers' kit: give it to a soldier or keep it";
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
  if (cur > 0) sp.pile.push(newPiece(sp, { slot: s.slot, tier: cur, condition: pieceCondition(c, s.slot), from: `${kindLabel(c.kind).trim()}'s old kit` }));
  c[key] = s.tier;
  setPieceCondition(c, s.slot, s.condition);
  if (s.slot === "weapon") c.unarmed = undefined;
  equipEvent({ type: "pickup", id: c.id, slot: s.slot, tier: s.tier, detail: `loot ${cur}->${s.tier}` });
  return "";
}

export function handleLootAct(p: Player, msg: { act?: unknown; id?: unknown; to?: unknown }) {
  const act = msg.act as LootAct;
  if (act === "close") return;
  if (act === "open") return sendTo(p, { type: "loot", view: lootView(p) });
  const clan = clanOf(p);
  const result = withClan(clan, (): string => {
    const sp = spoilsOf();
    if (act === "keepAll") {
      // Q3b.5: rare pieces go to the hero's pack (while it has room), the rest to the armoury.
      const left = sp.pile.filter((s) => s.rare && !grantRareItem(p, s.rare, s.condition));
      const plain = sp.pile.filter((s) => !s.rare);
      for (const s of plain) stockAddPiece(s.slot, s.tier, s.condition);
      const n = sp.pile.length - left.length;
      sp.pile.length = 0;
      sp.pile.push(...left);
      if (!n) return left.length ? "Your pack is full" : "Nothing to keep";
      return `${n} piece${n === 1 ? "" : "s"} ${n > plain.length ? "kept (rare pieces to your pack)" : "sent to the armoury"}${left.length ? "; your pack is full for the rest" : ""}`;
    }
    if (typeof msg.id !== "string") return "";
    if (act === "captive") return captiveAct(p, msg.id, msg.to);
    const inPile = sp.pile.findIndex((s) => s.id === msg.id), inCarry = sp.carry.findIndex((s) => s.id === msg.id);
    const list = inPile >= 0 ? sp.pile : inCarry >= 0 ? sp.carry : null;
    if (!list) return "That piece is gone";
    const idx = inPile >= 0 ? inPile : inCarry;
    const s = list[idx];
    if (act === "keep") {
      if (s.rare) {
        if (!grantRareItem(p, s.rare, s.condition)) return "Your pack is full";
        list.splice(idx, 1);
        return `${pieceLabel(s)} put in your pack`;
      }
      list.splice(idx, 1);
      stockAddPiece(s.slot, s.tier, s.condition);
      return `${pieceLabel(s)} sent to the armoury`;
    }
    if (act === "leave") {
      list.splice(idx, 1);
      return `${pieceLabel(s)} left on the field`;
    }
    if (act === "carry") {
      if (list === sp.carry) return "Already carried";
      if (sp.carry.length >= lootCarryCap()) return "The army carries all it can: buy pack mules or army wagons for more";
      list.splice(idx, 1);
      sp.carry.push(s);
      return `${pieceLabel(s)} goes with the army`;
    }
    if (act === "equip") {
      if (typeof msg.to !== "string") return "Choose who wears it";
      list.splice(idx, 1);
      const why = equipPiece(p, s, msg.to, sp);
      if (why) {
        list.splice(idx, 0, s);
        return why;
      }
      return `${pieceLabel(s)} equipped`;
    }
    return "";
  });
  sendCounts(clan);
  sendTo(p, { type: "loot", view: lootView(p, result || undefined) });
}

// ---- Q4.8 prisoners ----
function prisonerNames(kinds: MobKind[]): string {
  const count = new Map<string, number>();
  for (const k of kinds) { const l = kindLabel(k).trim(); count.set(l, (count.get(l) ?? 0) + 1); }
  return [...count].map(([l, n]) => `${n} ${l}`).join(", ");
}
// New level-1 soldiers of `kinds`, standing by the hero and following. Returns how many found a place.
function recruitBeside(p: Player, kinds: ("militia" | "archer")[], clanId: number): number {
  const tile = tileOfPixel(p.x, p.y);
  let n = 0;
  for (const kind of kinds) {
    const at = findAdjacentWalkable(tile.x, tile.y);
    const c = at && spawnSoldierAt(kind, (at.x + 0.5) * TILE_SIZE, (at.y + 0.5) * TILE_SIZE, clanId, { level: 1 });
    if (!c) break;
    c.follow = p.profileKey;
    n++;
  }
  return n;
}
// The hero's choice for a group of prisoners: ransom them (gold now), recruit them (they follow the hero, as many as the
// party has room for; the rest stay prisoners) or let them go (renown).
function prisonerAct(p: Player, g: CaptiveGroup, to: unknown): string {
  const list = spoilsOf().captives!, kinds = g.enemy!, label = `${g.n} prisoner${g.n === 1 ? "" : "s"}`;
  if (to === "recruit") {
    const room = Math.max(0, FOLLOW_MAX - followersOf(p).length);
    if (!room) return `Your party is full (${FOLLOW_MAX}): ransom them or let them go`;
    const n = recruitBeside(p, kinds.slice(0, room).map(prisonerTroop), state.clan.id);
    if (!n) return "There is no room beside you for them to stand";
    kinds.splice(0, n);
    g.n = kinds.length;
    if (!g.n) list.splice(list.indexOf(g), 1);
    return `${n} prisoner${n === 1 ? " swears" : "s swear"} to you and follow${n === 1 ? "s" : ""}${g.n ? `; ${g.n} still held` : ""}`;
  }
  if (to !== "ransom" && to !== "free") return "";
  list.splice(list.indexOf(g), 1);
  if (to === "free") return `${label} let go: renown +${addRenown(state.clan, RENOWN_PER_FREED * g.n)}`;
  const gold = ransomOf(kinds);
  state.stock.gold += gold;
  return `${label} ransomed for ${gold} gold`;
}

// ---- Q3b.6 freed captives ----
// The hero's choice for a group of freed captives: settle them in the village (as before), recruit them (level-1
// militia following the hero, as many as the party has room for; the rest settle) or send them home (they reach it in
// RAID_RETURN_SECONDS: renown for the clan and standing with their town).
function captiveAct(p: Player, id: string, to: unknown): string {
  const sp = spoilsOf(), list = sp.captives ?? [], g = list.find((x) => x.id === id);
  if (!g) return "They have gone";
  if (g.enemy) return prisonerAct(p, g, to);
  if (g.returnIn !== undefined) return `They are on their way home to ${g.homeName}`;
  // A group whose camp's hearth is no longer on the books still settles (from where it was freed), not vanishes.
  const clanId = state.clan.id, h = hearths.get(g.hearth) ?? ({ siteId: g.hearth, siteKind: "encampment", x: g.x, y: g.y } as unknown as HearthState);
  const gone = () => list.splice(list.indexOf(g), 1);
  const label = `${g.n} captive${g.n === 1 ? "" : "s"}`;
  if (to === "return") {
    if (!g.home || !standingTown(sites.get(g.home))) return "Their home town no longer stands: settle or recruit them";
    g.returnIn = RAID_RETURN_SECONDS;
    return `${label} set off home to ${g.homeName}`;
  }
  if (to === "recruit") {
    const room = Math.max(0, FOLLOW_MAX - followersOf(p).length);
    if (!room) return `Your party is full (${FOLLOW_MAX}): settle them or send them home`;
    const n = recruitBeside(p, Array.from({ length: Math.min(room, g.n) }, () => "militia" as const), clanId);
    if (!n) return "There is no room beside you for them to stand";
    gone();
    const rest = g.n - n;
    if (rest > 0 && h) settleCaptives(h, clanId, rest);
    return `${n} freed captive${n === 1 ? "" : "s"} take up arms and follow you as militia${rest > 0 ? `; ${rest} settle in your village` : ""}`;
  }
  if (to === "settle") {
    gone();
    if (h) settleCaptives(h, clanId, g.n);
    return `${label} settle with your people`;
  }
  return "";
}

// Once a second: captives on their way home arrive. Their town's standing (adjustRelation, as a cleared camp) and the
// clan's renown rise.
function stepCaptivesHome(clan: Clan) {
  const list = clan.progress.spoils!.captives!;
  for (const g of [...list]) {
    if (g.returnIn === undefined || --g.returnIn > 0) continue;
    list.splice(list.indexOf(g), 1);
    const town = g.home ? sites.get(g.home) : undefined;
    const fame = addRenown(clan, RENOWN_PER_CAPTIVE * g.n);
    const rel = standingTown(town) ? Math.min(RELATION_CAPTIVES_MAX, RELATION_PER_CAPTIVE * g.n) : 0;
    if (rel) {
      diploOf(town!, clan.id).lastGainDay = gameDay();
      adjustRelation(clan.id, town!.id, rel);
    }
    withClan(clan, () => broadcastEvent("milestone", `${g.n} freed captive${g.n === 1 ? "" : "s"} reach${g.n === 1 ? "es" : ""} ${g.homeName ?? "home"} safely: renown +${fame}${rel ? `, ${g.homeName} +${rel}` : ""}`));
  }
  sendCounts(clan);
}

// At dawn (sim.ts): captives left waiting for a choice through a whole day settle with the clan that freed them.
export function captivesAtDawn() {
  for (const clan of clans) {
    const list = clan.progress.spoils?.captives;
    if (!list?.length) continue;
    for (const g of list.filter((x) => x.returnIn === undefined)) {
      if (!g.dawn) {
        g.dawn = true;
        continue;
      }
      list.splice(list.indexOf(g), 1);
      // Q4.8: prisoners nobody decided on slip away in the night.
      if (g.enemy) {
        withClan(clan, () => broadcastEvent("build", `${g.n} prisoner${g.n === 1 ? "" : "s"} slipped away in the night`));
        continue;
      }
      const h = hearths.get(g.hearth);
      if (h) settleCaptives(h, clan.id, g.n);
    }
    sendCounts(clan);
  }
}

// Test hook / tests: the spoils of a clan and the bodies with gear.
export function spoilsDebug(clanId = 0) {
  const sp = clanById(clanId).progress.spoils;
  return {
    pile: structuredClone(sp?.pile ?? []), carry: structuredClone(sp?.carry ?? []), wear: structuredClone(sp?.wear ?? emptyWear()),
    bodies: gravestones.filter((g) => g.gear?.length).map((g) => ({ id: g.id, x: g.x, y: g.y, clan: g.clan, fallen: g.fallen, gear: structuredClone(g.gear!) })),
    bands: Object.fromEntries(Array.from(bandLoot, ([k, l]) => [k, structuredClone(l)])),
    captives: structuredClone(sp?.captives ?? []), renown: clanById(clanId).progress.renown ?? 0,
    tiers: EQUIP_TIERS,
  };
}
export function resetSpoilsTimers() {
  lastFight.clear();
  stripCursor = 0;
}
