// Q4.16: downed, not dead. A hero who loses a fight (combat.ts damagePlayer) falls instead of dying:
//  - captured: a band that takes prisoners beat them, none of their own fighters is near, and a guarded camp of that
//    folk stands within CAPTIVE_CAMP_TILES: they are held there. Out again by ransom (gold), by rescue (their own
//    fighters at the camp with no guard left), by escaping after ESCAPE_TICKS, or when the camp falls;
//  - robbed: such a band without a camp near: everything in the pack is gone (elsewhere half of it, as before; the
//    army's carried spoils go to the band either way, spoils.ts Q3b.3);
//  - wounded: beasts, poison, cold, a fall indoors, or their own fighters held the field.
// Robbed and wounded heroes rise after DOWN_TICKS at their town (without one, near where they fell, clear of enemies).
// Real death (people.ts onHeroDeath: the Church, an heir or game over) comes only when a hero falls again while still
// wounded with nobody of theirs near and nobody reaches them in BLEED_TICKS, and in a hardcore world (state.hardcore).
// While down `player.dead` stays true, so everything that leaves a fallen hero alone still does; `player.downed` tells
// the two apart.
import { TICK_RATE, TILE_SIZE, type DownedSnapshot, type MobKind } from "@colony/shared/protocol";
import type { Colonist, Mob, Player } from "./types.js";
import { WOUNDED_TICKS } from "./playerCombat.js";
import { colonists, hearths, mobs, players, state } from "./state.js";
import { clanOf, townCentersOfClan, withClan } from "./clans.js";
import { followerInside, followersOf, joinHeroArmy, stopFollowing } from "./followers.js";
import { hearthApproachTile, hearthGuarded } from "./hearths.js";
import { heroProfileOf, playerMaxHp } from "./heroes.js";
import { lifeOf } from "./herolife.js";
import { isCommandable, leaveOrderGroup, startGroupOrder } from "./orders.js";
import { loseCarriedGoods, onHeroDeath } from "./people.js";
import { findAdjacentWalkable } from "./pathfinding.js";
import { sendEvent } from "./construction.js";
import { spawnPointNearTownCenter } from "./colonists.js";
import { tileOfPixel, tileToPixelCenter } from "./tiles.js";
import { isSoldierKind } from "./unitKinds.js";
import { setHeroFalls } from "./heroFall.js";

export const DOWN_TICKS = 10 * TICK_RATE;
export const BLEED_TICKS = 60 * TICK_RATE;
export const ESCAPE_TICKS = 60 * TICK_RATE;
export const CAPTIVE_CAMP_TILES = 80;
// Own fighters this near when the hero falls carry them off the field; this near the hero they bind wounds / free them.
export const CARRY_TILES = 14;
export const RESCUE_TILES = 6;
const TAKER_TILES = 10;
const CLEAR_TILES = 10;
const RISE_HP = 0.5, ESCAPE_HP = 0.3;

// Folk who take prisoners and rob the fallen. Beasts, the undead, trolls and ogres only wound.
const TAKERS = new Set<MobKind>([
  "goblin", "goblinCrossbow", "goblinRider", "orc", "armoredOrc", "darkShaman",
  "banditClubman", "banditArcher", "banditElite", "townGuard", "townArcher", "townKnight",
]);
const tiles = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) / TILE_SIZE;
const fights = (m: Mob) => m.hp > 0 && !m.passive && !m.visitor && !m.creativeNeutral && m.tactic !== "rout" && m.tactic !== "leave";
export const heroRansom = (p: Player) => 40 + 15 * heroProfileOf(p).level;

// The hero's own fighters within `r` tiles: the clan's soldiers and companions, and its other heroes.
function helpNear(p: Player, r: number): string | null {
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) === (p.clan ?? 0) && c.hp > 0 && (c.follow === p.profileKey || c.kind === "hero" || isSoldierKind(c.kind)) && tiles(c, p) <= r) return c.person?.name ?? c.heroName ?? "One of your soldiers";
  }
  for (const o of players.values()) if (o !== p && !o.dead && !o.interior && (o.clan ?? 0) === (p.clan ?? 0) && tiles(o, p) <= r) return "A friend";
  return null;
}
function taker(p: Player): Mob | null {
  let best: Mob | null = null, near = TAKER_TILES;
  for (const m of mobs.values()) {
    if (!TAKERS.has(m.kind) || !fights(m)) continue;
    const d = tiles(m, p);
    if (d <= near) { best = m; near = d; }
  }
  return best;
}
function campFor(m: Mob, p: Player): string | null {
  let best: string | null = null, near = CAPTIVE_CAMP_TILES;
  for (const h of hearths.values()) {
    if (h.destroyed || m.kind.startsWith("bandit") !== (h.faction === "bandit")) continue;
    const d = tiles(tileToPixelCenter(h), p);
    if (d < near && hearthGuarded(h)) { best = h.siteId; near = d; }
  }
  return m.kind.startsWith("town") ? null : best;
}

