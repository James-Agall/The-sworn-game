import { WOLF_CARCASS, WOLF_LEADER_CARCASS } from "@colony/shared/animals";
import { gameDay } from "./today.js";
import { noteDeath } from "./reignLog.js";
import { noteLoss } from "./directorPlan.js";
import { isWallTile, isDamageableBuilding } from "./buildingTiles.js";
import { siteGateWelcomes, siteNumAsleep, siteNumNeutral, siteTowerRangeBonus } from "./siteLookup.js";
import { isWardPriest, isGuardOrMilitiaKind, isDormantGuardian, isSiegeKind } from "./unitKinds.js";
import { fortGateIndex, gatePassable } from "./gateRules.js";
import { noteSoldierHit } from "./soldierLevels.js";

import { recruitGone } from "./recruit/talk.js";
import { noteVictory } from "./recruit/loyalty.js";
import {fallenBloodBanner} from "./raids.js";
import { townGuardAtPost } from './townLife.js';
import { visitorWelcome } from "./visitors.js";
import {companionDowned} from "./companions.js";
import { crierAnnounce, crierNoteLoss } from "./crier.js";
import {followerKnockedOut} from "./followers.js";
import { legacyMineAttackAim } from "./mines.js";
import { queuePlayerAttack, defendPlayer, WOUNDED_TICKS, type CombatDamageSource } from "./playerCombat.js";
import {advanceGroundApproach} from "./groundNavigation.js";
import { combatPracticeHit, healthTakenMult } from "./personStats.js";
import { FORT_GATES, isFortPart, isLargeGate, isWideBridge } from "@colony/shared/fortifications";
import { PADDOCK_FENCE_HP, PADDOCK_GATE_HP } from "@colony/shared/animals";
// combat.ts: Damage (mobs, players, colonists, buildings), engagement slots, attack effects, player attacks, walls & gates, towers.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import { wakeNeutral } from "./creative.js";
import { noteWagonHit, onWagonDestroyed } from "./wagons.js";
import {
  TILE_SIZE, HungerMark, TileType, isGateTile, PLAYER_HALF_SIZE, TICK_RATE, GATE_FLAG_OPEN, GATE_FLAG_LOCK_OPEN,
  GATE_FLAG_LOCK_CLOSED, GATE_FLAG_OVERRUN, GATE_FLAG_FOREIGN, type BodyGearPiece,
  isSeaBeast,
} from "@colony/shared/protocol";
import type { Colonist, Cost, GateState, Mob, Player, TileCoord, TownCenter } from "./types.js";
import {
  BIG_BUILD_TILES, BREACH_HP_PER_TILE, BREACH_TOWER_PENALTY_TILES, BUILDING_HP_BIG,
  BUILDING_HP_GATE, BUILDING_HP_LEVEL_MULT, CAMP_PROP_HP, BUILDING_HP_SMALL, BUILDING_HP_STONE_WALL, BUILDING_HP_WALL,
  BUILDING_HP_WORKPLACE, BUILDING_HP_STONE_DOOR, BUILDING_HP_STONE_WINDOW, BUILDING_HP_WOOD_DOOR, BUILDING_HP_WOOD_WINDOW, BUILDING_NAMES, GATE_CLOSE_DELAY_TICKS, GATE_OPEN_RANGE_PX,
  GATE_OVERRUN_RANGE_TILES, GATE_TOWER_RANGE_TILES, GOBLIN_RIDER_DAMAGE_TAKEN, GORRATH_FURY_DAMAGE_TAKEN,
  GORRATH_FURY_HP_FRACTION, GORRATH_FURY_TICKS, MOAT_FILL_HP, MOB_REPATH_TICKS, RING_8, TOWER_COSTS,
  TOWER_STATS,
} from "./constants.js";
import {
  attackerSlots, buildingHp, chargeRuns, clans, colonists, gates, gravestones, hearths, mobs, mobsWithoutRoute, ownerSiteIds, players,
  raidGroups, slotClaims, state, summonedUntil, towerCooldowns, towerEvents, wildlife,
} from "./state.js";
import { setTile, tileIndicesOf, tileIndicesOfAny } from "./chunks.js";
import {
  anchorOfTile, getBuildingLevel, inBounds, isHostileOwner, ownerAt, resourceKey, setOwner, siteNumber, tileIndex, tileOfPixel,
  tileToPixelCenter,
} from "./tiles.js";
import { tilesStamp } from "./tilesStamp.js";
import { advanceAlongPath, findPath, isWalkableTile } from "./pathfinding.js";
import { releaseResourceReservation } from "./economy.js";
import { onBossKilled } from "./worldgen.js";
import { isWalkablePixel } from "./wildlife.js";
import {
  findTownCenterAt, isHouseTile, queueRespawn, spawnPointNearTownCenter, townCenterMaxHp,
} from "./colonists.js";

import { attackerClan, noteSettlementAttacked, noteSiteHit, } from "./sites.js";
import { activateGuardianSite, goldForKill, keyToTile } from "./mobs.js";
import {
  currentBuildingLevel, demolishTile, destroyTownCenter, tryLevelUpInPlace,
} from "./construction.js";
import { notePlayerCasualty, noteRegimentCasualty } from "./tactics.js";
import { engageRaidGroup, nightlyRaidActive, stepRaidMobToward } from "./raids.js";
import { isCampStructure } from "./hearths.js";
import {
  armourDamageTakenMult, bodyGearFor, heroArmourWearMult, wearHeroArmour, wearUnitArmour, pieceCondition, equipEvent, wearMobArmour, heroEvent, heroKey, heroProfileFor, heroProfileOf,
  heroRespawnFee, heroRewardsForKill, playerMaxHp,
} from "./heroes.js";
import { bandShareFor, onHeroBeaten } from "./bandLoot.js";
import { absorbWithWard, isSummoned, spellDamageTakenMult } from "./spells.js";
import { broadcastEvent, broadcastTileUpdate, recordFightHit } from "./net.js";
import { clanIdAtIndex, enterClan, resetClan, townCentersOfClan } from "./clans.js";
import { noteHostileKill } from "./diplomacy.js";
import { noteQuestKill } from "./quests.js";
import { noteVillageBuildingLost, noteVillageKill, noteVillagerDeath } from "./village.js";
import { noteLevyDied } from "./vassals.js";
import { noteRoomBlood } from "./structures.js";
import { cancelTraining, updateHeirChoices } from "./people.js";
import { heroFalls } from "./heroFall.js";
import { bakeryBurned } from "./agri.js";

export function getMobById(id: string): Mob | undefined {
  return mobs.get(id);
}

export function releaseSlot(attackerId: string) {
  const claim = attackerSlots.get(attackerId);
  if (!claim) return;
  attackerSlots.delete(attackerId);
  const claims = slotClaims.get(claim.key);
  if (claims && claims.get(claim.slot) === attackerId) {
    claims.delete(claim.slot);
    if (claims.size === 0) slotClaims.delete(claim.key);
  }
}

