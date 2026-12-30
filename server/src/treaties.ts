// Q4.10: what a clan and a town can do to each other by word, from the Towns window's Diplomacy tab (townTalk): war,
// peace, gifts, tribute to them, a demand for tribute, and asking for work. Built on the relation tiers (diplomacy.ts),
// the towns' arms (sites.ts provoked / hostileClans), power (vassals.ts) and quests (quests.ts). What stands between the
// two is kept in SiteDiplo.pact, saved with the town. Q3.8 personalities answer differently:
//   - war: an aggressive town sends hired blades at the clan's nearest town every WAR_RAID_DAYS (from its purse); a
//     passive one shuts its gates and offers peace for nothing after PASSIVE_TIRES_DAYS;
//   - peace: an aggressive town asks more, and refuses for AGGRESSIVE_PEACE_DAYS unless the clan is the stronger;
//   - gifts please a passive town more, regular tribute an aggressive one, whose fear of a big army it also stills;
//   - a demand needs the clan's power at DEMAND_POWER x the town's; an aggressive town takes a weak one as an insult;
//   - work: an aggressive town first wants camps cleared, a passive one goods.
import type { TalkAct, TalkOption, TownTalks } from "@colony/shared/towns";
import { TRADE_GOODS, type MobKind } from "@colony/shared/protocol";
import type { Player, SiteDiplo, SiteState } from "./types.js";
import { GAME_DAY_TICKS, SETTLEMENT_HOSTILE_TICKS } from "./constants.js";
import { clans, sites, state } from "./state.js";
import { clanById, townCentersOfClan, withClan } from "./clans.js";
import { clanInRange, diploOf, standingTown, tierOf } from "./diplomacy.js";
import { adjustRelation, calmSettlement, relationOf } from "./sites.js";
import { endVassalage, powerRatio, taxShare } from "./vassals.js";
import { forcePostQuest } from "./quests.js";
import { isAggressive, isPassive } from "./townPersonality.js";
import { launchRaid } from "./warbands.js";
import { sendEvent } from "./construction.js";
import { broadcastEvent } from "./net.js";
import { worldNews } from "./worldNews.js";
import { gameDay } from "./today.js";

export const WAR_RELATION = -60;
export const PEACE_RELATION = -20;
export const TRUCE_DAYS = 5;
export const PASSIVE_TIRES_DAYS = 3;
export const AGGRESSIVE_PEACE_DAYS = 2;
export const PEACE_GOLD = { aggressive: 120, passive: 60 };
export const GIFT_GOLD = 50;
export const GIFT_RELATION = { aggressive: 3, passive: 7 };
export const TRIBUTE_GOLD = 15;
export const TRIBUTE_RELATION = { aggressive: 4, passive: 2 };
export const DEMAND_POWER = { aggressive: 2, passive: 1.2 };
export const DEMAND_DAYS = 3;
export const DEMAND_RELATION = -12;
export const WAR_RAID_DAYS = 2;
export const WAR_RAID_RANGE_TILES = 220;
export const BLADE_GOLD = 15;
const WAR_RAID_MAX = 8;

type Temper = "aggressive" | "passive";
const temperOf = (s: SiteState): Temper => (isAggressive(s) ? "aggressive" : "passive");
type Pact = NonNullable<SiteDiplo["pact"]>;
const pactOf = (s: SiteState, clan: number): Pact => (diploOf(s, clan).pact ??= {});
export const atWar = (s: SiteState, clan: number) => s.diplo?.[clan]?.pact?.war !== undefined;
export const paysTribute = (s: SiteState, clan: number) => !!s.diplo?.[clan]?.pact?.pays;
const inArms = (s: SiteState, clan: number) => s.provoked && (s.hostileClans?.includes(clan) ?? false);

function peacePrice(s: SiteState, clan: number): number {
  const g = PEACE_GOLD[temperOf(s)];
  return powerRatio(clan, s) >= 1.5 ? Math.round(g / 2) : g;
}

