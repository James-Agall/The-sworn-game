// Q3b.6 (QUEUE-2026-12-19.md): raid rewards, in-process and seeded (no server), on a hand-built map as in
// loot-screen-test.mts. (1) Over many seeded camps the leader's chest pays more gold, and more often holds a rare piece
// and a lead, the harder the camp (raidRewards.ts campDifficulty / rollLeaderChest), without Math.random. (2) A hero
// breaks two camps (hearths.ts destroyHearth): their captives wait on the loot screen; one group is recruited (militia
// following the hero), the other returned home, which raises the clan's renown and the home town's standing; the camp
// clears add renown too. (3) A lead in a chest reveals a new place on the map: a dungeon entrance on land that was not
// explored before. (4) Renown raises the standing towns drift to and the tavern's wanderers; it is saved.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TICK_RATE, TileType } from "@colony/shared/protocol";
import {
  CAMP_CHEST_LOOT, GAME_DAY_TICKS, HEARTH_LOOT_PER_GUARDIAN, RAID_RETURN_SECONDS, RELATION_PER_CAPTIVE, RENOWN_PER_CAMP_LEVEL, RENOWN_PER_CAPTIVE,
} from "./src/constants.js";
import { clans, colonists, gravestones, hearths, mobs, players, sites, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { destroyHearth } from "./src/hearths.js";
import { handleLootAct, lootView, resetSpoilsTimers, spoilsOf, updateSpoils } from "./src/spoils.js";
import { sanitizeSpoils } from "./src/spoilsData.js";
import { campDifficulty, pickLead, rollLeaderChest } from "./src/raidRewards.js";
import { renownOf, renownStanding, renownTavernSeats, sanitizeRenown } from "./src/renown.js";
import { progressForSave, restoreProgress } from "./src/progression.js";
import { settlementsDawn } from "./src/diplomacy.js";
import { relationOf } from "./src/sites.js";
import { tavernCandidates } from "./src/recruit/candidates.js";
import { resetEquipment } from "./src/heroes.js";
import { lifeOf } from "./src/herolife.js";
import * as F from "./src/followers.js";
import type { HearthState, Player, SiteState } from "./src/types.js";

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

// 1: the chest by difficulty, over many seeded camps.
{
  const real = Math.random;
  Math.random = () => { throw new Error("raid rewards drew on Math.random"); };
  const N = 3000;
  // [label, camp shape, fort tier]: an old-style camp, templated tiers 2 and 3, a tier-2 fort and a big tier-4 fort.
  sites.clear();
  const kinds: [string, Partial<HearthState>, number][] = [
    ["old camp", { siteKind: "encampment", garrison: 3 }, 0], ["tier 2 camp", { siteKind: "encampment", garrison: 5, campTier: 2 }, 0],
    ["tier 3 camp", { siteKind: "encampment", garrison: 6, campTier: 3 }, 0], ["fort tier 2", { siteKind: "fort", garrison: 7 }, 2],
    ["big fort tier 4", { siteKind: "fort", garrison: 12 }, 4],
  ];
  const rows = kinds.map(([label, o, fortTier]) => {
    const gold: number[] = [];
    let rares = 0, leads = 0, d = 0;
    for (let i = 0; i < N; i++) {
      const h = { siteId: `${label}-${i}`, garrison: 3, ...o } as HearthState;
      if (fortTier) sites.set(h.siteId, { id: h.siteId, tier: fortTier } as SiteState);
      const c = rollLeaderChest(h);
      d = c.difficulty;
      // The whole plunder in gold: the camp's stockpile (per guardian, per chest slot) plus the leader's chest.
      gold.push(HEARTH_LOOT_PER_GUARDIAN.gold * h.garrison + CAMP_CHEST_LOOT.gold * (h.campChests ?? 0) + c.gold);
      rares += c.rare ? 1 : 0;
      leads += c.lead ? 1 : 0;
    }
    console.log(`${label}: difficulty ${d}, average gold ${mean(gold).toFixed(1)}, rare ${((rares / N) * 100).toFixed(1)}%, lead ${((leads / N) * 100).toFixed(1)}%`);
    return { d, gold: mean(gold), rares, leads };
  });
  Math.random = real;
  ok(rows.every((r, i) => i === 0 || r.d > rows[i - 1].d), `difficulty rises old camp < tier 2 < tier 3 < fort < big fort (${rows.map((r) => r.d).join(" < ")})`);
  ok(rows.every((r, i) => i === 0 || r.gold > rows[i - 1].gold * 1.15), `a harder camp pays more gold on average (${rows.map((r) => r.gold.toFixed(0)).join(" < ")})`);
  ok(rows.every((r, i) => i === 0 || r.rares > rows[i - 1].rares), "and holds a rare piece more often");
  ok(rows.every((r, i) => i === 0 || r.leads > rows[i - 1].leads), "and a lead more often");
  const a = rollLeaderChest({ siteId: "same", siteKind: "encampment", garrison: 4, campTier: 2 } as HearthState);
  const b = rollLeaderChest({ siteId: "same", siteKind: "encampment", garrison: 4, campTier: 2 } as HearthState);
  ok(a.gold === b.gold && a.rare === b.rare && a.lead === b.lead, "the same camp in the same world holds the same chest, without Math.random");
}

// A small world: a hero, a village (Town Center) and a town to the east.
const W = 120, H = 60, px = (t: number) => (t + 0.5) * TS;
const sent: any[] = [];
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(256), siteGrounds: new Uint8Array(W * H), explored: new Uint8Array(W * H), hostileMover: false, seasonsOff: true, routeCost: new Float64Array(W * H), testPlayersIgnored: false });
for (const m of [colonists, mobs, players, hearths, sites] as Map<any, any>[]) m.clear();
gravestones.length = 0;
markTileRegistryStale();
state.cycleTick = 10 * GAME_DAY_TICKS + 100 * TICK_RATE;
state.townCenters = [{ id: "tc:0", x: 10, y: 30, level: 1, hp: 500, owner: { clan: 0 } } as any];
F.resetFollowers(); resetEquipment(); delete clans[0].progress.spoils; delete clans[0].progress.renown; resetSpoilsTimers();
clans[0].relations = {};
const hero = { id: "hero1", profileKey: "lab", clan: 0, dead: false, hp: 1000, x: px(40), y: px(30), input: { dx: 0, dy: 0 }, poisonTicksRemaining: 0, attackCooldownTicks: 0, socket: { readyState: 1, OPEN: 1, send(d: string) { sent.push(JSON.parse(d)); } } } as unknown as Player;
players.set(hero.id, hero); lifeOf(hero).pack = {};
const town = { id: "town1", num: 1, faction: "human", template: "village", name: "Ashford", x0: 95, y0: 25, x1: 105, y1: 35, keepX: 100, keepY: 30, homeX: 100, homeY: 30, tier: 1, cleared: false, captured: false, garrison: [], posts: [], stock: {}, sighted: true } as unknown as SiteState;
sites.set(town.id, town);
const camp = (id: string, x: number, y: number, tier: number, prisoners: number): HearthState => {
  const h: HearthState = { siteId: id, siteKind: "encampment", x, y, hp: 1, maxHp: 150, destroyed: false, faction: "bandit", garrison: 5, prisoners, campTier: tier, campChests: 0, campRadius: 0 };
  hearths.set(id, h);
  setTile(y * W + x, TileType.PropCampfire);
  return h;
};