// How many melee attackers may fight one unit target at once, by its body radius: 3 on a soldier-sized
// body, 4 on an orc-sized one, 6 on a troll / ogre.
export function meleeAttackerCap(targetRadius: number): number {
  return targetRadius >= 12 ? 6 : targetRadius >= 9 ? 4 : 3;
}

// True when `attackerId` already fights `key` from a slot, or `key` has fewer than `cap` attackers.
export function targetHasRoom(attackerId: string, key: string, cap: number): boolean {
  const held = attackerSlots.get(attackerId);
  if (held && held.key === key) return true;
  return (slotClaims.get(key)?.size ?? 0) < cap;
}

// Keeps the attacker's slot on `key` while it is still usable (finite score), else claims the free
// slot with the lowest score. -1 when every usable slot is taken, or `cap` attackers already hold one
// (the attacker then queues: see updateGuardColonist / updateMob).
export function claimSlot(attackerId: string, key: string, count: number, score: (slot: number) => number, cap = Infinity): number {
  const held = attackerSlots.get(attackerId);
  if (held && held.key === key && held.slot < count && score(held.slot) !== Infinity) return held.slot;
  releaseSlot(attackerId);
  let claims = slotClaims.get(key);
  if ((claims?.size ?? 0) >= cap) return -1;
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < count; i++) {
    if (claims?.has(i)) continue;
    const s = score(i);
    if (s < bestScore) {
      bestScore = s;
      best = i;
    }
  }
  if (best < 0) return -1;
  if (!claims) {
    claims = new Map();
    slotClaims.set(key, claims);
  }
  claims.set(best, attackerId);
  attackerSlots.set(attackerId, { key, slot: best });
  return best;
}

export function mobSlotKey(mob: Mob): string | null {
  if (!mob.targetType || mob.targetId === null) return null;
  if (mob.targetType === "colonist") return `c:${mob.targetId}`;
  if (mob.targetType === "player") return `p:${mob.targetId}`;
  return `b:${mob.targetId}`;
}

// Once a second: frees slots of dead attackers and of attackers that have moved on to another target.
export function pruneSlotClaims() {
  for (const [id, claim] of attackerSlots) {
    const mob = mobs.get(id);
    const c = mob ? undefined : colonists.get(id);
    const current = mob ? (mob.melee ? mobSlotKey(mob) : null) : c && c.targetMobId ? `m:${c.targetMobId}` : null;
    if (current !== claim.key) releaseSlot(id);
  }
}

