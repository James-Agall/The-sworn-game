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
import { cellsOf, heldBy, inCell, prisonHooks, prisonTiles, type Held } from "./prisonStore.js";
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
      // No cell for them (the prison fell): to the Town Hall; without one either, they get away.
      const jailed = held.filter((h) => !h.at), over = jailed.slice(cellsOf(clan.id)), s = over.length === 1 ? "" : "s";
      if (over.length && clanTownCenters().length) {
        for (const h of over) h.at = "hall";
        broadcastEvent("build", `${over.length} prisoner${s} kept at the Town Hall: there is no cell to hold them`);
      }
      const gone = clanTownCenters().length ? [] : held.filter((h) => h.at === "hall" || over.includes(h));
      if (gone.length) {
        clan.progress.prison = held.filter((h) => !gone.includes(h));
        broadcastEvent("build", `${gone.length} prisoner${gone.length === 1 ? "" : "s"} got away: there is no cell to hold them`);
      }
      for (const h of heldBy(clan)) {
        nameOf(h);
        if (inCell(h) && !h.hungry) comeOver(h, TICK_RATE / GAME_DAY_TICKS / PRISON.CONVERT_DAYS);
      }
    });
  }
}
function comeOver(h: Held, by: number) {
  if (h.done >= 1) return;
  h.done = Math.min(1, h.done + by);
  if (h.done > 1 - 1e-9) {
    h.done = 1;
    broadcastEvent("build", `${nameOf(h)}, a prisoner, is ready to join you. Choose at the Prison: a worker or a soldier`);
  }
}

const viewOf = (h: Held): PrisonerView => ({
  id: h.id, name: nameOf(h), who: kindLabel(h.kind).trim(), done: h.done, hungry: !!h.hungry, ready: h.done >= 1,
  daysLeft: Math.ceil((1 - h.done) * PRISON.CONVERT_DAYS - 1e-6), ransom: ransomOf([h.kind]), soldier: prisonerTroop(h.kind) === "archer" ? "archer" : "militia",
});
// Those in the cells (and on their way there), or, for `hall`, those kept at the Town Hall.
export function prisonInfo(clanId: number, hall = false): PrisonInfo {
  const held = heldBy(clanById(clanId)).filter((h) => (hall ? h.at === "hall" : !h.at)).map(viewOf);
  return { cells: cellsOf(clanId), held, hungry: held.filter((h) => h.hungry).length, ...(hall ? { hall } : {}) };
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
    if (act !== "worker" && act !== "soldier") return "";
    if (h.done < 1) return `${name} is not ready to join you yet`;
    const i = prisonTiles(clan.id)[0] ?? (clanTownCenters()[0] ? clanTownCenters()[0].y * state.WORLD_TILES_X + clanTownCenters()[0].x : -1);
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X), at = findAdjacentWalkable(x, y);
    const tc = clanTownCenters().sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    if (!at || !tc) return "There is no way out of the prison for them";
    const px = (at.x + 0.5) * TILE_SIZE, py = (at.y + 0.5) * TILE_SIZE;
    if (act === "worker") {
      const c = spawnVillager(tc, h.person!);
      Object.assign(c, { x: px, y: py });
      drop(clan, h);
      return `${name} walks free and joins your town as a worker`;
    }
    const kind = prisonerTroop(h.kind), c = spawnSoldierAt(kind, px, py, clan.id, { level: 1 });
    if (!c) return "There is no room before the prison for them to stand";
    c.person = h.person;
    drop(clan, h);
    return `${name} takes your oath and joins your soldiers (${kind === "archer" ? "archer" : "militia"})`;
  });
}

// One talk a day with each prisoner; a gift may go with it.
export function persuade(p: Player, h: Held, gift = false): string {
  const clan = clanById(p.clan ?? 0), day = gameDay();
  if (h.hungry) return `"Talk to me when I have eaten."`;
  if ((gift ? h.gift : h.talked) === day) return gift ? `"You have been good to me today already."` : `"I heard you the first time. Come back tomorrow."`;
  return withClan(clan, () => {
    if (gift) {
      if (state.stock.gold < PRISON.GIFT_GOLD) return "You have no gold to spare";
      state.stock.gold -= PRISON.GIFT_GOLD;
      h.gift = day;
    } else h.talked = day;
    const sway = renownSway(renownOf(clan));
    comeOver(h, (gift ? PRISON.GIFT : PRISON.TALK) * sway);
    return h.done >= 1 ? `"All right. I am with you."` : gift ? `"That is more than my last captain ever gave me."` : sway >= 1.6 ? `"I have heard what they say of you. Perhaps it is true."` : `"I will think about what you said."`;
  });
}

// The hero at the prison door (herolife.ts): "" the list, "<id>" one prisoner, "<id>:<act>" something said or done.
function page(p: Player, arg = ""): ReturnType<typeof prisonHooks.page> {
  const clan = clanById(p.clan ?? 0), [id, act] = arg.split(":");
  let said = "";
  let h = heldBy(clan).find((x) => x.id === id);
  if (h && (act === "talk" || act === "gift")) said = persuade(p, h, act === "gift");
  else if (h && act) said = prisonAct(p, id, act as PrisonAct);
  h = heldBy(clan).find((x) => x.id === id);
  if (h) {
    const v = viewOf(h), day = gameDay(), one = (label: string, what: string, disabled?: string) => ({ label, action: "prison" as const, arg: `${id}:${what}`, ...(disabled ? { disabled } : {}) });
    return {
      text: `${said ? `${said}\n\n` : ""}${v.name}, ${v.who}. ${v.ready ? "Ready to join you." : `${Math.floor(v.done * 100)}% won over${v.hungry ? "; hungry, and will not listen until fed" : `, ${v.daysLeft} day${v.daysLeft === 1 ? "" : "s"} more at most`}.`}`,
      choices: [
        ...(v.ready ? [one("Join us as a worker.", "worker"), one(`Join us as a soldier (${v.soldier}).`, "soldier")]
          : [one("Join us. You would be welcome here.", "talk", h.talked === day ? "You have talked today: come back tomorrow" : undefined), one(`Here, for your trouble (${PRISON.GIFT_GOLD} gold).`, "gift", h.gift === day ? "One gift a day" : undefined)]),
        one(`Your people may buy you back (${v.ransom} gold).`, "ransom"), one("You are free to go.", "free"),
        { label: "Speak to another.", action: "prison", arg: "" },
      ],
    };
  }
  const info = prisonInfo(clan.id);
  return {
    text: `${said ? `${said}\n\n` : ""}${info.held.length ? `${info.held.length} of ${info.cells} cells taken.` : "The cells are empty. Beaten enemies your troops take alive are led here by a guard."}`,
    choices: info.held.map((v) => ({ label: `Speak to ${v.name} (${v.ready ? "ready to join" : v.hungry ? "hungry" : `${Math.floor(v.done * 100)}%`}).`, action: "prison" as const, arg: v.id })),
  };
}
Object.assign(prisonHooks, { page, info: prisonInfo });
