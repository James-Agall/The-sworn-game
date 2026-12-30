// Q4.10 diplomacy with towns (treaties.ts), in-process on a seeded world with an aggressive and a passive town: every act
// (gift, tribute to them, demand, work, war, peace) changes the standing and what the town does, each in its own temper;
// the pact is saved with the town.
import assert from "node:assert/strict";
import { TILE_SIZE } from "@colony/shared/protocol";
import type { TalkAct } from "@colony/shared/towns";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld, setWorldSize } from "./src/worldgen.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { abstractRaids } from "./src/abstract.js";
import { clans, colonists, players, raidGroups, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { spawnSoldierAt } from "./src/creative.js";
import { findAdjacentWalkable } from "./src/pathfinding.js";
import { adjustRelation, relationOf } from "./src/sites.js";
import { siteIdNeutral } from "./src/siteLookup.js";
import { settlementsDawn, tierOf } from "./src/diplomacy.js";
import { powerRatio } from "./src/vassals.js";
import { quests } from "./src/quests.js";
import { townsSnapshot } from "./src/townRecruit.js";
import * as T from "./src/treaties.js";
import type { Player, SiteState } from "./src/types.js";

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
setWorldSize(512);
await generateWorld(11, (fn) => withClan(clans[0], fn));
const events: string[] = [];
const player = { id: "p", clan: 0, dead: false, profileKey: "profile:p", x: 0, y: 0, hp: 100, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (s: string) => { const m = JSON.parse(s); if (m.type === "event") events.push(m.text); } } } as unknown as Player;
players.set("p", player);
state.cycleTick = 6 * GAME_DAY_TICKS + 10;