// 2: two camps fall to the hero; their captives wait for a choice.
const gold0 = state.stock.gold;
const c1 = camp("campA", 50, 30, 1, 3), c2 = camp("campB", 60, 30, 2, 4);
const chest1 = rollLeaderChest(c1), chest2 = rollLeaderChest(c2);
destroyHearth(c1, "p:hero1");
destroyHearth(c2, "p:hero1");
const sp = spoilsOf(clans[0]);
ok(state.stock.gold - gold0 === HEARTH_LOOT_PER_GUARDIAN.gold * 10 + chest1.gold + chest2.gold, `the plunder includes both leader's chests (${chest1.gold} + ${chest2.gold} gold)`);
const renownCamps = RENOWN_PER_CAMP_LEVEL * (campDifficulty(c1) + campDifficulty(c2));
ok(renownOf(clans[0]) === renownCamps, `clearing the camps gives renown ${renownCamps} (difficulty ${campDifficulty(c1)} and ${campDifficulty(c2)})`);
ok(sp.captives?.length === 2 && sp.captives.every((g) => g.home === "town1" && g.homeName === "Ashford"), "both groups of captives wait on the loot screen, folk of Ashford");
ok(c1.prisoners === 0 && c2.prisoners === 0 && ![...colonists.values()].length, "nobody was settled or recruited before the choice");
for (let i = 0; i < TICK_RATE; i++) { state.cycleTick++; updateSpoils(); }
const opened = sent.filter((m) => m.type === "loot" && m.view?.captives?.length);
ok(opened.length >= 1 && opened.at(-1).view.captives.length === 2, "the loot screen opens on the freed captives for the hero who freed them");
const view = lootView(hero);
ok(view.captives?.length === 2 && view.partyRoom === F.FOLLOW_MAX && view.renown === renownCamps, "the view lists them with the party's room and the clan's renown");