// The point a melee attacker (at ax, ay, body ar, attack range `range`) should fight `key` from: a ring
// slot around the target at (tx, ty) with body radius tr. null: no free slot (or `cap` reached).
export function unitSlotPoint(
  attackerId: string, ax: number, ay: number, ar: number, range: number,
  key: string, tx: number, ty: number, tr: number, cap = Infinity
): { x: number; y: number } | null {
  const n = tr >= 12 ? 10 : tr >= 9 ? 8 : 6;
  const radius = Math.min(range - 0.5, Math.max(range * 0.9, tr + ar + 1));
  const a0 = Math.atan2(ay - ty, ax - tx);
  const point = (i: number) => {
    const a = (2 * Math.PI * i) / n;
    return { x: tx + Math.cos(a) * radius, y: ty + Math.sin(a) * radius };
  };
  const slot = claimSlot(attackerId, key, n, (i) => {
    const p = point(i);
    if (!isWalkablePixel(p.x, p.y)) return Infinity;
    const da = Math.abs(((((2 * Math.PI * i) / n - a0) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
    return da;
  }, cap);
  return slot < 0 ? null : point(slot);
}

// The ring tile a mob attacks building (bx, by) from: the walkable strip of the building's 8-ring that
// contains `approach` (so it is reachable), nearest free tile first. null without an approach tile.
export function buildingSlotTile(mob: Mob, key: string, bx: number, by: number, approach: TileCoord | null): TileCoord | null {
  if (!approach) return null;
  const start = RING_8.findIndex(([dx, dy]) => bx + dx === approach.x && by + dy === approach.y);
  if (start < 0) return approach;
  const reachable = new Array<boolean>(8).fill(false);
  reachable[start] = true;
  for (const dir of [1, 7]) {
    for (let k = 1; k < 8; k++) {
      const i = (start + dir * k) % 8;
      if (!isWalkableTile(bx + RING_8[i][0], by + RING_8[i][1])) break;
      reachable[i] = true;
    }
  }
  const slot = claimSlot(mob.id, key, 8, (i) => {
    if (!reachable[i]) return Infinity;
    const c = tileToPixelCenter({ x: bx + RING_8[i][0], y: by + RING_8[i][1] });
    return Math.hypot(c.x - mob.x, c.y - mob.y);
  });
  return slot < 0 ? approach : { x: bx + RING_8[slot][0], y: by + RING_8[slot][1] };
}

// Moves a melee attacker toward `goal` (its slot, or the target itself) when out of attack range:
// close in straight once within 1.5 tiles, otherwise follow a path to the goal's tile (rate-limited).
export function approachGoal(
  e: { x: number; y: number; path: TileCoord[]; repathCooldown: number },
  goal: { x: number; y: number },
  fallback: { x: number; y: number },
  speed: number,
  dt: number
) {
  if (Math.hypot(goal.x - e.x, goal.y - e.y) <= TILE_SIZE * 1.5) {
    e.path = [];
    if (stepRaidMobToward(e, goal.x, goal.y, speed, dt)) return;
    goal = fallback;
  }
  if(advanceGroundApproach(e,goal,speed,dt))return;
  if (e.path.length === 0 && e.repathCooldown <= 0) {
    const goalTile = isWalkablePixel(goal.x, goal.y) ? tileOfPixel(goal.x, goal.y) : tileOfPixel(fallback.x, fallback.y);
    e.path = findPath(tileOfPixel(e.x, e.y), goalTile) ?? [];
    e.repathCooldown = MOB_REPATH_TICKS;
  } else if (e.repathCooldown > 0) {
    e.repathCooldown--;
  }
  advanceAlongPath(e, dt, speed);
}

// attackerKey ("p:<playerId>" / "c:<colonistId>") marks a blow for the fight notifiers; blows without
// one (test hooks, untracked sources) aren't counted as fighting.
// The hero who last struck a mob and when (mobs.ts heroGrudge).
export const heroStrikes = new WeakMap<Mob, { player: string; tick: number }>();

export function damageMob(mob: Mob, amount: number, attackerKey?: string) {
  const wasAlive = mob.hp > 0;
  if (attackerKey) recordFightHit(mob, mob.x, mob.y, attackerKey, amount);
  // Forts phase C: hurting a human settlement's guard / worker turns the settlement hostile.
  if (mob.siteKind === "fort" && !mob.siteWorker) noteSettlementAttacked(mob.siteId, attackerKey);
  if (isDormantGuardian(mob)) activateGuardianSite(mob.siteId!);
  if (mob.creativeNeutral) wakeNeutral(mob);
  if (attackerKey && mob.siteKind === "fort") noteSiteHit(mob, attackerKey);
  // Hitting any member of a raid group (passive or marching) turns the whole group on its attackers.
  if (mob.groupId !== null) {
    const group = raidGroups.get(mob.groupId);
    if (group) engageRaidGroup(group);
  }
  // Hero phase 4: a cursed mob takes more from every source.
  amount *= spellDamageTakenMult(mob);
  // Goblin wolf riders: pikemen / spearmen are their bane.
  if (mob.kind === "goblinRider" && attackerKey?.startsWith("c:")) {
    const by = colonists.get(attackerKey.slice(2));
    amount *= (by && GOBLIN_RIDER_DAMAGE_TAKEN[by.kind]) || 1;
  }
  // Q3b.1 / Q3b.4: every blow taken wears the armour it wears (and lies on its body); worn armour lets more through.
  if (amount > 0) amount *= wearMobArmour(mob);
  mob.hp -= mob.mark === HungerMark.Gorrath && state.cycleTick < mob.furyUntilTick ? amount * GORRATH_FURY_DAMAGE_TAKEN : amount;
  mob.lastDamagedTick = state.cycleTick;
  if (attackerKey?.startsWith("p:")) heroStrikes.set(mob, { player: attackerKey.slice(2), tick: state.cycleTick });
  // Gorrath's frenzy: the first lethal blow is shrugged off into a short wounded fury.
  if (mob.hp <= 0 && mob.mark === HungerMark.Gorrath && mob.furyUntilTick === 0) {
    mob.hp = Math.max(1, Math.round(mob.maxHp * GORRATH_FURY_HP_FRACTION));
    mob.furyUntilTick = state.cycleTick + GORRATH_FURY_TICKS;
  }
  if (mob.hp <= 0) {
    if (state.pendingFalls.length < 128) state.pendingFalls.push("m:"+mob.id);
    noteRoomBlood(mob.x, mob.y);
    // Q3b.1 corpse looting: the body holds the weapon / armour it wore, at the condition its fight left them.
    // Q3b.3: plus its share of the loot its band took from the colony's side (bandLoot.ts), won back with the body.
    const won = bandShareFor(mob);
    const gear = won.length ? [...(bodyGearFor(mob) ?? []), ...won] : bodyGearFor(mob);
    // Q3b.2: a body with gear also notes who it was and, killed by the colony's side, that side's clan (spoils.ts).
    const side = attackerKey && /^[pcb]:/.test(attackerKey) ? attackerClan(attackerKey) : undefined;
    const carcass = mob.kind === "wolf" && !mob.creativeNeutral ? { ...(mob.boss ? WOLF_LEADER_CARCASS : WOLF_CARCASS) } : undefined;
    if (!isSeaBeast(mob.kind)) gravestones.push({ x: mob.x, y: mob.y, variant: Math.random() < 0.5 ? 0 : 1, ...(gear || carcass ? { ...(gear ? { gear } : {}), ...(carcass ? { carcass } : {}), id: mob.id, kind: mob.kind, t: state.cycleTick, ...(side !== undefined ? { clan: side } : {}) } : {}) });
    if (side !== undefined && !mob.creativeNeutral) noteDeath(side, true);
    mobs.delete(mob.id);
    chargeRuns.delete(mob.id);
    fallenBloodBanner(mob);noteRegimentCasualty(mob);
    state.stock.gold += goldForKill(mob);
    heroRewardsForKill(mob, attackerKey);
    noteHostileKill(mob, attackerKey);
    noteQuestKill(mob, attackerKey);
    noteVillageKill(mob, attackerKey);
    if (attackerKey?.startsWith("c:")) noteVictory(attackerKey.slice(2), gameDay());
    if (mob.boss) onBossKilled(mob);
  }
  // Soldier levels: XP for the blow (and the kill).
  if (wasAlive) noteSoldierHit(attackerKey, mob.hp <= 0);
  // Q3.16 combat skills: a landed blow is Attack practice.
  if (wasAlive && amount > 0) combatPracticeHit(attackerKey);
}

// A killed player respawns at the standing Town Center nearest where they fell. With none standing
// they stay dead (game over for them) until someone builds one: see respawnDeadPlayers.
export function damagePlayer(player: Player, amount: number, indoors = false, source?: CombatDamageSource) {
  // Stardew phase 5c: nothing reaches a hero inside a building interior (deep mines: except a mine's own monsters,
  // mines.ts, which pass `indoors`).
  if (player.dead || player.creativeGod || (player.interior && !indoors)) return;
  amount=defendPlayer(player,amount,source);
  if(amount<=0)return;
  // Hero gear: every blow / poison tick the player takes is scaled (equipment survives death).
  // Q3b.4: worn armour lets more through, and every blow wears it.
  const prof = heroProfileOf(player);
  const mult = prof.stats.damageTakenMult * heroArmourWearMult(prof);
  wearHeroArmour(prof);
  if (mult !== 1) heroEvent({ type: "taken", key: player.profileKey, amount: amount * mult, detail: String(amount) });
  // Hero phase 4: a ward shield soaks it first.
  player.hp -= absorbWithWard("p:" + player.id, amount * mult);
  if (player.hp <= 0) {
    player.poisonTicksRemaining = 0;
    // Q3b.3: a band that beat the hero takes part of the army's carried spoils (spoils.ts).
    onHeroBeaten(player);
    // The coach: a raid in which a hero is beaten was not survived; the next one is the next chance (coach.ts).
    const progress = clans.find((c) => c.id === (player.clan ?? 0))?.progress;
    if (progress?.firstRaid !== undefined && nightlyRaidActive(player.clan ?? 0)) delete progress.firstRaid;
    // Q4.16: the hero is down: captured, robbed or wounded, seldom dead (downed.ts); the instant respawn below is the legacy rule.
    if (!state.legacyHeroRespawn) {
      heroFalls(player);
      return;
    }
    if (townCentersOfClan(player.clan).length > 0) {
      player.hp = playerMaxHp(player);
      player.woundedUntil = state.cycleTick + WOUNDED_TICKS;
      const spawn = spawnPointNearTownCenter(player);
      player.x = spawn.x;
      player.y = spawn.y;
    } else {
      player.hp = 0;
      player.dead = true;
      player.input = { dx: 0, dy: 0 };
      broadcastEvent("death", "A rider has fallen, and no Town Center stands to rise again at");
    }
  }
}

export function respawnDeadPlayers() {
  // Village life phase 5: the dead stay dead (heir or game over), except under the legacy rule.
  if (!state.legacyHeroRespawn) return updateHeirChoices();
  if (state.townCenters.length === 0) return;
  for (const p of players.values()) {
    if (!p.dead || p.onRoad || townCentersOfClan(p.clan).length === 0) continue;
    p.dead = false;
    p.hp = playerMaxHp(p);
    const spawn = spawnPointNearTownCenter(p);
    p.x = spawn.x;
    p.y = spawn.y;
  }
}

export function colonistDeathText(c: Colonist): string {
  if (isWardPriest(c)) return "The Ward Priest has died";
  if (c.kind === "hero") return `${c.heroName ?? "A hero"} has fallen: back at the next dawn or dusk for ${heroRespawnFee(c.id)} gold`;
  const name = c.kind.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase());
  return `${/^[aeiou]/.test(name) ? "An" : "A"} ${name} has died`;
}

export function damageColonist(colonist: Colonist, amount: number) {
  // Armour & weapons: armour scales every blow taken (max HP is unchanged).
  if ((colonist.armourTier ?? 0) > 0) {
    const raw = amount;
    amount *= armourDamageTakenMult(colonist);
    equipEvent({ type: "taken", id: colonist.id, tier: colonist.armourTier, amount, detail: String(raw) });
  }
  // Hero phase 3: a hero's own gear + level (the same HeroStats as the player); Q3b.4: worn armour lets more through.
  if (colonist.kind === "hero") {
    const prof = heroProfileFor(heroKey(colonist.id));
    amount *= prof.stats.damageTakenMult * heroArmourWearMult(prof);
  }
  // Q3b.4: every blow wears the armour (one subtraction).
  if (amount > 0) wearUnitArmour(colonist);
  // NPC stats: Strength is health (blows taken shrink; 1 at Strength 5).
  amount *= healthTakenMult(colonist);
  // Hero phase 4: a ward shield soaks it first.
  colonist.hp -= absorbWithWard("c:" + colonist.id, amount);
  // Forts phase E: a trader wagon is wrecked (no grave, no respawn: its post replaces it, wagons.ts).
  if (colonist.kind === "wagon") {
    if (colonist.hp > 0) noteWagonHit(colonist);
    else {
      onWagonDestroyed(colonist);
      colonists.delete(colonist.id);
    }
    return;
  }
  if(colonist.hp<=0&&companionDowned(colonist))return;
  // Companions section 2: a party follower is knocked out (carried to a Church), never killed.
  if(colonist.hp<=0&&followerKnockedOut(colonist))return;
  if (colonist.hp <= 0 && isSummoned(colonist)) {
    // A summoned skeleton crumbles: no grave, toast or respawn.
    summonedUntil.delete(colonist.id);
    releaseResourceReservation(colonist);
    colonists.delete(colonist.id);
    return;
  }
  if (colonist.hp <= 0) {
    // A dead recruit is owed no more wages and leaves no post to refill.
    const wasRecruit = recruitGone(colonist.id, true);
    // A trainee killed mid-training: the gear taken for it goes back to the stock.
    if (colonist.training) cancelTraining(colonist);
    if (state.pendingFalls.length < 128) state.pendingFalls.push("c:"+colonist.id);
    noteRoomBlood(colonist.x, colonist.y);
    if (!colonist.creativeSpawned) { noteLoss(colonist.clan ?? 0, 1); noteDeath(colonist.clan ?? 0, false); } // Q6.6: a hard night? Q7.5: the reign's tally
    // Q3b.3: a soldier's body holds the gear it wore (whoever holds the field loots it: spoils.ts / bandLoot.ts).
    const kit: BodyGearPiece[] = [];
    if (!colonist.creativeSpawned && !colonist.levyOf) {
      const taken = `your ${colonist.kind.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase())}`;
      if (colonist.weaponTier) kit.push({ slot: "weapon", tier: colonist.weaponTier, condition: pieceCondition(colonist, "weapon"), taken });
      if (colonist.armourTier) kit.push({ slot: "armour", tier: colonist.armourTier, condition: pieceCondition(colonist, "armour"), taken });
    }
    gravestones.push({ x: colonist.x, y: colonist.y, variant: Math.random() < 0.5 ? 0 : 1, ...(kit.length ? { gear: kit, id: colonist.id, kind: colonist.kind, t: state.cycleTick, fallen: colonist.clan ?? 0 } : {}) });
    // Creative mode: spawned units die quietly and never respawn.
    if (!colonist.creativeSpawned) {
      broadcastEvent("death", colonistDeathText(colonist));
      // Town crier: losses for the dawn raid outcome; a named villager is mourned in the dusk news.
      crierNoteLoss(colonist.clan ?? 0);
      if (colonist.person) crierAnnounce(colonist.clan ?? 0, "death", `${colonist.person.name} has died`, { subject: colonist.person.name, key: `death:${colonist.id}` });
    }
    notePlayerCasualty(colonist);
    noteVillagerDeath(colonist);
    releaseResourceReservation(colonist);
    // Siege engines are rebuilt at their workshop, never respawned.
    // Forts phase F: a vassal's levy never respawns (its garrison regrows; relation pays).
    if (colonist.levyOf) noteLevyDied(colonist);
    else if (!wasRecruit && !colonist.creativeSpawned && !isWardPriest(colonist) && !isSiegeKind(colonist.kind)) queueRespawn(colonist);
    colonists.delete(colonist.id);
    chargeRuns.delete(colonist.id);
    if (colonist.kind === "hero") state.heroRosterVersion++;
  }
}

export function handlePlayerAttack(attacker: Player) {
  // Compatibility for old clients. New clients send press/release and an explicit aim angle.
  const at=attacker.interior??attacker;
  let angle=Math.atan2(attacker.input.dy,attacker.input.dx),best=Infinity;
  if(attacker.interior)angle=legacyMineAttackAim(attacker)??angle;
  else if(!attacker.input.dx&&!attacker.input.dy)for(const m of [...mobs.values(),...wildlife.values(),...players.values()]){
    if(m===attacker)continue;
    const d=Math.hypot(m.x-at.x,m.y-at.y);if(d<best){best=d;angle=Math.atan2(m.y-at.y,m.x-at.x);}
  }
  queuePlayerAttack(attacker,false,angle);
}

export function damageTownCenter(tc: TownCenter, amount: number) {
  tc.hp -= amount;
  if (tc.hp <= 0) destroyTownCenter(tc);
}

export function buildingBaseHp(t: TileType): number {
  if(t===TileType.Rampart)return 1800;
  if(isLargeGate(t))return 1400;
  if(isWideBridge(t))return 900;
  if(t===TileType.WallLadder)return 200;
  if (t === TileType.Wall) return BUILDING_HP_WALL;
  if (t === TileType.StoneWall) return BUILDING_HP_STONE_WALL;
  if (t === TileType.WoodDoor) return BUILDING_HP_WOOD_DOOR;
  if (t === TileType.StoneDoor) return BUILDING_HP_STONE_DOOR;
  if (t === TileType.WoodWindow) return BUILDING_HP_WOOD_WINDOW;
  if (t === TileType.StoneWindow) return BUILDING_HP_STONE_WINDOW;
  // Animal paddocks (shared/src/animals.ts).
  if (t === TileType.PropFence) return PADDOCK_FENCE_HP;
  if (t === TileType.FenceGate) return PADDOCK_GATE_HP;
  if (isGateTile(t)) return BUILDING_HP_GATE;
  // Phase H: a moat's "HP" is how much filling the breach search's mobs must do.
  if (t === TileType.Moat) return MOAT_FILL_HP;
  if (
    BIG_BUILD_TILES.has(t) || t === TileType.CastleLevel2 || t === TileType.CastleLevel3 || t === TileType.Stables ||
    isTowerTile(t) || t === TileType.MilitiaCamp3
  )
    return BUILDING_HP_BIG;
  if (t === TileType.PropCrate || t === TileType.PropBarrel || t === TileType.PropCart || t === TileType.PropLanternPost || t === TileType.PrisonCage) return CAMP_PROP_HP;
  if (isHouseTile(t) || t === TileType.HunterHut || t === TileType.ForagerHut || t === TileType.ArcherPost) return BUILDING_HP_SMALL;
  return BUILDING_HP_WORKPLACE;
}

export function buildingMaxHp(tx: number, ty: number, t: TileType): number {
  const level = Math.min(Math.max(currentBuildingLevel(tx, ty, t), 1), 3);
  return Math.round(buildingBaseHp(t) * BUILDING_HP_LEVEL_MULT[level - 1]);
}

// HP of the building / Town Center at a tile (null: nothing damageable there).
export function structureHp(tx: number, ty: number): { hp: number; max: number } | null {
  if (!inBounds(tx, ty)) return null;
  const a=anchorOfTile(tx,ty);tx=a.x;ty=a.y;
  const t = state.tiles[tileIndex(tx, ty)] as TileType;
  if (t === TileType.TownCenter) {
    const tc = findTownCenterAt(tx, ty);
    return tc ? { hp: Math.max(0, tc.hp), max: townCenterMaxHp(tc.level) } : null;
  }
  // A bandit camp's props (crates, carts, its cage, watch posts) only count inside a standing camp.
  if (!isDamageableBuilding(t) && !isCampStructure(tx, ty)) return null;
  const max = buildingMaxHp(tx, ty, t);
  return { hp: Math.min(max, buildingHp.get(resourceKey(tx, ty)) ?? max), max };
}

export function healStructure(tx: number, ty: number, amount: number) {
  const a=anchorOfTile(tx,ty);tx=a.x;ty=a.y;
  const key = resourceKey(tx, ty);
  const tc = findTownCenterAt(tx, ty);
  if (tc && state.tiles[tileIndex(tx, ty)] === TileType.TownCenter) {
    tc.hp = Math.min(townCenterMaxHp(tc.level), tc.hp + amount);
    return;
  }
  const s = structureHp(tx, ty);
  if (!s) return;
  if (s.hp + amount >= s.max) buildingHp.delete(key);
  else buildingHp.set(key, s.hp + amount);
}

// Mob damage to the building (or Town Center) at a tile; at 0 HP it is destroyed.
// What the player never builds, by name when it falls.
const CAMP_NAMES: Partial<Record<TileType, string>> = { [TileType.BanditTower]: "Bandit tower", [TileType.BanditTent]: "Bandit tent", [TileType.BanditHall]: "Bandit hall" };
export function damageBuilding(tx: number, ty: number, amount: number) {
  const a=anchorOfTile(tx,ty);tx=a.x;ty=a.y;
  const t = state.tiles[tileIndex(tx, ty)] as TileType;
  // Forts phase C: damage to a human settlement's building turns it hostile.
  const own0 = ownerAt(tileIndex(tx, ty));
  if (own0 !== 0) noteSettlementAttacked(ownerSiteIds[own0 - 1],undefined,false);
  if (t === TileType.TownCenter) {
    const tc = findTownCenterAt(tx, ty);
    if (tc) damageTownCenter(tc, amount);
    return;
  }
  const s = structureHp(tx, ty);
  if (!s) return;
  const hp = s.hp - amount;
  // Agriculture extras: a burning (or destroyed) Bakery loses the clan's sourdough starter.
  if (t === TileType.Bakery && own0 === 0) bakeryBurned(tx, ty, hp / s.max);
  if (hp > 0) {
    buildingHp.set(resourceKey(tx, ty), hp);
    return;
  }
  // Destroyed: the same clean-up as a player demolishing it (posted workers, level, site, HP).
  const index = tileIndex(tx, ty);
  const owner = ownerAt(index);
  // Village people: named villagers whose home / workplace / Church this was remember it.
  if (owner === 0) { noteLoss(clanIdAtIndex(tileIndex(tx, ty)), 0.5); noteVillageBuildingLost(tx, ty, t); }
  demolishTile(tx, ty, t);
  if (owner !== 0) {
    // Forts phase A: an NPC site's wall / gate leaves walkable Rubble (a breach gap); whatever it was,
    // the ground is nobody's now.
    setOwner(index, 0);
    if (isWallTile(t) || t === TileType.Gate) {
      setTile(index, TileType.Rubble);
      broadcastTileUpdate(tx, ty, TileType.Rubble);
    }
  }
  // Phase H: a moat the mobs filled is walkable Rubble (a destroyed drawbridge is back to Moat: demolishTile).
  if (t === TileType.Moat) {
    setTile(index, TileType.Rubble);
    broadcastTileUpdate(tx, ty, TileType.Rubble);
  }
  broadcastEvent("death", `${BUILDING_NAMES[t] ?? CAMP_NAMES[t] ?? "A building"} destroyed`);
}

// Flattened [tile index, hp permille] per damaged building and Town Center (see damagedBuildings).
export function damagedBuildingsForSnapshot(): number[] {
  const out: number[] = [];
  for (const key of Array.from(buildingHp.keys())) {
    const tile = keyToTile(key);
    const s = tile ? structureHp(tile.x, tile.y) : null;
    // The building is gone (or became something undamageable) some other way: drop the record.
    if (!tile || !s || state.tiles[tileIndex(tile.x, tile.y)] === TileType.TownCenter) {
      buildingHp.delete(key);
      continue;
    }
    if (s.hp < s.max) out.push(tileIndex(tile.x, tile.y), Math.floor((s.hp / s.max) * 1000));
  }
  for (const tc of state.townCenters) {
    const max = townCenterMaxHp(tc.level);
    if (tc.hp < max) out.push(tileIndex(tc.x, tc.y), Math.max(0, Math.floor((tc.hp / max) * 1000)));
  }
  // Camp hearths: a damaged one gets the same HP bar / flames as a damaged building.
  for (const h of hearths.values()) {
    if (!h.destroyed && h.hp < h.maxHp) out.push(tileIndex(h.x, h.y), Math.max(0, Math.floor((h.hp / h.maxHp) * 1000)));
  }
  return out;
}

// Runs `fn` with isWalkableTile answering for mobs (closed gates solid).
export function withHostileMover<T>(fn: () => T): T {
  const prev = state.hostileMover;
  state.hostileMover = true;
  try {
    return fn();
  } finally {
    state.hostileMover = prev;
  }
}

export function gateAt(index: number): GateState {
  const anchor=fortGateIndex(index);if(anchor!==index){const g=gateAt(anchor);gates.set(index,g);return g;}
  let g = gates.get(index);
  if (!g) {
    g = { open: false, lock: "auto", clearTicks: GATE_CLOSE_DELAY_TICKS, overrun: false };
    gates.set(index, g);
  }
  return g;
}

// A wall or a gate mobs can't walk through right now (the breach search's obstacles; phase H: moats too).
// Forts phase A: mobs only breach the colony's walls / gates (owner 0); NPC-owned ones are solid to them.
export function isBreachObstacle(tx: number, ty: number): boolean {
  if (!inBounds(tx, ty)) return false;
  const t = state.tiles[tileIndex(tx, ty)] as TileType;
  if (ownerAt(tileIndex(tx, ty)) !== 0) return false;
  return isWallTile(t) || t === TileType.Moat || (isGateTile(t) && !gatePassable(tileIndex(tx, ty), true));
}

// Forts phase A: the colony's breach obstacles: walls / gates of a hostile site.
export function isColonyBreachObstacle(tx: number, ty: number): boolean {
  if (!inBounds(tx, ty)) return false;
  const i = tileIndex(tx, ty);
  const t = state.tiles[i] as TileType;
  return isHostileOwner(ownerAt(i)) && (isWallTile(t) || (isGateTile(t) && !gatePassable(i, false)));
}

// Route cost of breaking through the wall / closed gate at a tile (integer: routeToBuilding's heap needs it).
export function breachStepCost(tx: number, ty: number): number {
  const hp = structureHp(tx, ty)?.hp ?? 0;
  // Towers of the wall's owner defend it (the colony's for a colony wall, the site's for a site wall).
  const owner = ownerAt(tileIndex(tx, ty));
  return 1 + Math.round(hp / BREACH_HP_PER_TILE) + BREACH_TOWER_PENALTY_TILES * livingTowersNear(tx, ty, GATE_TOWER_RANGE_TILES, owner).length;
}

// updateMob's once-a-second check for a mob on a building target.
export function mobTargetNeedsRepick(mob: Mob): boolean {
  if (mobsWithoutRoute.has(mob.id) && mob.path.length === 0) {
    mobsWithoutRoute.delete(mob.id);
    return true;
  }
  const tile = mob.targetType === "building" && mob.targetId ? keyToTile(mob.targetId) : null;
  return !!tile && isGateTile(state.tiles[tileIndex(tile.x, tile.y)]) && gatePassable(tileIndex(tile.x, tile.y), true);
}

// Per-tick spatial grid for the gate open check: updateGates builds it once per tick (when gates exist) so each
// gate looks at a 3x3 block of cells instead of every mob / colonist in the world; null outside updateGates (fallback scan).
const GATE_GRID_CELL = GATE_OPEN_RANGE_PX * 2;
type GateGrid = { mobs: Map<number, Mob[]>; colonists: Map<number, Colonist[]> };
let gateGrid: GateGrid | null = null;
const gateCell = (x: number, y: number) => Math.floor(x / GATE_GRID_CELL) * 65536 + Math.floor(y / GATE_GRID_CELL);

// The cells some gate looks at: nobody outside them needs a place in the grid.
let gateCells: { n: number; stamp: string; near: Set<number> } | null = null;
function cellsNearGates(): Set<number> {
  const stamp = tilesStamp();
  if (gateCells && gateCells.n === gates.size && gateCells.stamp === stamp) return gateCells.near;
  const near = new Set<number>();
  for (const index of gates.keys()) {
    const c = tileToPixelCenter({ x: index % state.WORLD_TILES_X, y: Math.floor(index / state.WORLD_TILES_X) });
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) near.add(gateCell(c.x + dx * GATE_GRID_CELL, c.y + dy * GATE_GRID_CELL));
  }
  gateCells = { n: gates.size, stamp, near };
  return near;
}

function buildGateGrid(): GateGrid {
  const g: GateGrid = { mobs: new Map(), colonists: new Map() };
  const near = cellsNearGates();
  for (const m of mobs.values()) {
    const k = gateCell(m.x, m.y);
    if (!near.has(k)) continue;
    const a = g.mobs.get(k);
    if (a) a.push(m);
    else g.mobs.set(k, [m]);
  }
  for (const c of colonists.values()) {
    const k = gateCell(c.x, c.y);
    if (!near.has(k)) continue;
    const a = g.colonists.get(k);
    if (a) a.push(c);
    else g.colonists.set(k, [c]);
  }
  return g;
}

// Calls `visit` for every unit in the 3x3 cells around (cx, cy) until it returns true.
function anyNear<T>(cells: Map<number, T[]>, cx: number, cy: number, visit: (u: T) => boolean): boolean {
  const gx = Math.floor(cx / GATE_GRID_CELL);
  const gy = Math.floor(cy / GATE_GRID_CELL);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const list = cells.get((gx + dx) * 65536 + (gy + dy));
      if (list) for (const u of list) if (visit(u)) return true;
    }
  }
  return false;
}