function goToWar(s: SiteState, clan: number) {
  const p = pactOf(s, clan);
  p.war = gameDay();
  delete p.pays;
  delete p.truce;
  if (s.vassalOf === clan) endVassalage(s, "you are at war");
  s.provoked = true;
  s.hostileClans = [...new Set([...(s.hostileClans ?? []), clan])];
  s.hostileUntilTick = state.cycleTick + SETTLEMENT_HOSTILE_TICKS;
  state.ownerVersion++;
  const now = relationOf(clan, s.id);
  if (now > WAR_RELATION) adjustRelation(clan, s.id, WAR_RELATION - now);
  worldNews("feud", `war:${s.id}`, `${s.name} and ${clan === 0 ? "your people" : "a clan"} are at war`, { x: s.keepX, y: s.keepY }, { clan, said: `We are at war with ${s.name}` });
}
function makePeace(s: SiteState, clan: number) {
  const p = pactOf(s, clan);
  delete p.war;
  p.truce = gameDay() + TRUCE_DAYS;
  s.hostileClans = (s.hostileClans ?? []).filter((c) => c !== clan);
  if (s.provoked && !s.hostileClans.length) calmSettlement(s);
  const now = relationOf(clan, s.id);
  if (now < PEACE_RELATION) adjustRelation(clan, s.id, PEACE_RELATION - now);
  worldNews("feud", `peace:${s.id}`, `${s.name} and ${clan === 0 ? "your people" : "a clan"} make peace`, { x: s.keepX, y: s.keepY }, { clan, said: `We have made peace with ${s.name}` });
}

// Why `act` cannot be done now ("" = it can). In the clan's context.
function problem(s: SiteState, clan: number, player: Player, act: TalkAct): string {
  const p = s.diplo?.[clan]?.pact ?? {}, day = gameDay(), gold = state.creative ? Infinity : state.stock.gold ?? 0;
  const arms = inArms(s, clan), needs = (n: number) => (gold < n ? `Needs ${n} gold` : "");
  if (act === "war") return p.war !== undefined ? "You are at war" : (p.truce ?? 0) > day ? `You swore peace for ${p.truce! - day} more day${p.truce! - day === 1 ? "" : "s"}` : "";
  if (act === "peace") {
    if (!arms && p.war === undefined) return "You are not at war";
    if (p.war !== undefined && isAggressive(s) && day - p.war < AGGRESSIVE_PEACE_DAYS && powerRatio(clan, s) < 1) return "They will not hear of peace yet";
    return needs(peacePrice(s, clan));
  }
  if (act === "untribute") return p.pays ? "" : "You pay them nothing";
  if (arms || p.war !== undefined) return "Make peace first";
  if (act === "tribute" && p.pays) return "You already pay them";
  if ((act === "tribute" || act === "demand") && s.vassalOf === clan) return "They are your vassal";
  if (!clanInRange(s, clan, player)) return "Send your hero or a soldier to its walls";
  if (act === "gift") return p.gift === day ? "One gift a day" : needs(GIFT_GOLD);
  if (act === "tribute") return needs(TRIBUTE_GOLD);
  if (act === "demand" && (p.truce ?? 0) > day) return `You swore peace for ${p.truce! - day} more day${p.truce! - day === 1 ? "" : "s"}`;
  if (act === "demand") return p.pays ? "You pay them tribute yourself" : day - (p.demand ?? -99) < DEMAND_DAYS ? `They paid heed lately: wait ${DEMAND_DAYS - (day - p.demand!)} more day${DEMAND_DAYS - (day - p.demand!) === 1 ? "" : "s"}` : "";
  if (tierOf(clan, s) === "hostile") return "They will not deal with you";
  return p.asked === day ? "You asked today: come back tomorrow" : "";
}

