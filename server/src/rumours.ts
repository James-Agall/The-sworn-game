// rumours.ts: tavern talk from the real world (CRIER-2026-11-29.md "Rumours"). A tavern patron's "Any trouble on the
// roads?" draws one topic from what is really out there near the hero:
//   camp      the nearest standing bandit / orc camp and how strong it really is (living garrison vs its full size)
//   camps     how many camps lie within a day's walk
//   town      the nearest other settlement
//   strife    a settlement under siege by a camp (strife.ts)
//   news      the latest from elsewhere: a town fallen, a war, a caravan lost (worldNews.ts)
//   ore       the nearest iron / gold ore in the rocks
//   cave      a cavern not yet cleared (ore and old loot), from the world's cave entrances and their mine records
//   wagon     a trade wagon on the road (wagons.ts) and where it is bound
//   prowlers  a prowling wolf pack / bandit band (prowlers.ts) and how many
//   gossip    the colony's romance and feuds (romance.ts sweethearts, village.ts rivals)
// About RUMOUR_WRONG_SHARE of the rumours are wrong: stale or exaggerated (a weakened camp told as strong, iron told
// as gold, a cleared cave told as full, a siege already lifted, a small pack told as a big one, a light wagon as
// laden, two friends as sweethearts). Wrong rumours only ever overstate danger or treasure, so going to look costs
// the hero a walk, never an ambush they were told was safe. A rumour that names a place reveals it on the minimap.
// The pick is seeded (teller, day, day / evening), so asking the same patron again tells the same thing until the
// evening, when the tavern has fresh talk.
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { RUMOUR_WRONG_SHARE } from "@colony/shared/crier";
import { nameHash } from "@colony/shared/namedRoles";
import { colonists, mobs, parkedMobs, sites, state } from "./state.js";
import { tileIndicesOf } from "./chunks.js";
import { circleOffsets, revealAround } from "./net.js";
import { standingTown } from "./diplomacy.js";
import { mineRecAt } from "./mines.js";
import { prowlPacks } from "./prowlers.js";
import { namedVillagers, rivalsOf, friendsOf } from "./village.js";
import { sweetheartOf } from "./romance.js";
import { newsHeard } from "./tidings.js";
import type { SiteState } from "./types.js";

export type RumourTopic = "news" | "ruin" | "camp" | "camps" | "town" | "strife" | "ore" | "cave" | "wagon" | "prowlers" | "gossip";
export interface Rumour { topic: RumourTopic; text: string; wrong: boolean; at?: { x: number; y: number; r: number } }
interface Topic { topic: RumourTopic; at?: { x: number; y: number; r: number }; truth: () => string; lie: () => { text: string; at?: { x: number; y: number; r: number } } }

// Direction words for a tile offset.
export function bearing(dx: number, dy: number): string {
  const a = (Math.atan2(dy, dx) * 180) / Math.PI;
  const dirs = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"];
  return dirs[(Math.round(a / 45) + 8) % 8];
}
// Day's walk: the radius the "camps near" count and the topics look in.
const NEAR_TILES = 40;
const FAR_TILES = 140;
const isCamp = (s: SiteState) => (s.faction === "bandit" || s.faction === "orc") && !s.cleared && !s.captured;
const livingOf = (s: SiteState) => s.garrison.filter((id) => (mobs.get(id)?.hp ?? parkedMobs.get(id)?.hp ?? 0) > 0).length;
// The camp's real strength word: weakened (half or fewer of its full garrison left), strong (near full and big or
// grown), else holding.
export function campStrength(s: SiteState): "weakened" | "holding" | "strong" {
  const max = Math.max(1, s.garrisonMax || s.garrison.length);
  const live = livingOf(s);
  if (live <= max * 0.5) return "weakened";
  if (live >= max * 0.9 && (max >= 6 || s.tier >= 3)) return "strong";
  return "holding";
}
const caveCleared = (x: number, y: number) => {
  const r = mineRecAt(x, y);
  return !!r && r.layers.length > 0 && r.layers.every((l) => l.status === "cleared");
};