export function friendlyNearGate(cx: number, cy: number, owner = 0): boolean {
  const r2 = GATE_OPEN_RANGE_PX * GATE_OPEN_RANGE_PX;
  const grid = gateGrid;
  // Forts phase A: an NPC gate opens for its own site's awake mobs only.
  if (owner !== 0) {
    const mobHit = (m: Mob) => (m.x - cx) ** 2 + (m.y - cy) ** 2 <= r2 && siteNumber(m.siteId) === owner && !townGuardAtPost(m);
    if (grid ? anyNear(grid.mobs, cx, cy, mobHit) : Array.from(mobs.values()).some(mobHit)) return true;
    // Forts phase C: a neutral settlement's gate also opens for players / colonists by day.
    if (!siteGateWelcomes(owner)) return false;
  }
  for (const p of players.values()) {
    if (!p.dead && (p.x - cx) ** 2 + (p.y - cy) ** 2 <= r2) return true;
  }
  // Worker shops: a welcome visitor (Neutral+ settlement, or a travelling trader) at one of the clan's own gates.
  if (owner === 0) {
    const visHit = (m: Mob) => !!m.visitor && (m.x - cx) ** 2 + (m.y - cy) ** 2 <= r2 && visitorWelcome(m);
    if (grid ? anyNear(grid.mobs, cx, cy, visHit) : Array.from(mobs.values()).some(visHit)) return true;
  }
  const colHit = (c: Colonist) => (c.x - cx) ** 2 + (c.y - cy) ** 2 <= r2;
  if (grid) return anyNear(grid.colonists, cx, cy, colHit);
  for (const c of colonists.values()) if (colHit(c)) return true;
  return false;
}