// combat.ts damagePlayer: the hero's health is gone.
function fall(p: Player) {
  if (state.hardcore) return onHeroDeath(p);
  const indoors = !!p.interior;
  const helper = helpNear(p, CARRY_TILES) ?? (indoors && followersOf(p).some((c) => followerInside(c.id)) ? "Your companion" : null);
  const foe = indoors || helper ? null : taker(p), camp = foe && campFor(foe, p);
  const again = (p.woundedUntil ?? 0) > state.cycleTick;
  const t = state.cycleTick;
  p.hp = 0;
  p.dead = true;
  p.heirPending = false;
  p.input = { dx: 0, dy: 0 };
  p.poisonTicksRemaining = 0;
  loseCarriedGoods(p);
  if (camp) {
    const h = hearths.get(camp)!, at = hearthApproachTile(h, p.x, p.y), c = tileToPixelCenter(at ?? h);
    p.x = c.x;
    p.y = c.y;
    p.downed = { kind: "captured", since: t, until: t + ESCAPE_TICKS, camp };
    sendEvent(p, "death", "You are beaten down and taken to their camp");
  } else if (foe) {
    const pack = lifeOf(p).pack;
    for (const k of Object.keys(pack) as (keyof typeof pack)[]) pack[k] = 0;
    p.downed = { kind: "robbed", since: t, until: t + DOWN_TICKS };
    sendEvent(p, "death", "You are beaten down and robbed: everything in your pack is gone");
  } else if (again && !helper && !indoors) {
    p.downed = { kind: "wounded", since: t, until: t + BLEED_TICKS, bleeding: true };
    sendEvent(p, "death", "Your old wounds open and nobody is near: call for help before you bleed out");
  } else {
    p.downed = { kind: "wounded", since: t, until: t + DOWN_TICKS };
    sendEvent(p, "death", helper ? `You fall. ${helper} drags you off the field` : "You fall, badly wounded");
  }
}

setHeroFalls(fall);

// A walkable place near (x, y) with no enemy within CLEAR_TILES: rings outward, else where the hero lies.
function clearPlace(p: Player): { x: number; y: number } {
  const o = tileOfPixel(p.x, p.y);
  for (let r = 0; r <= 40; r += 4) {
    for (let i = 0; i < (r ? 12 : 1); i++) {
      const a = (i / 12) * Math.PI * 2, at = findAdjacentWalkable(o.x + Math.round(Math.cos(a) * r), o.y + Math.round(Math.sin(a) * r));
      if (!at) continue;
      const c = tileToPixelCenter(at);
      if (![...mobs.values()].some((m) => fights(m) && tiles(m, c) <= CLEAR_TILES)) return c;
    }
  }
  return { x: p.x, y: p.y };
}
function rise(p: Player, where: "town" | "here" | "clear", hp: number, text: string) {
  const sent = p.downed?.rescuers ?? [];
  const at = where === "here" ? p : where === "town" && townCentersOfClan(p.clan).length ? spawnPointNearTownCenter(p) : clearPlace(p);
  p.x = at.x;
  p.y = at.y;
  p.dead = false;
  p.downed = undefined;
  p.hp = Math.ceil(playerMaxHp(p) * hp);
  p.woundedUntil = state.cycleTick + WOUNDED_TICKS;
  p.attackCooldownTicks = 0;
  p.poisonTicksRemaining = 0;
  sendEvent(p, "milestone", text);
  // Those sent to the rescue follow the hero again.
  for (const id of sent) {
    const c = colonists.get(id);
    if (!c || c.hp <= 0 || c.follow) continue;
    leaveOrderGroup(id);
    joinHeroArmy(c, p);
  }
}