export function talksFor(s: SiteState, clan: number, player: Player): TownTalks {
  const p = s.diplo?.[clan]?.pact ?? {}, day = gameDay(), t = temperOf(s), war = p.war !== undefined, arms = inArms(s, clan);
  const opt = (act: TalkAct, label: string, note: string): TalkOption => { const why = problem(s, clan, player, act); return { act, label, note, ...(why ? { blocked: why } : {}) }; };
  const options: TalkOption[] = war || arms
    ? [opt("peace", `Sue for peace (${peacePrice(s, clan)} gold)`, "They lay down their arms; neither side may start again for a while")]
    : [
        opt("gift", `Send a gift (${GIFT_GOLD} gold)`, `Standing +${GIFT_RELATION[t]}, once a day`),
        opt("work", "Ask for work", t === "aggressive" ? "They would rather have camps cleared; it goes on your quest list" : "They are mostly short of goods; it goes on your quest list"),
        p.pays ? opt("untribute", "Stop paying tribute", "They will take it badly")
          : opt("tribute", `Pay tribute (${TRIBUTE_GOLD} gold a day)`, `Standing +${TRIBUTE_RELATION[t]} a day, and your army does not alarm them`),
        opt("demand", "Demand tribute", `Once: part of their stores. Needs ${DEMAND_POWER[t]}x their strength (you have ${Math.round(powerRatio(clan, s) * 10) / 10}x)${t === "aggressive" ? "; a weak demand is an insult" : ""}`),
        opt("war", "Declare war", t === "aggressive" ? "They will send hired blades against your towns" : "They will shut their gates; their neighbours will think less of you"),
      ];
  return {
    state: war ? `At war for ${day - p.war!} day${day - p.war! === 1 ? "" : "s"}` : arms ? "Up in arms against you" : (p.truce ?? 0) > day ? `Sworn peace, ${p.truce! - day} more day${p.truce! - day === 1 ? "" : "s"}` : p.pays ? `At peace; you pay ${TRIBUTE_GOLD} gold a day` : "At peace",
    war: war || arms, options,
  };
}

const describe = (gold: number, goods: Record<string, number>) => [`${gold} gold`, ...Object.entries(goods).map(([k, n]) => `${n} ${k}`)].join(", ");

export function handleTownTalk(player: Player, num: unknown, act: unknown) {
  if (player.dead) return;
  const clan = player.clan ?? 0;
  withClan(clanById(clan), () => {
    const s = [...sites.values()].find((x) => x.num === num);
    if (!standingTown(s) || !s.sighted || typeof act !== "string" || !["war", "peace", "gift", "tribute", "untribute", "demand", "work"].includes(act)) return;
    const why = problem(s, clan, player, act as TalkAct);
    if (why) return sendEvent(player, "build", why);
    const p = pactOf(s, clan), day = gameDay(), t = temperOf(s);
    const pay = (n: number) => {
      if (!state.creative) state.stock.gold -= n;
      s.stock.gold = (s.stock.gold ?? 0) + n;
    };
    if (act === "war") {
      goToWar(s, clan);
      broadcastEvent("raid", `You are at war with ${s.name}${t === "aggressive" ? ": expect their hired blades" : ": they shut their gates"}`);
      if (t === "passive") for (const o of sites.values()) if (o !== s && standingTown(o) && isPassive(o) && Math.hypot(o.keepX - s.keepX, o.keepY - s.keepY) <= 160) adjustRelation(clan, o.id, -5);
    } else if (act === "peace") {
      pay(peacePrice(s, clan));
      makePeace(s, clan);
      broadcastEvent("milestone", `Peace with ${s.name}`);
    } else if (act === "gift") {
      pay(GIFT_GOLD);
      p.gift = day;
      diploOf(s, clan).lastGainDay = day;
      adjustRelation(clan, s.id, GIFT_RELATION[t]);
      broadcastEvent("build", `${s.name} accepts your gift (standing +${GIFT_RELATION[t]})`);
    } else if (act === "tribute") {
      p.pays = true;
      broadcastEvent("build", `You will pay ${s.name} ${TRIBUTE_GOLD} gold every dawn`);
    } else if (act === "untribute") {
      delete p.pays;
      adjustRelation(clan, s.id, -5);
      broadcastEvent("build", `You stop paying ${s.name} (standing -5)`);
    } else if (act === "demand") {
      const ratio = powerRatio(clan, s);
      p.demand = day;
      if (ratio >= DEMAND_POWER[t]) {
        const share = taxShare(ratio), gold = Math.floor((s.stock.gold ?? 0) * share), goods: Record<string, number> = {};
        for (const g of TRADE_GOODS) {
          const n = Math.floor((s.stock[g] ?? 0) * share);
          if (n <= 0) continue;
          goods[g] = n;
          s.stock[g] = (s.stock[g] ?? 0) - n;
          state.stock[g] = (state.stock[g] ?? 0) + n;
        }
        s.stock.gold = (s.stock.gold ?? 0) - gold;
        state.stock.gold = (state.stock.gold ?? 0) + gold;
        adjustRelation(clan, s.id, DEMAND_RELATION);
        broadcastEvent("build", `${s.name} gives in: ${describe(gold, goods)} (standing ${DEMAND_RELATION})`);
      } else {
        adjustRelation(clan, s.id, t === "aggressive" ? DEMAND_RELATION * 2 : DEMAND_RELATION / 2);
        if (t === "aggressive" && tierOf(clan, s) === "hostile") {
          goToWar(s, clan);
          broadcastEvent("raid", `${s.name} answers your demand with war`);
        } else broadcastEvent("build", `${s.name} laughs at your demand: you are not strong enough`);
      }
    } else {
      p.asked = day;
      let q: ReturnType<typeof forcePostQuest> = "";
      for (const kind of t === "aggressive" ? (["clearCamp", "defend", "deliver"] as const) : (["deliver", "clearCamp", "defend"] as const)) {
        q = forcePostQuest(s.id, clan, kind);
        if (typeof q !== "string") break;
      }
      sendEvent(player, "build", typeof q === "string" ? `${s.name} has no work for you today` : `${s.name} has work for you: see your quests`);
    }
  });
}