// Anything standing in the gate's tile (a player's box overlapping it): the gate can't close on it.
export function gateOccupied(tx: number, ty: number): boolean {
  const inTile = (x: number, y: number) => Math.floor(x / TILE_SIZE) === tx && Math.floor(y / TILE_SIZE) === ty;
  const x0 = tx * TILE_SIZE;
  const y0 = ty * TILE_SIZE;
  for (const p of players.values()) {
    if (p.dead) continue;
    if (p.x + PLAYER_HALF_SIZE > x0 && p.x - PLAYER_HALF_SIZE < x0 + TILE_SIZE && p.y + PLAYER_HALF_SIZE > y0 && p.y - PLAYER_HALF_SIZE < y0 + TILE_SIZE) return true;
  }
  for (const c of colonists.values()) if (inTile(c.x, c.y)) return true;
  for (const m of mobs.values()) if (inTile(m.x, m.y)) return true;
  for (const a of wildlife.values()) if (inTile(a.x, a.y)) return true;
  return false;
}

export function evaluateGateOverrun(index: number, g: GateState) {
  const tx = index % state.WORLD_TILES_X;
  const ty = Math.floor(index / state.WORLD_TILES_X);
  const c = tileToPixelCenter({ x: tx, y: ty });
  const range = GATE_OVERRUN_RANGE_TILES * TILE_SIZE;
  const owner = ownerAt(index);
  if (owner !== 0) {
    // Forts phase A, an NPC gate: the colony's soldiers and players near it against the site's mobs and
    // towers there; overrun only with no living tower of the site within GATE_TOWER_RANGE_TILES.
    let attackers = 0;
    let defenders = 0;
    for (const col of colonists.values()) {
      if (isGuardOrMilitiaKind(col.kind) && Math.hypot(col.x - c.x, col.y - c.y) <= range) attackers += Math.max(0, col.hp);
    }
    for (const p of players.values()) if (!p.dead && Math.hypot(p.x - c.x, p.y - c.y) <= range) attackers += Math.max(0, p.hp);
    // Nobody at the gate (nearly every gate in the world): no need to count its defenders.
    if (attackers === 0) { g.overrun = false; return; }
    for (const m of mobs.values()) {
      if (siteNumber(m.siteId) === owner && Math.hypot(m.x - c.x, m.y - c.y) <= range) defenders += Math.max(0, m.hp);
    }
    for (const t of livingTowersNear(tx, ty, GATE_OVERRUN_RANGE_TILES, owner)) defenders += structureHp(t.x, t.y)?.hp ?? 0;
    g.overrun = attackers > 0 && attackers > defenders && livingTowersNear(tx, ty, GATE_TOWER_RANGE_TILES, owner).length === 0;
    return;
  }
  let hostile = 0;
  for (const m of mobs.values()) {
    if (m.passive || isDormantGuardian(m) || (m.isDeserter && !m.deserterActive)) continue;
    if (Math.hypot(m.x - c.x, m.y - c.y) <= range) hostile += Math.max(0, m.hp);
  }
  if (hostile === 0) { g.overrun = false; return; }
  let defence = 0;
  for (const col of colonists.values()) {
    if (isGuardOrMilitiaKind(col.kind) && Math.hypot(col.x - c.x, col.y - c.y) <= range) defence += Math.max(0, col.hp);
  }
  for (const t of livingTowersNear(tx, ty, GATE_OVERRUN_RANGE_TILES, 0)) defence += structureHp(t.x, t.y)?.hp ?? 0;
  const overrun = hostile > 0 && hostile > defence && livingTowersNear(tx, ty, GATE_TOWER_RANGE_TILES, 0).length === 0;
  if (overrun && !g.overrun) broadcastEvent("raid", "Gate overrun");
  g.overrun = overrun;
}

