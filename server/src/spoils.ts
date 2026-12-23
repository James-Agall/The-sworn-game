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
// Cost: nothing unless a body with gear exists; then one pass over the bodies (and, with bodies near a hero, the mobs)
// per hero a second.
import { TILE_SIZE, TICK_RATE, type EquipSlot, type LootAct, type LootPieceView, type LootTargetView, type LootView } from "@colony/shared/protocol";
import {
  EQUIP_TIERS, LOOT_BODY_KEEP_TICKS, LOOT_BODY_MAX, LOOT_CARRY_HERO, LOOT_CARRY_PER_MULE, LOOT_CARRY_PER_SOLDIER,
  LOOT_CARRY_PER_WAGON, LOOT_GATHER_RADIUS_TILES, LOOT_HAND_REACH_TILES, LOOT_PILE_MAX, LOOT_QUIET_TICKS,
} from "./constants.js";
import { colonists, gravestones, mobs, players, state, type Clan } from "./state.js";
import type { Colonist, Player } from "./types.js";
import { clanById, clanOf, withClan } from "./clans.js";
import { sendTo } from "./net.js";
import { equipEvent, grantFoundEquipment, handleEquipItem, isEquippedKind, pieceCondition, setPieceCondition, stockAddPiece } from "./heroes.js";
import { followersOf } from "./followers.js";
import { soldierGearTierCap } from "./soldierLevels.js";
import { isSoldierKind } from "./unitKinds.js";
import { armySoldiers, logisticsOf } from "./armyUpkeep.js";
import { setBodyLooter } from "./groundItems.js";
import { emptyWear, type SpoilsPiece, type SpoilsState } from "./spoilsData.js";

type Body = (typeof gravestones)[number];
const RADIUS_PX = LOOT_GATHER_RADIUS_TILES * TILE_SIZE;
const toast = (p: Player, text: string) => sendTo(p, { type: "event", category: "build", text });
const kindLabel = (k: string) => k.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase());
const pieceLabel = (s: { slot: EquipSlot; tier: number; condition: number }) => `tier ${s.tier} ${s.slot === "weapon" ? "weapon" : "armour"} (${s.condition}%)`;
const GEAR_TIER_KEY: Record<EquipSlot, "armourTier" | "weaponTier"> = { armour: "armourTier", weapon: "weaponTier" };

export function spoilsOf(c: Clan = state.clan): SpoilsState {
  return (c.progress.spoils ??= { pile: [], carry: [], wear: emptyWear(), next: 1 });
}
const newPiece = (sp: SpoilsState, p: Omit<SpoilsPiece, "id">): SpoilsPiece => ({ id: `s${sp.next++}`, ...p });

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
    if (!g.gear?.length) continue;
    const d = Math.hypot(g.x - p.x, g.y - p.y);
    if (d <= bestD) { best = g; bestD = d; }
  }
  return best;
}

