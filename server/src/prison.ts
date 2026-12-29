// prison.ts (F12 to F15, FIXES-2026-12-28): prisoners in the player's Prison come over in time while they are fed, sooner
// when the hero talks to them (renown and a gift help); one who has come over becomes a worker or a soldier, as the player
// chooses. Tuning in shared/src/prison.ts; who is held and what they eat in prisonStore.ts.
import { TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { PRISON, renownSway, type PrisonAct, type PrisonerView, type PrisonInfo } from "@colony/shared/prison";
import { GAME_DAY_TICKS } from "./constants.js";
import { clans, state, type Clan } from "./state.js";
import { clanById, clanTownCenters, withClan } from "./clans.js";
import { newPerson, spawnVillager } from "./colonists.js";
import { spawnSoldierAt } from "./creative.js";
import { findAdjacentWalkable } from "./pathfinding.js";
import { broadcastEvent } from "./net.js";
import { gameDay } from "./today.js";
import { addRenown, renownOf } from "./renown.js";
import { cellsOf, heldBy, prisonHooks, prisonTiles, type Held } from "./prisonStore.js";
import { prisonerTroop, ransomOf, RENOWN_PER_FREED } from "./prisoners.js";
import type { Player } from "./types.js";

const kindLabel = (k: string) => k.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase());
const drop = (clan: Clan, h: Held) => { clan.progress.prison = heldBy(clan).filter((x) => x !== h); };
const nameOf = (h: Held) => (h.person ??= newPerson("rescued")).name;

// Once a second (sim.ts).
export function updatePrisons() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  for (const clan of clans) {
    const held = heldBy(clan);
    if (!held.length) continue;
    withClan(clan, () => {
      const cells = cellsOf(clan.id);
      if (held.length > cells) {
        const gone = held.length - cells;
        clan.progress.prison = held.slice(0, cells);
        broadcastEvent("build", `${gone} prisoner${gone === 1 ? "" : "s"} got away: there is no cell to hold them`);
      }
      for (const h of heldBy(clan)) {
        nameOf(h);
        if (!h.hungry) comeOver(h, TICK_RATE / GAME_DAY_TICKS / PRISON.CONVERT_DAYS);
      }
    });
  }
}
function comeOver(h: Held, by: number) {
  if (h.done >= 1) return;
  h.done = Math.min(1, h.done + by);
  if (h.done > 1 - 1e-9) {
    h.done = 1;
    broadcastEvent("build", `${nameOf(h)}, a prisoner, is ready to join you`);
  }
}

const viewOf = (h: Held): PrisonerView => ({
  id: h.id, name: nameOf(h), who: kindLabel(h.kind).trim(), done: h.done, hungry: !!h.hungry, ready: h.done >= 1,
  daysLeft: Math.ceil((1 - h.done) * PRISON.CONVERT_DAYS - 1e-6), ransom: ransomOf([h.kind]), soldier: prisonerTroop(h.kind) === "archer" ? "archer" : "militia",
});
export function prisonInfo(clanId: number): PrisonInfo {
  const held = heldBy(clanById(clanId)).map(viewOf);
  return { cells: cellsOf(clanId), held, hungry: held.filter((h) => h.hungry).length };
}

// The player's choice for one prisoner; what happened, in words.
export function prisonAct(p: Player, id: unknown, act: PrisonAct): string {
  const clan = clanById(p.clan ?? 0), h = heldBy(clan).find((x) => x.id === id);
  if (!h) return "They are no longer here";
  return withClan(clan, () => {
    const name = nameOf(h);
    if (act === "ransom") {
      const gold = ransomOf([h.kind]);
      drop(clan, h);
      state.stock.gold += gold;
      return `${name} is ransomed for ${gold} gold`;
    }
    if (act === "free") {
      drop(clan, h);
      return `${name} is let go: renown +${addRenown(clan, RENOWN_PER_FREED)}`;
    }
    return "";
  });
}

Object.assign(prisonHooks, { info: prisonInfo });