// Once per tick: registry upkeep, auto open / close, and (once a second) the overrun check.
export function updateGates(forceOverrunCheck = false) {
  if (state.gateTilesDirty) {
    for (const i of tileIndicesOfAny([...FORT_GATES, TileType.Gate, TileType.Drawbridge, TileType.WoodDoor, TileType.StoneDoor, TileType.FenceGate])) gateAt(i);
    for (const index of Array.from(gates.keys())) if (!isGateTile(state.tiles[index])) gates.delete(index);
    state.gateTilesDirty = false;
  }
  if (state.cycleTick % TICK_RATE === 0) {
    for (const id of Array.from(mobsWithoutRoute)) if (!mobs.has(id)) mobsWithoutRoute.delete(id);
  }
  gateGrid = gates.size > 0 ? buildGateGrid() : null;
  try {
  for (const [index, g] of gates) {
    if (isFortPart(state.tiles[index])) continue;
    // Forts phase B: a sleeping fort's gates do not tick.
    if (siteNumAsleep(ownerAt(index))) continue;
    const tx = index % state.WORLD_TILES_X;
    const ty = Math.floor(index / state.WORLD_TILES_X);
    const c = tileToPixelCenter({ x: tx, y: ty });
    if (g.lock === "open") {
      g.open = true;
    } else if (g.lock === "auto" && friendlyNearGate(c.x, c.y, ownerAt(index))) {
      g.open = true;
      g.clearTicks = 0;
    } else {
      if (g.lock === "auto") g.clearTicks++;
      const shouldClose = g.lock === "closed" || g.clearTicks >= GATE_CLOSE_DELAY_TICKS;
      if (g.open && shouldClose && !gateOccupied(tx, ty)) g.open = false;
    }
    if (forceOverrunCheck || state.cycleTick % TICK_RATE === 0) evaluateGateOverrun(index, g);
  }
  } finally {
    gateGrid = null;
  }
}