// Every topic the world offers now, from the hero's tile.
export function rumourTopics(px: number, py: number, clan: number): Topic[] {
  const out: Topic[] = [];
  const dist = (x: number, y: number) => Math.hypot(x - px, y - py);
  const where = (x: number, y: number) => `${Math.round(dist(x, y))} tiles ${bearing(x - px, y - py)}`;
  const ruin = state.castleRuinCenter;
  if (ruin && !state.castleCleared) {
    const line = () => "The old castle still stands "+where(ruin.x,ruin.y)+". Its gates have yet to fall.";
    out.push({topic:"ruin",at:{...ruin,r:3},truth:line,lie:()=>({text:line()})});
  }
  // Camps.
  let camp: SiteState | null = null;
  let campsNear = 0;
  for (const s of sites.values()) {
    if (!isCamp(s)) continue;
    const d = dist(s.keepX, s.keepY);
    if (d <= NEAR_TILES) campsNear++;
    if (d <= FAR_TILES && (!camp || d < dist(camp.keepX, camp.keepY))) camp = s;
  }
  if (camp) {
    const c = camp;
    const word = c.faction === "orc" ? "orc" : "bandit";
    const strength = campStrength(c);
    const at = { x: c.keepX, y: c.keepY, r: 4 };
    const say = (s: "weakened" | "holding" | "strong") =>
      s === "weakened" ? `"That ${word} camp ${where(c.keepX, c.keepY)} of here took a beating. Half of them dead or fled; a bold sword could finish it."`
        : s === "strong" ? `"Stay clear of the ${word} camp ${where(c.keepX, c.keepY)} of here. Full of cutthroats, and more coming every week."`
          : `"A ${word} camp sits about ${where(c.keepX, c.keepY)} of here. Lost a cousin on that road."`;
    // Wrong: exaggerated, never the other way (a strong camp is never called weak).
    out.push({ topic: "camp", at, truth: () => say(strength), lie: () => ({ text: strength === "strong" ? `"The ${word}s ${where(c.keepX, c.keepY)} of here have raised a fortress. A hundred of them, I swear it."` : say("strong"), at }) });
  }
  if (campsNear > 0) {
    const n = campsNear;
    out.push({ topic: "camps", truth: () => `"I count ${n} camp${n === 1 ? "" : "s"} within a day's walk. Bar your doors at night."`, lie: () => ({ text: `"I count ${n + 2} camps within a day's walk. Bar your doors at night."` }) });
  }
  // Settlements and strife.
  let town: SiteState | null = null;
  let besieged: SiteState | null = null;
  for (const s of sites.values()) {
    if (!standingTown(s)) continue;
    const d = dist(s.keepX, s.keepY);
    if (d > 12 && d <= FAR_TILES * 1.5 && (!town || d < dist(town.keepX, town.keepY))) town = s;
    if (s.threat && (!besieged || d < dist(besieged.keepX, besieged.keepY))) besieged = s;
  }
  if (town) {
    const t = town;
    const at = { x: t.keepX, y: t.keepY, r: 4 };
    out.push({ topic: "town", at, truth: () => `"Came here by way of ${t.name}, ${where(t.keepX, t.keepY)}. Fair traders, if you can stand the smell."`,
      lie: () => ({ text: `"Raiders have been at ${t.name}, ${where(t.keepX, t.keepY)}. They'll pay any sword that comes."`, at }) });
  }
  if (besieged) {
    const t = besieged;
    const by = t.threat ? sites.get(t.threat.by) : undefined;
    const at = { x: t.keepX, y: t.keepY, r: 4 };
    out.push({ topic: "strife", at, truth: () => `"${t.name}, ${where(t.keepX, t.keepY)}, is under siege${by ? ` by the ${by.faction === "orc" ? "orcs" : "bandits"}` : ""}. They beg the clans for help."`,
      lie: () => ({ text: `"${t.name}, ${where(t.keepX, t.keepY)}, has fallen, they say. Burned to the ground."`, at }) });
  }
  // Q4.17 news from elsewhere. Wrong: the danger is said to be on its way here.
  const news = newsHeard(clan)[0];
  if (news) {
    const at = { x: news.x, y: news.y, r: 4 }, line = `"Have you heard? ${news.what} That was ${where(news.x, news.y)} of here.`;
    out.push({ topic: "news", at, truth: () => `${line}"`, lie: () => ({ text: `${line} And we are next, mark my words."`, at }) });
  }
  // Ore.
  let ore: { x: number; y: number; gold: boolean } | null = null;
  for (const [tile, gold] of [[TileType.IronOre, false], [TileType.GoldOre, true]] as const) {
    for (const i of tileIndicesOf(tile)) {
      const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
      if (!ore || dist(x, y) < dist(ore.x, ore.y)) ore = { x, y, gold };
    }
  }
  if (ore) {
    const o = ore;
    const at = { x: o.x, y: o.y, r: 3 };
    out.push({ topic: "ore", at, truth: () => `"Miners say there's ${o.gold ? "gold" : "iron"} in the rocks ${where(o.x, o.y)}. Rich seam, too."`,
      lie: () => ({ text: `"Miners say there's ${o.gold ? "gold enough for a king" : "gold"} in the rocks ${where(o.x, o.y)}. Rich seam, too."`, at }) });
  }
  // Caverns: the nearest not cleared is the truth; a cleared one (stale talk) is the lie when there is one.
  let cave: { x: number; y: number } | null = null;
  let picked: { x: number; y: number } | null = null;
  for (const i of tileIndicesOf(TileType.CaveEntrance)) {
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
    if (dist(x, y) > FAR_TILES) continue;
    const box = caveCleared(x, y) ? "picked" : "cave";
    if (box === "cave" && (!cave || dist(x, y) < dist(cave.x, cave.y))) cave = { x, y };
    if (box === "picked" && (!picked || dist(x, y) < dist(picked.x, picked.y))) picked = { x, y };
  }
  const caveLine = (c: { x: number; y: number }) => `"There's a cavern ${where(c.x, c.y)} with bright ore in the walls and old loot in the dark. Things live down there, mind."`;
  if (cave || picked) {
    const real = cave;
    const stale = picked;
    out.push({ topic: "cave", ...(real ? { at: { ...real, r: 3 } } : {}),
      truth: () => (real ? caveLine(real) : `"The cavern ${where(stale!.x, stale!.y)} has been picked clean. Nothing down there now but bats."`),
      lie: () => (stale ? { text: caveLine(stale), at: { ...stale, r: 3 } } : { text: `"There's a dragon's hoard in the cavern ${where(real!.x, real!.y)}. Gold to the ceiling."`, at: { ...real!, r: 3 } }) });
  }
  // Wagons on the road.
  let wagon: { x: number; y: number; dest: string; value: number } | null = null;
  for (const c of colonists.values()) {
    const w = c.wagon;
    if (!w || c.hp <= 0 || (w.leg !== "out" && w.leg !== "back")) continue;
    const x = Math.floor(c.x / TILE_SIZE), y = Math.floor(c.y / TILE_SIZE);
    if (dist(x, y) > FAR_TILES) continue;
    if (!wagon || dist(x, y) < dist(wagon.x, wagon.y)) wagon = { x, y, dest: w.leg === "out" ? w.destName : "home", value: w.leg === "out" ? w.value : Object.values(w.proceeds).reduce((a, b) => a + (b ?? 0), 0) };
  }
  if (wagon) {
    const w = wagon;
    const at = { x: w.x, y: w.y, r: 3 };
    out.push({ topic: "wagon", at, truth: () => `"A trade wagon is on the road ${where(w.x, w.y)}, bound for ${w.dest}${w.value > 0 ? `, carrying about ${Math.round(w.value)} gold of goods` : ", riding light"}."`,
      lie: () => ({ text: `"A wagon on the road ${where(w.x, w.y)} is laden with silver, bound for ${w.dest}. Bandits will be after it."`, at }) });
  }
  // Prowlers: the nearest pack of the hero's clan's ring.
  let pack: { x: number; y: number; n: number; wolves: boolean } | null = null;
  for (const pk of prowlPacks()) {
    if (pk.clan !== clan) continue;
    const members = [...mobs.values(), ...parkedMobs.values()].filter((m) => m.prowl && m.siteId === pk.id && m.hp > 0);
    if (!members.length) continue;
    const x = Math.floor(members[0].x / TILE_SIZE), y = Math.floor(members[0].y / TILE_SIZE);
    if (!pack || dist(x, y) < dist(pack.x, pack.y)) pack = { x, y, n: members.length, wolves: pk.kind === "wolves" };
  }
  if (pack) {
    const k = pack;
    const what = (n: number) => (k.wolves ? `a pack of ${n} wolves` : `${n} bandits lying in wait`);
    const at = { x: k.x, y: k.y, r: 3 };
    out.push({ topic: "prowlers", at, truth: () => `"Watch the road ${where(k.x, k.y)}: ${what(k.n)}. Go in company or not at all."`,
      lie: () => ({ text: `"Watch the road ${where(k.x, k.y)}: ${what(k.n * 3)}. Go in company or not at all."`, at }) });
  }
  // Gossip: sweethearts and feuds among the clan's named villagers.
  const named = namedVillagers(clan);
  let lovers: [string, string] | null = null;
  let feud: [string, string] | null = null;
  let friends: [string, string] | null = null;
  for (const c of named) {
    const sw = sweetheartOf(c);
    if (sw && !lovers) lovers = [c.person!.name, sw.person!.name];
    const r = rivalsOf(c)[0];
    if (r && !feud) feud = [c.person!.name, r.person!.name];
    const f = friendsOf(c).find((o) => o.id !== sw?.id);
    if (f && !friends) friends = [c.person!.name, f.person!.name];
  }
  if (lovers || feud) {
    const l = lovers, fe = feud, fr = friends;
    out.push({ topic: "gossip",
      truth: () => (l ? `"Have you seen ${l[0]} and ${l[1]} making eyes at each other? There'll be a wedding before long."` : `"${fe![0]} and ${fe![1]} can't stand each other. Nearly came to blows at the well."`),
      lie: () => ({ text: fr ? `"Have you seen ${fr[0]} and ${fr[1]} making eyes at each other? There'll be a wedding before long."` : l ? `"${l[0]} and ${l[1]} quarrelled something terrible. They can't look at each other now."` : `"${fe![0]} and ${fe![1]} came to blows with each other at the well. Blood everywhere."` }) });
  }
  return out;
}

