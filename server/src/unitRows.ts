// The soldiers, villagers and mobs of a snapshot (index.ts serverTick), one row each, 20 times a second
// (QUEUE-ENGINE-2026-12-16.md E11). Plain field writes in place of object spreads: with 1,000 soldiers the spreads were
// the dearest part of a snapshot. The field order is the order on the wire.
import { watchLevel } from "@colony/shared/watch";
import { HungerMark, type ColonistSnapshot, type MobSnapshot } from "@colony/shared/protocol";
import { isSoldierKind } from "./unitKinds.js";
import { followOwnerId, recoverDaysLeft } from "./followers.js";
import { isAtShelter } from "./colonists.js";
import { conversationHeld, walkingAndTalking } from "./conversationHold.js";
import { duelLive } from "./duelCombat.js";
import { heroKey, heroProfileFor } from "./heroes.js";
import { weddingInside } from "./romance.js";
import { soldierSnapshot } from "./soldierLevels.js";
import { colonists, mobs, summonedUntil } from "./state.js";
import { wagonSnapshot } from "./wagons.js";

import { zoneCarryOf } from "./zones.js";

const tenth = (v: number) => Math.round(v * 10) / 10;

export function colonistRows(big: boolean): ColonistSnapshot[] {
  const out: ColonistSnapshot[] = [];
  for (const c of colonists.values()) {
    const r = {
      id: c.id, kind: c.kind, x: big ? tenth(c.x) : c.x, y: big ? tenth(c.y) : c.y, state: conversationHeld(c) && !walkingAndTalking.has(c.id) ? "idle" : c.state, hp: c.hp, maxHp: c.maxHp,
      postX: c.postX, postY: c.postY, stance: c.stance,
    } as ColonistSnapshot;
    if (c.partyCastId) { r.partyCastId = c.partyCastId; r.heroName = c.heroName; }
    if (isAtShelter(c) || weddingInside(c)) r.sheltered = true;
    else if (!big) r.sheltered = false;
    if (c.watchXp || c.watch) {
      r.watchLevel = watchLevel(c.watchXp ?? 0);
      r.watchXp = c.watchXp ?? 0;
      if (c.watch) r.watchZone = c.watch.zoneId;
    }
    if (c.armourTier) r.armourTier = c.armourTier;
    if (c.weaponTier) r.weaponTier = c.weaponTier;
    if (c.soldierXp !== undefined && isSoldierKind(c.kind)) {
      const s = soldierSnapshot(c);
      r.soldierLevel = s.soldierLevel;
      if (s.soldierXpPct !== undefined) r.soldierXpPct = s.soldierXpPct;
    }
    if (c.hiredHealer) r.hiredHealer = true;
    if (c.kind === "hero") { r.heroName = c.heroName; r.heroClass = c.heroClass; r.heroLevel = heroProfileFor(heroKey(c.id)).level; }
    if (summonedUntil.size && summonedUntil.has(c.id)) r.summoned = true;
    if (c.holdFire) r.holdFire = true;
    if (c.skirmish) r.skirmish = true;
    if (c.cycleCharge) r.cycleCharge = true;
    if (c.shape) r.shape = c.shape;
    if (c.clan) r.clan = c.clan;
    if (c.wagon) r.wagon = wagonSnapshot(c);
    if (c.person) r.name = c.person.name;
    if (c.follow) Object.assign(r, followOwnerId(c));
    if (c.recover) r.recover = recoverDaysLeft(c);
    if (c.person?.child) r.child = true;
    if (c.training) r.training = 1 - c.training.ticksLeft / c.training.ticksTotal;
    const haul = zoneCarryOf(c);
    if (haul) r.haul = haul;
    out.push(r);
  }
  return out;
}

export function mobRows(big: boolean): MobSnapshot[] {
  const out: MobSnapshot[] = [];
  for (const m of mobs.values()) {
    const r = { id: m.id, kind: m.kind, x: big ? tenth(m.x) : m.x, y: big ? tenth(m.y) : m.y, hp: big ? tenth(m.hp) : m.hp, maxHp: m.maxHp } as MobSnapshot;
    const duel = duelLive(m);
    if (duel) r.duel = duel;
    if (m.mark !== HungerMark.None) r.mark = m.mark;
    if (m.boss) r.boss = m.boss;
    if (m.scale !== undefined && m.scale !== 1) r.scale = m.scale;
    out.push(r);
  }
  return out;
}