export function gatesForSnapshot(): number[] {
  const out: number[] = [];
  for (const [index, g] of gates) {
    if (isFortPart(state.tiles[index])) continue;
    out.push(
      index,
      (g.open ? GATE_FLAG_OPEN : 0) |
        (g.lock === "open" ? GATE_FLAG_LOCK_OPEN : 0) |
        (g.lock === "closed" ? GATE_FLAG_LOCK_CLOSED : 0) |
        (g.overrun ? GATE_FLAG_OVERRUN : 0) |
        (ownerAt(index) !== 0 ? GATE_FLAG_FOREIGN : 0)
    );
  }
  return out;
}

export function handleSetGateLock(tx: number, ty: number, lock: unknown) {
  if (!inBounds(tx, ty) || !isGateTile(state.tiles[tileIndex(tx, ty)]) || ownerAt(tileIndex(tx, ty)) !== 0) return;
  if (lock !== "auto" && lock !== "open" && lock !== "closed") return;
  const g = gateAt(tileIndex(tx, ty));
  g.lock = lock;
  if (lock === "open") g.open = true;
  // Auto: start the close countdown now; the next tick re-opens it for anyone still near.
  if (lock === "auto") g.clearTicks = GATE_CLOSE_DELAY_TICKS;
}

// The one place that says what a Tower tile is (the gate logic asks it too).
export function isTowerTile(tile: TileType): boolean {
  return tile === TileType.Tower;
}