// Recruit the first group: they follow the hero as level-1 militia.
const [gA, gB] = sp.captives!;
handleLootAct(hero, { act: "captive", id: gA.id, to: "recruit" });
const followers = F.followersOf(hero);
ok(followers.length === gA.n && followers.every((c) => c.kind === "militia" && (c.clan ?? 0) === 0), `the ${gA.n} recruited captives follow the hero as militia (${followers.map((c) => c.kind).join(", ")})`);
ok(sp.captives!.length === 1 && sp.captives![0].id === gB.id, "the recruited group leaves the screen");

// Return the second: after the walk home, renown and Ashford's standing rise.
const rel0 = relationOf(0, "town1");
handleLootAct(hero, { act: "captive", id: gB.id, to: "return" });
ok(sp.captives![0].returnIn === RAID_RETURN_SECONDS, "the returned group sets off home");
handleLootAct(hero, { act: "captive", id: gB.id, to: "recruit" });
ok(F.followersOf(hero).length === gA.n, "a group on its way home can't be recruited as well");
for (let i = 0; i < (RAID_RETURN_SECONDS - 1) * TICK_RATE; i++) { state.cycleTick++; updateSpoils(); }
ok(renownOf(clans[0]) === renownCamps, "nothing is given before they arrive");
for (let i = 0; i < TICK_RATE; i++) { state.cycleTick++; updateSpoils(); }
ok(renownOf(clans[0]) === renownCamps + RENOWN_PER_CAPTIVE * gB.n, `returning ${gB.n} captives raises the clan's renown by ${RENOWN_PER_CAPTIVE * gB.n} (now ${renownOf(clans[0])})`);
ok(relationOf(0, "town1") - rel0 === RELATION_PER_CAPTIVE * gB.n, `and Ashford's standing toward the clan by ${relationOf(0, "town1") - rel0}`);
ok(!sp.captives!.length, "every group is settled one way or the other");