withClan(clans[0], () => {
  const tc = state.townCenters[0];
  const near = (s: SiteState) => Math.hypot(s.keepX - tc.x, s.keepY - tc.y);
  const towns = [...sites.values()].filter((s) => s.faction === "human" && !s.cleared && !s.captured).sort((a, b) => near(a) - near(b));
  towns.forEach((s) => { s.sighted = true; s.stock.gold = 300; });
  const [fierce, mild] = towns;
  fierce.personality = "aggressive"; mild.personality = "passive";
  state.stock.gold = 1000;
  const goTo = (s: SiteState) => { const at = findAdjacentWalkable(s.x0 - 1, s.keepY) ?? findAdjacentWalkable(s.keepX, s.keepY)!; Object.assign(player, { x: (at.x + 0.5) * TILE_SIZE, y: (at.y + 0.5) * TILE_SIZE }); };
  const talk = (s: SiteState, act: TalkAct) => { events.length = 0; goTo(s); T.handleTownTalk(player, s.num, act); return events.join(" | "); };
  const view = (s: SiteState) => townsSnapshot(player).towns.find((t) => t.num === s.num)!;
  const set = (s: SiteState, v: number) => adjustRelation(0, s.id, v - relationOf(0, s.id));
  const rel = (s: SiteState) => relationOf(0, s.id);
  const dawn = (n = 1) => { for (let i = 0; i < n; i++) { state.cycleTick += GAME_DAY_TICKS; settlementsDawn(); T.treatiesDawn(); } };
  const raids = () => abstractRaids.size + raidGroups.size;

  // Gifts.
  goTo(fierce);
  assert(!view(fierce).reason, view(fierce).reason);
  for (const s of [fierce, mild]) {
    const t = s.personality!, r = rel(s), g = state.stock.gold, held = s.stock.gold!;
    talk(s, "gift");
    ok(rel(s) - r === T.GIFT_RELATION[t] && g - state.stock.gold === T.GIFT_GOLD && s.stock.gold === held + T.GIFT_GOLD, `gift to the ${t} town: standing +${rel(s) - r}, ${T.GIFT_GOLD} gold changes hands`);
    ok(/One gift a day/.test(talk(s, "gift")) && rel(s) - r === T.GIFT_RELATION[t], "a second the same day is refused");
  }
  Object.assign(player, { x: tc.x * TILE_SIZE, y: tc.y * TILE_SIZE });
  ok(/walls/.test(view(mild).talks.options.find((o) => o.act === "gift")!.blocked ?? ""), "from home: send someone to its walls first");

  // Work.
  const had = quests.length;
  ok(/has work for you/.test(talk(mild, "work")) && quests.length === had + 1 && quests.at(-1)!.kind === "deliver", "asked for work, the passive town wants goods: a quest");
  ok(/asked today/.test(talk(mild, "work")), "once a day");
  const q2 = talk(fierce, "work");
  ok(/work for you/.test(q2) && (quests.length === had + 1 || quests.at(-1)!.siteId === fierce.id), `the aggressive one: ${quests.length > had + 1 ? quests.at(-1)!.kind : "nothing today"}`);

  // Tribute to them.
  for (const s of [fierce, mild]) {
    set(s, 0);
    talk(s, "tribute");
    const g = state.stock.gold;
    dawn();
    ok(rel(s) === T.TRIBUTE_RELATION[s.personality!] && state.stock.gold === g - T.TRIBUTE_GOLD, `tribute to the ${s.personality} town: ${T.TRIBUTE_GOLD} gold at dawn, standing +${rel(s)}`);
    talk(s, "untribute");
    ok(rel(s) === T.TRIBUTE_RELATION[s.personality!] - 5 && !T.paysTribute(s, 0), "stopping offends them");
  }
  talk(mild, "tribute");
  state.stock.gold = 3;
  dawn();
  ok(!T.paysTribute(mild, 0) && state.stock.gold === 3, "no gold: the tribute ends");
  state.stock.gold = 1000;

  // Demands: weak, then strong.
  for (const c of [...colonists.values()]) if (c.kind !== "villager") colonists.delete(c.id);
  state.cycleTick += 200; // power is cached a while
  set(fierce, 20); set(mild, 20);
  assert(powerRatio(0, fierce) < 1 && powerRatio(0, mild) < T.DEMAND_POWER.passive, `weak at first (${powerRatio(0, fierce)}, ${powerRatio(0, mild)})`);
  talk(mild, "demand"); talk(fierce, "demand");
  ok(rel(mild) === 14 && rel(fierce) === -4, `weak demands: the passive town laughs (${rel(mild) - 20}), the aggressive one is insulted (${rel(fierce) - 20})`);
  set(fierce, -40);
  dawn(T.DEMAND_DAYS);
  set(fierce, -40);
  ok(/answers your demand with war/.test(talk(fierce, "demand")) && T.atWar(fierce, 0), "insulted once too often, it goes to war");
  T.handleTownTalk(player, fierce.num, "peace");
  assert(/not hear of peace/.test(events.join()), "too soon for peace while weak");
  for (let i = 0; i < 160 && powerRatio(0, mild) < 2; i++) spawnSoldierAt("knight", (tc.x + 2.5) * TILE_SIZE, (tc.y + 3.5) * TILE_SIZE, 0, { level: 3, gear: 5 });
  state.cycleTick += 200;
  assert(powerRatio(0, mild) >= T.DEMAND_POWER.passive, `strong now (${powerRatio(0, mild)})`);
  const grain = state.stock.grain ?? 0, gold = state.stock.gold, r0 = rel(mild);
  mild.stock.grain = 100; mild.stock.gold = 200;
  const got = talk(mild, "demand");
  ok(/gives in/.test(got) && state.stock.gold > gold && (state.stock.grain ?? 0) > grain && rel(mild) === r0 + T.DEMAND_RELATION, `a strong demand: ${got}`);
  ok(/wait/.test(talk(mild, "demand")), "not again for some days");

  // Peace with the aggressive town, bought.
  T.handleTownTalk(player, fierce.num, "peace");
  ok(!T.atWar(fierce, 0) && !fierce.provoked && rel(fierce) === T.PEACE_RELATION, `peace bought: standing ${rel(fierce)}`);
  ok(/swore peace/.test(talk(fierce, "war")) && !T.atWar(fierce, 0), "no new war while the peace is sworn");
  ok(/swore peace/.test(talk(fierce, "demand")) && rel(fierce) === T.PEACE_RELATION, "nor a demand that could start one");

  // War on both.
  dawn(T.TRUCE_DAYS);
  set(fierce, 30); set(mild, 30);
  fierce.stock.gold = 300;
  const before = raids();
  talk(fierce, "war"); talk(mild, "war");
  for (const s of [fierce, mild]) {
    const v = view(s);
    ok(rel(s) === T.WAR_RELATION && tierOf(0, s) === "hostile" && s.provoked && !siteIdNeutral(s.id) && v.talks.war && v.offers.length === 0 && /arms/.test(v.reason), `war with the ${s.personality} town: hostile, its guards are enemies, nobody to hire`);
  }
  const saved = JSON.parse(JSON.stringify(fierce.diplo));
  ok(saved[0].pact.war === fierce.diplo![0].pact!.war, "the war is part of what a save keeps of the town");
  dawn();
  ok(raids() === before + 1 && fierce.stock.gold! < 300 + 100 && events.some((e) => /hired blades against you/.test(e)), `at the next dawn ${events.find((e) => /hired blades against/.test(e))}`);
  dawn(T.PASSIVE_TIRES_DAYS - 1);
  ok(!T.atWar(mild, 0) && !mild.provoked && T.atWar(fierce, 0) && fierce.provoked, `after ${T.PASSIVE_TIRES_DAYS} days the passive town offers peace; the aggressive one fights on`);
});
console.log(`ALL PASS (${passed})`);
process.exit(0);