export function towerStatsForLevel(level: number) {
  return TOWER_STATS[Math.min(Math.max(level, 1), 3) - 1];
}

export function towerCostForLevel(level: number): Cost {
  return TOWER_COSTS[Math.min(Math.max(level, 1), 3) - 1];
}

export function towerCooldownTicks(level: number): number {
  return Math.max(1, Math.round(towerStatsForLevel(level).cooldownSeconds * TICK_RATE));
}

// Every standing Tower within radiusTiles (Euclidean, tile units) of tile (tx, ty). A Tower tile only
// exists while the building stands (destroyed -> demolished to Empty; unfinished -> ConstructionSite),
// so every one found is alive. A Tower whose upgrade is under way keeps shooting and counts.
// Forts phase A: `owner` given = only that owner's towers (0 = the colony's); omitted = every tower.
export function livingTowersNear(tx: number, ty: number, radiusTiles: number, owner?: number): Array<{ x: number; y: number; level: number }> {
  const out: Array<{ x: number; y: number; level: number }> = [];
  const r = Math.ceil(radiusTiles);
  for (let y = Math.max(0, ty - r); y <= Math.min(state.WORLD_TILES_Y - 1, ty + r); y++) {
    for (let x = Math.max(0, tx - r); x <= Math.min(state.WORLD_TILES_X - 1, tx + r); x++) {
      if (!isTowerTile(state.tiles[tileIndex(x, y)] as TileType)) continue;
      if (owner !== undefined && ownerAt(tileIndex(x, y)) !== owner) continue;
      if (Math.hypot(x - tx, y - ty) <= radiusTiles) out.push({ x, y, level: getBuildingLevel(x, y) });
    }
  }
  return out;
}

export function resolveTowerPlacement(tx: number, ty: number) {
  if (isTowerTile(state.tiles[tileIndex(tx, ty)] as TileType)) {
    tryLevelUpInPlace(tx, ty, [TileType.Tower]);
    return;
  }
  setTile(tileIndex(tx, ty), TileType.Tower);
  broadcastTileUpdate(tx, ty, TileType.Tower);
  towerCooldowns.delete(resourceKey(tx, ty));
}

// Mobs a Tower may shoot: never a dormant guardian (that would wake its site), a passive raid group
// still loitering at the edge, or a deserter that hasn't turned yet.
export function isTowerTarget(m: Mob): boolean {
  return !isDormantGuardian(m) && !m.passive && !(m.isDeserter && !m.deserterActive);
}

// Once per tick, after the mobs have moved.
export function updateTowers() {
  // World streaming phase 1: the tower index, not a full-map scan.
  for (const i of tileIndicesOf(TileType.Tower)) {
    if (!isTowerTile(state.tiles[i] as TileType)) continue;
    const tx = i % state.WORLD_TILES_X;
    const ty = Math.floor(i / state.WORLD_TILES_X);
    const key = resourceKey(tx, ty);
    const cooldown = towerCooldowns.get(key) ?? 0;
    if (cooldown > 1) {
      towerCooldowns.set(key, cooldown - 1);
      continue;
    }
    const level = getBuildingLevel(tx, ty);
    const stats = towerStatsForLevel(level);
    const cx = tx * TILE_SIZE + TILE_SIZE / 2;
    const cy = ty * TILE_SIZE + TILE_SIZE / 2;
    // Forts phase A: an NPC site's tower shoots the colony (players and colonists) instead of mobs.
    if (isHostileOwner(ownerAt(i))) {
      // Forts phase B: a sleeping fort's towers do not fire; its anti-kite surge adds range.
      // Forts phase C: a neutral settlement's towers hold fire.
      if (siteNumAsleep(ownerAt(i)) || siteNumNeutral(ownerAt(i))) continue;
      if (siteTowerShot(key, cx, cy, (stats.rangeTiles + siteTowerRangeBonus(ownerAt(i))) * TILE_SIZE, stats.damage)) towerCooldowns.set(key, towerCooldownTicks(level));
      else towerCooldowns.set(key, 0);
      continue;
    }
    let best: Mob | null = null;
    let bestD = stats.rangeTiles * TILE_SIZE;
    for (const m of mobs.values()) {
      if (!isTowerTarget(m)) continue;
      const d = Math.hypot(m.x - cx, m.y - cy);
      if (d <= bestD) {
        bestD = d;
        best = m;
      }
    }
    if (!best) {
      towerCooldowns.set(key, 0);
      continue;
    }
    // Shot from the top of the tower art.
    state.pendingEffects.push({ fromX: cx, fromY: cy - TILE_SIZE / 3, toX: best.x, toY: best.y });
    // Clans: a kill's gold goes to the tower's clan.
    enterClan(clanIdAtIndex(i));
    damageMob(best, stats.damage, "b:" + key);
    resetClan();
    towerCooldowns.set(key, towerCooldownTicks(level));
  }
}

// One shot of a site tower at the nearest player or colonist in range; false when nobody is in range.
export function siteTowerShot(key: string, cx: number, cy: number, range: number, damage: number): boolean {
  let bestD = range;
  let player: Player | null = null;
  let colonist: Colonist | null = null;
  if (!state.testPlayersIgnored) {
    for (const p of players.values()) {
      const d = p.dead || p.interior ? Infinity : Math.hypot(p.x - cx, p.y - cy);
      if (d <= bestD) {
        bestD = d;
        player = p;
      }
    }
  }
  for (const c of colonists.values()) {
    if (Math.abs(c.x - cx) > bestD || Math.abs(c.y - cy) > bestD) continue;
    const d = Math.hypot(c.x - cx, c.y - cy);
    if (d <= bestD) {
      bestD = d;
      colonist = c;
      player = null;
    }
  }
  const target = colonist ?? player;
  if (!target) return false;
  state.pendingEffects.push({ fromX: cx, fromY: cy - TILE_SIZE / 3, toX: target.x, toY: target.y });
  if (colonist) damageColonist(colonist, damage);
  else damagePlayer(player!, damage);
  towerEvents.push({ tick: state.cycleTick, tower: key, target: colonist ? "c:" + colonist.id : "p:" + player!.id, damage });
  if (towerEvents.length > 50) towerEvents.shift();
  return true;
}

export function towerInfoLines(level: number): string[] {
  const line = (l: number) => {
    const s = towerStatsForLevel(l);
    return `${s.damage} damage every ${s.cooldownSeconds}s, range ${s.rangeTiles} tiles`;
  };
  const lines = [`Lv${level}: shoots the nearest monster: ${line(level)}`];
  if (level < 3) lines.push(`Next level: ${line(level + 1)}`);
  lines.push("No workers or population needed");
  return lines;
}