// Q4c.7 (seaFight.ts): the ship was held, and the crew sees to its fallen hero there and then.
export function riseAboard(p: Player) { rise(p, "here", RISE_HP, "The deck is held: your crew gets you back on your feet"); }

// Once a second (sim.ts).
export function stepDowned() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  for (const p of players.values()) {
    const d = p.downed;
    if (!d) continue;
    if (!p.dead) { p.downed = undefined; continue; }
    withClan(clanOf(p), () => {
      if (d.kind === "captured") {
        const h = hearths.get(d.camp!);
        if (!h || h.destroyed) return rise(p, "here", RISE_HP, "The camp has fallen and you are free");
        const who = helpNear(p, RESCUE_TILES);
        if (who && !hearthGuarded(h) && ![...mobs.values()].some((m) => fights(m) && tiles(m, p) <= RESCUE_TILES)) rise(p, "here", RISE_HP, `${who} cuts your bonds: you are free`);
        return;
      }
      if (d.bleeding) {
        const who = helpNear(p, RESCUE_TILES / 2);
        if (who) return rise(p, "here", RISE_HP, `${who} binds your wounds`);
        if (state.cycleTick < d.until) return;
        p.downed = undefined;
        return onHeroDeath(p, false);
      }
      if (state.cycleTick < d.until) return;
      const home = townCentersOfClan(p.clan).length > 0;
      rise(p, "town", RISE_HP, home ? "Your people bring you home. You are still weak: avoid a fight for a while" : "You come to, weak but alive. Avoid a fight for a while");
    });
  }
}

// Who would go: the fighters who followed the hero, the clan's companions and its idle soldiers, the nearest twenty.
function rescueParty(p: Player): Colonist[] {
  return [...colonists.values()]
    .filter((c) => (c.clan ?? 0) === (p.clan ?? 0) && c.hp > 0 && !c.garrison && !c.creativeSpawned && isCommandable(c) && (c.follow === p.profileKey || (!c.follow && (c.kind === "hero" || isSoldierKind(c.kind)))))
    .sort((a, b) => Number(b.follow === p.profileKey) - Number(a.follow === p.profileKey) || tiles(a, p) - tiles(b, p))
    .slice(0, 20);
}
export function handleDowned(p: Player, act: unknown) {
  const d = p.downed;
  if (!d || !p.dead) return;
  withClan(clanOf(p), () => {
    if (act === "rescue" && (d.kind === "captured" || d.bleeding)) {
      const party = rescueParty(p);
      if (!party.length) return sendEvent(p, "build", "Nobody is left who could come for you");
      // First off the hero's heels: ending the following clears the way an order has set (followers.ts followStep).
      for (const c of party) if (c.follow) stopFollowing(c);
      startGroupOrder(party, { kind: "attackMove", x: p.x, y: p.y });
      d.rescuers = party.map((c) => c.id);
      sendEvent(p, "build", `${party.length} ${party.length === 1 ? "sets" : "set"} out to find you`);
    } else if (act === "ransom" && d.kind === "captured") {
      const gold = heroRansom(p);
      if ((state.stock.gold ?? 0) < gold) return sendEvent(p, "build", `They want ${gold} gold for you: your people have ${Math.floor(state.stock.gold ?? 0)}`);
      state.stock.gold -= gold;
      rise(p, "town", RISE_HP, `Your people pay ${gold} gold: you are free`);
    } else if (act === "escape" && d.kind === "captured") {
      if (state.cycleTick < d.until) return sendEvent(p, "build", "They watch you too closely: wait for your chance");
      rise(p, "clear", ESCAPE_HP, "You slip your bonds and get away, hurt");
    }
  });
}

export function downedSnapshot(p: Player): DownedSnapshot | undefined {
  const d = p.downed;
  if (!d) return undefined;
  const left = Math.max(0, Math.ceil((d.until - state.cycleTick) / TICK_RATE));
  return {
    kind: d.kind, left, ...(d.bleeding ? { bleeding: true } : {}), ...(d.rescuers ? { coming: d.rescuers.filter((id) => colonists.has(id)).length } : {}),
    ...(d.kind === "captured" ? { ransom: heroRansom(p), canPay: (clanOf(p).stock.gold ?? 0) >= heroRansom(p) } : {}),
  };
}