// E (groundItems.ts tryPickupNearest): strips the nearest body within reach into the army's carry. True if a body
// was there (even when the carry is full).
export function handLootNearest(p: Player, within?: number): boolean {
  const body = nearestBody(p, within);
  if (!body) return false;
  return withClan(clanOf(p), () => {
    const sp = spoilsOf();
    const room = lootCarryCap() - sp.carry.length;
    if (room <= 0) {
      toast(p, `The army carries all it can (${sp.carry.length} pieces): sort the spoils first`);
      return true;
    }
    const taken = body.gear!.splice(0, room);
    for (const g of taken) {
      sp.carry.push(newPiece(sp, { slot: g.slot, tier: g.tier, condition: g.condition, from: kindLabel(body.kind ?? "body").trim(), ...(body.id ? { body: body.id } : {}) }));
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

// Bodies of the hero's clan's kills, still holding gear, within the gather radius of the hero.
function bodiesNear(p: Player, clan: number): Body[] {
  const out: Body[] = [];
  for (const g of gravestones) if (g.gear?.length && g.clan === clan && Math.abs(g.x - p.x) <= RADIUS_PX && Math.abs(g.y - p.y) <= RADIUS_PX && Math.hypot(g.x - p.x, g.y - p.y) <= RADIUS_PX) out.push(g);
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
      sp.pile.push(newPiece(sp, { slot: g.slot, tier: g.tier, condition: g.condition, from: kindLabel(b.kind ?? "body").trim(), ...(b.id ? { body: b.id } : {}) }));
      n++;
    }
    if (b.gear && !b.gear.length) delete b.gear;
  }
  return n;
}

// Once a second (sim.ts): each hero near bodies of their side's making gathers them when the field is quiet.
export function updateSpoils() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  const anyBody = gravestones.some((g) => g.gear?.length);
  for (const p of players.values()) {
    const clan = clanOf(p);
    const count = (clan.progress.spoils?.pile.length ?? 0) + (clan.progress.spoils?.carry.length ?? 0);
    if (sentCount.get(p) !== count) { sentCount.set(p, count); sendTo(p, { type: "loot", count }); }
    if (!anyBody || p.dead || p.interior) continue;
    const bodies = bodiesNear(p, clan.id);
    if (!bodies.length) { lastFight.delete(p.id); continue; }
    if (fightingNear(p) || !lastFight.has(p.id)) { lastFight.set(p.id, state.cycleTick); continue; }
    if (state.cycleTick - lastFight.get(p.id)! < LOOT_QUIET_TICKS || !troopsNear(p, clan.id)) continue;
    const n = gatherBodies(clan, bodies);
    lastFight.delete(p.id);
    if (!n) continue;
    toast(p, `The battle is over: your troops gather ${n} piece${n === 1 ? "" : "s"} from ${bodies.length} bod${bodies.length === 1 ? "y" : "ies"}`);
    sendCounts(clan);
    sendTo(p, { type: "loot", view: lootView(p) });
  }
}

// At dawn (sim.ts, in place of clearing every grave): only bodies still holding gear stay, LOOT_BODY_KEEP_TICKS at
// most, the newest LOOT_BODY_MAX.
export function pruneBodiesAtDawn() {
  const keep = gravestones.filter((g) => g.gear?.length && state.cycleTick - (g.t ?? -Infinity) < LOOT_BODY_KEEP_TICKS);
  gravestones.length = 0;
  gravestones.push(...keep.slice(-LOOT_BODY_MAX));
}

// ---- the loot screen ----
function sendCounts(clan: Clan) {
  const sp = clan.progress.spoils;
  const count = (sp?.pile.length ?? 0) + (sp?.carry.length ?? 0);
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
  const g = (slot: EquipSlot) => (c[GEAR_TIER_KEY[slot]] ? `T${c[GEAR_TIER_KEY[slot]]} ${pieceCondition(c, slot)}%` : "none");
  return `${kindLabel(c.kind).trim()} ${c.id.replace(/\D/g, "").slice(-3)} (wears up to T${soldierGearTierCap(c)}; armour ${g("armour")}, weapon ${g("weapon")})`;
};
const view = (s: SpoilsPiece): LootPieceView => ({ id: s.id, slot: s.slot, tier: s.tier, condition: s.condition, from: s.from });
const order = (a: SpoilsPiece, b: SpoilsPiece) => (a.slot === b.slot ? 0 : a.slot === "weapon" ? -1 : 1) || b.tier - a.tier || b.condition - a.condition;

export function lootView(p: Player, result?: string): LootView {
  return withClan(clanOf(p), () => {
    const sp = spoilsOf();
    const targets: LootTargetView[] = [{ id: "hero", label: "Yourself (tier 2+)" }, ...equipTargets(p).map((c) => ({ id: c.id, label: unitLabel(c) }))];
    return {
      pile: [...sp.pile].sort(order).map(view), carried: [...sp.carry].sort(order).map(view), carryCap: lootCarryCap(), targets,
      stock: { armour: [...state.equipment.armour], weapon: [...state.equipment.weapon] }, ...(result ? { result } : {}),
    };
  });
}

// Equips one piece; "" when done, else why not.
function equipPiece(p: Player, s: SpoilsPiece, to: string, sp: SpoilsState): string {
  if (to === "hero") {
    if (s.tier < 2) return "Wood and leather are soldiers' kit: give it to a soldier or keep it";
    const item = grantFoundEquipment(p, s.slot === "weapon" ? "weapon" : "chest", Math.min(3, s.tier - 1) as 1 | 2 | 3);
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
      const n = sp.pile.length;
      for (const s of sp.pile) stockAddPiece(s.slot, s.tier, s.condition);
      sp.pile.length = 0;
      return n ? `${n} piece${n === 1 ? "" : "s"} sent to the armoury` : "Nothing to keep";
    }
    if (typeof msg.id !== "string") return "";
    const inPile = sp.pile.findIndex((s) => s.id === msg.id), inCarry = sp.carry.findIndex((s) => s.id === msg.id);
    const list = inPile >= 0 ? sp.pile : inCarry >= 0 ? sp.carry : null;
    if (!list) return "That piece is gone";
    const idx = inPile >= 0 ? inPile : inCarry;
    const s = list[idx];
    if (act === "keep") {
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

// Test hook / tests: the spoils of a clan and the bodies with gear.
export function spoilsDebug(clanId = 0) {
  const sp = clanById(clanId).progress.spoils;
  return {
    pile: structuredClone(sp?.pile ?? []), carry: structuredClone(sp?.carry ?? []), wear: structuredClone(sp?.wear ?? emptyWear()),
    bodies: gravestones.filter((g) => g.gear?.length).map((g) => ({ id: g.id, x: g.x, y: g.y, clan: g.clan, gear: structuredClone(g.gear!) })),
    tiers: EQUIP_TIERS,
  };
}
export function resetSpoilsTimers() {
  lastFight.clear();
}