// A rumour for this seed. `wrong` forces the lie (tests); otherwise RUMOUR_WRONG_SHARE of the seeds lie.
export function drawRumour(px: number, py: number, clan: number, seed: string, wrong?: boolean): Rumour | null {
  const topics = rumourTopics(px, py, clan);
  if (!topics.length) return null;
  const t = topics[nameHash(`${seed}:topic`) % topics.length];
  const lie = t.topic !== "ruin" && (wrong ?? rumourIsWrong(seed));
  if (!lie) return { topic: t.topic, text: t.truth(), wrong: false, ...(t.at ? { at: t.at } : {}) };
  const l = t.lie();
  return { topic: t.topic, text: l.text, wrong: true, ...(l.at ? { at: l.at } : {}) };
}
export const rumourIsWrong = (seed: string) => (nameHash(`${seed}:wrong`) % 1000) / 1000 < RUMOUR_WRONG_SHARE;

// The patron's rumour (herolife.ts): fresh talk each day and again in the evening; the place named is revealed.
export function tellRumour(px: number, py: number, clan: number, seed: string): Rumour | null {
  const r = drawRumour(px, py, clan, seed);
  if (r?.at) revealAround(Math.round(r.at.x), Math.round(r.at.y), circleOffsets(r.at.r));
  return r;
}