// 3: a lead reveals a new place: a cave entrance and a stronger camp on unexplored land.
setTile(30 * W + 85, TileType.CaveEntrance);
markTileRegistryStale();
const strong = camp("campStrong", 20, 50, 3, 0);
state.explored.fill(0);
let leadCamp: HearthState | null = null;
for (let i = 0; i < 200 && !leadCamp; i++) {
  const h = { siteId: `lead${i}`, siteKind: "encampment", x: 70, y: 20, garrison: 5, campTier: 1 } as HearthState;
  if (rollLeaderChest(h).lead) leadCamp = camp(h.siteId, h.x, h.y, 1, 0);
}
ok(!!leadCamp, "some camp's chest holds a lead");
const c = rollLeaderChest(leadCamp!), expect = pickLead(leadCamp!, c.difficulty, c.rand)!;
ok(!!expect && ((expect.kind === "dungeon" && expect.x === 85 && expect.y === 30) || (expect.kind === "camp" && expect.x === strong.x && expect.y === strong.y)), `the lead points to ${expect?.label} at ${expect?.x},${expect?.y}`);
ok(!state.explored[expect.y * W + expect.x], "a place the clan had not explored");
const events0 = sent.length;
destroyHearth(leadCamp!, "p:hero1");
ok(!!state.explored[expect.y * W + expect.x], "breaking the camp reveals it on the map");
const tile = state.tiles[expect.y * W + expect.x];
ok(expect.x >= 0 && expect.y >= 0 && expect.x < W && expect.y < H && (tile === TileType.CaveEntrance || tile === TileType.PropCampfire), `at a valid place on land (tile ${tile})`);
const told = sent.slice(events0).find((m) => m.type === "event" && /leader's papers/.test(m.text));
ok(!!told && /tiles (north|south|east|west)/.test(told.text), `the clan is told where: "${told?.text}"`);
// Both kinds come up across seeded camps.
const kindsSeen = new Set<string>();
for (let i = 0; i < 60; i++) { const h = { siteId: `k${i}`, siteKind: "encampment", x: 70, y: 20, garrison: 5, campTier: 1 } as HearthState; const l = pickLead(h, 1, rollLeaderChest(h).rand); if (l) kindsSeen.add(l.kind); }
ok(kindsSeen.has("camp") && kindsSeen.has("dungeon"), "leads point to stronger camps and to hidden dungeons");

// 4: renown's effects, and the save.
ok(renownStanding(0) === 0 && renownStanding(55) === 5 && renownStanding(9999) === 30, "standing rises with renown, capped");
ok(renownTavernSeats(0) === 0 && renownTavernSeats(65) === 2 && renownTavernSeats(9999) === 3, "and the tavern's extra seats");
const base = tavernCandidates(7, "tav", 3), more = tavernCandidates(7, "tav", 3, new Set(), 2);
ok(more.length === base.length + 2 && base.every((x, i) => more[i].id === x.id && more[i].name === x.name), "a renowned clan finds more wanderers in a tavern, the first ones unchanged");
clans[0].progress.renown = 100;
const relBefore = relationOf(0, "town1");
const sim = (days: number) => { for (let d = 0; d < days; d++) { state.cycleTick += GAME_DAY_TICKS; settlementsDawn(); } };
sim(90);
ok(relationOf(0, "town1") === 10 && relBefore > 10, `with renown 100 Ashford's standing drifts to 10, not to neutral (${relBefore} -> ${relationOf(0, "town1")})`);
const saved = JSON.parse(JSON.stringify(progressForSave(clans[0])));
ok(saved.renown === 100, "renown is saved");
restoreProgress(clans[0], saved);
ok(renownOf(clans[0]) === 100 && sanitizeRenown("x") === 0 && sanitizeRenown(-4) === 0, "and loaded; junk loads as 0");
const spSave = sanitizeSpoils({ pile: [], carry: [], next: 3, captives: [{ id: "c1", n: 2, hearth: "h", x: 1, y: 2, from: "camp", home: "town1", homeName: "Ashford", returnIn: 5 }, { id: "bad" }] });
ok(spSave?.captives?.length === 1 && spSave.captives[0].returnIn === 5, "captives on the road are saved; malformed ones dropped");

console.log(`\nraid-rewards-test: ${passed} checks passed`);
process.exit(0);