// sim.ts at dawn, after settlementsDawn.
export function treatiesDawn() {
  const day = gameDay();
  for (const s of sites.values()) {
    if (!standingTown(s)) continue;
    for (const c of clans) {
      const p = s.diplo?.[c.id]?.pact;
      if (!p || (p.war === undefined && !p.pays)) continue;
      withClan(clanById(c.id), () => {
        const d = diploOf(s, c.id);
        d.lastGainDay = day; // no drift back to neutral while either lasts
        if (p.pays) {
          if ((state.stock.gold ?? 0) < TRIBUTE_GOLD && !state.creative) {
            delete p.pays;
            adjustRelation(c.id, s.id, -5);
            broadcastEvent("raid", `No gold for ${s.name}'s tribute: they are offended`);
            return;
          }
          if (!state.creative) state.stock.gold -= TRIBUTE_GOLD;
          s.stock.gold = (s.stock.gold ?? 0) + TRIBUTE_GOLD;
          adjustRelation(c.id, s.id, TRIBUTE_RELATION[temperOf(s)]);
          return;
        }
        // At war: their arms stay up (hostility would run out by itself).
        s.provoked = true;
        s.hostileClans = [...new Set([...(s.hostileClans ?? []), c.id])];
        s.hostileUntilTick = state.cycleTick + SETTLEMENT_HOSTILE_TICKS;
        const days = day - p.war!;
        if (!isAggressive(s)) {
          if (days >= PASSIVE_TIRES_DAYS) {
            makePeace(s, c.id);
            broadcastEvent("milestone", `${s.name} is tired of war and offers peace: it is agreed`);
          }
          return;
        }
        if (days < 1 || (days - 1) % WAR_RAID_DAYS !== 0) return;
        const near = townCentersOfClan(c.id).map((t) => ({ t, d: Math.hypot(t.x - s.keepX, t.y - s.keepY) })).sort((a, b) => a.d - b.d)[0];
        const n = Math.min(WAR_RAID_MAX, Math.floor((s.stock.gold ?? 0) / BLADE_GOLD));
        if (!near || near.d > WAR_RAID_RANGE_TILES || n < 2) return;
        const kinds: MobKind[] = Array.from({ length: n }, (_, i) => (i % 4 === 3 ? "banditElite" : i % 2 ? "banditArcher" : "banditClubman"));
        if (launchRaid(s, near.t, kinds, "banditBand", Math.floor(state.cycleTick / GAME_DAY_TICKS), `${s.name} sends ${n} hired blades against you`)) s.stock.gold = (s.stock.gold ?? 0) - n * BLADE_GOLD;
      });
    }
  }
}
