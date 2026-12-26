// romance.ts: romance and marriage among your people, and the hero's courtship tied to opinions
// (VILLAGE-PEOPLE-2026-11-29.md "Romance and weddings"; tuning in shared/src/village.ts VILLAGE). Built on village.ts
// (traits, opinions, bonds) and the existing family links (Person.spouse / partner / parents, family.ts):
//   - Best friends may become sweethearts at dawn (traits, bond, colony mood); a second suitor makes a rival in love;
//     sweethearts whose bond fades part; spouses who turn into rivals separate.
//   - Sweethearts long and close enough wed: the couple, their family and friends walk to the colony's Church and
//     gather inside its interior (no Church: the Town Center hall), the ceremony binds them (Person.spouse both ways,
//     and partner: the existing birth path), they share a home where a house has room, then everyone goes back.
//   - The hero's courtship (family.ts / herolife.ts) needs the person to be fond of the hero; gifts count by trait; a
//     married hero's spouse keeps an opinion (neglect lowers it) and their family reacts to the marriage.
// State: Person.village (sweetheart, dates; saved with the colonist) and the weddings under way (saved in `village`).
import { noteLife } from "./lifeEvents.js";
import { MOOD } from "@colony/shared/village";
import { noteMood } from "./moodMult.js";
import { TICK_RATE, TILE_SIZE, TileType } from "@colony/shared/protocol";
import { VILLAGE, opinionWord, romanceCompat } from "@colony/shared/village";
import { INTERIOR_TEMPLATE_BY_TILE } from "@colony/shared/interiors";
import { gameDay } from "./today.js";
import type { Colonist, Player } from "./types.js";
import { colonists, players, state } from "./state.js";

import { chronicle } from "./chronicle.js";
import { crierAnnounce } from "./crier.js";
import { addTiding } from "./tidings.js";
import { clanById, clanIdAt, townCentersOfClan, withClan } from "./clans.js";
import { anchorOfTile, ownerAt, placedFootprint, tileIndex } from "./tiles.js";
import { tileIndicesOf } from "./chunks.js";
import { advanceAlongPath, findPath, isWalkableTile } from "./pathfinding.js";
import { COLONIST_SPEED } from "./constants.js";
import { houseCapacity, isHouseTile, nearestTownCenter } from "./colonists.js";
import { sendEvent } from "./construction.js";
import { isDuskNow } from "./structures.js";
import { refreshInteriorView } from "./interiors.js";
import { heroWithSelf, kinRelation } from "./family.js";
import { addBond, addOpinion, bondOf, distTiles, familyLinks, friendsOf, heroesOf, kinWord, say, tileOf } from "./village.js";

// ---- helpers ----
const adult = (c: Colonist | undefined) => !!c?.person?.village && !c.person.child && c.kind !== "hero" && c.hp > 0;
const alive = (id: string | undefined, clan: number) => {
  const c = id ? colonists.get(id) : undefined;
  return c && c.person && c.hp > 0 && (c.clan ?? 0) === clan ? c : undefined;
};
// A spouse that is one of your people (not the hero).
export const villagerSpouse = (c: Colonist) => alive(c.person?.spouse, c.clan ?? 0);
export const sweetheartOf = (c: Colonist) => alive(c.person?.village?.sweetheart, c.clan ?? 0);
const spokenFor = (c: Colonist) => !!c.person?.spouse || !!sweetheartOf(c);
const label = (c: Colonist) => c.person!.name;
const moodOf = (clan: number) => withClan(clanById(clan), () => state.colonyHappiness ?? 100);
let romanceRoll: (() => number) | null = null;
export function setRomanceRoll(fn: (() => number) | null) {
  romanceRoll = fn;
}
function toClan(clan: number, text: string) {
  for (const p of players.values()) if ((p.clan ?? 0) === clan) sendEvent(p, "milestone", text);
}

// ---- villager romance (once a dawn, from village.ts villageDawn) ----
export function becomeSweethearts(a: Colonist, b: Colonist) {
  const day = gameDay();
  a.person!.village!.sweetheart = b.id;
  b.person!.village!.sweetheart = a.id;
  a.person!.village!.sweetSince = day;
  b.person!.village!.sweetSince = day;
  say(a, "♥");
  say(b, "♥");
  chronicle("village", `${label(a)} and ${label(b)} are sweethearts.`, tileOf(a));
}
export function partSweethearts(a: Colonist, b: Colonist | undefined, why: string) {
  delete a.person!.village!.sweetheart;
  delete a.person!.village!.sweetSince;
  if (b?.person?.village?.sweetheart === a.id) {
    delete b.person.village.sweetheart;
    delete b.person.village.sweetSince;
  }
  if (b) chronicle("village", `${label(a)} and ${label(b)} have parted${why}.`, tileOf(a));
}
// Married to each other (both ways); their old birth partners (people.ts couples) are let go and they become each
// other's partner, so the existing birth rules apply to them.
export function marryVillagers(a: Colonist, b: Colonist) {
  const day = gameDay();
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const old = x.person!.partner ? colonists.get(x.person!.partner) : undefined;
    if (old && old !== y && old.person?.partner === x.id) delete old.person.partner;
    noteMood(x, MOOD.wedding, `married ${y.person!.name}`, MOOD.weddingDays);
    x.person!.spouse = y.id;
    x.person!.partner = y.id;
    delete x.person!.village!.sweetheart;
    delete x.person!.village!.sweetSince;
    x.person!.village!.marriedDay = day;
    noteLife(x, "married", y.person!.name);
  }
  addBond(a, b, 10);
  shareHome(a, b);
}
// The second moves into the first's house if it has room (and the other way round); else they keep their homes.
const residents = (x: number, y: number) => {
  let n = 0;
  for (const c of colonists.values()) if (c.person && c.hp > 0 && c.person.homeX === x && c.person.homeY === y) n++;
  return n;
};
function houseRoom(c: Colonist): boolean {
  const { homeX: x, homeY: y } = c.person!;
  if (x < 0) return false;
  const t = state.tiles[tileIndex(x, y)] as TileType;
  return isHouseTile(t) && residents(x, y) < houseCapacity(t);
}
export function shareHome(a: Colonist, b: Colonist): boolean {
  const pa = a.person!, pb = b.person!;
  if (pa.homeX >= 0 && pa.homeX === pb.homeX && pa.homeY === pb.homeY) return true;
  if (houseRoom(a)) return ((pb.homeX = pa.homeX), (pb.homeY = pa.homeY), true);
  if (houseRoom(b)) return ((pa.homeX = pb.homeX), (pa.homeY = pb.homeY), true);
  return false;
}
function separate(a: Colonist, b: Colonist) {
  for (const [x, y] of [[a, b], [b, a]] as const) {
    if (x.person!.spouse === y.id) delete x.person!.spouse;
    if (x.person!.partner === y.id) delete x.person!.partner;
    delete x.person!.village!.badDays;
  }
  chronicle("village", `${label(a)} and ${label(b)} have separated: the marriage could not be mended.`, tileOf(a));
  toClan(a.clan ?? 0, `${label(a)} and ${label(b)} have separated`);
}

export function romanceDawn() {
  const day = gameDay();
  const people = Array.from(colonists.values()).filter(adult);
  // Breakups and separations first, then weddings, then new sweethearts.
  for (const a of people) {
    const m = a.person!.village!;
    const sw = sweetheartOf(a);
    if (m.sweetheart && !sw) partSweethearts(a, undefined, "");
    else if (sw && a.id < sw.id && bondOf(a, sw.id) < VILLAGE.BREAKUP_BOND) partSweethearts(a, sw, ": they grew apart");
    const sp = villagerSpouse(a);
    if (sp && a.id < sp.id) {
      m.badDays = bondOf(a, sp.id) <= VILLAGE.DIVORCE_BOND ? (m.badDays ?? 0) + 1 : 0;
      if (m.badDays >= VILLAGE.DIVORCE_DAYS) separate(a, sp);
    }
  }
  for (const a of people) {
    const sw = sweetheartOf(a);
    if (!sw || a.id > sw.id) continue;
    const since = a.person!.village!.sweetSince ?? day;
    const clan = a.clan ?? 0;
    if (day - since >= VILLAGE.SWEETHEART_DAYS && bondOf(a, sw.id) >= VILLAGE.MARRY_BOND && moodOf(clan) >= VILLAGE.MARRY_MIN_HAPPINESS && !weddings.some((w) => w.clan === clan)) {
      startWedding(clan, [a.id, sw.id], false);
    }
  }
  for (const a of people) {
    if (spokenFor(a)) continue;
    const b = friendsOf(a).find((f) => adult(f) && !kinWord(a, f));
    if (!b || bondOf(a, b.id) < VILLAGE.ROMANCE_MIN_BOND) continue;
    if (spokenFor(b)) {
      // Rivals in love: b's sweetheart / spouse and a.
      const other = sweetheartOf(b) ?? villagerSpouse(b);
      if (other && other !== a && bondOf(a, other.id) > VILLAGE.RIVAL_AT) {
        addBond(a, other, VILLAGE.LOVE_RIVAL_BOND);
        chronicle("village", `${label(a)} and ${label(other)} are rivals for ${label(b)}'s heart.`, tileOf(a));
      }
      continue;
    }
    const chance = VILLAGE.ROMANCE_CHANCE * romanceCompat(a.person!.village!.trait, b.person!.village!.trait) * Math.max(0.3, moodOf(a.clan ?? 0) / 100);
    if ((romanceRoll ?? Math.random)() < chance) becomeSweethearts(a, b);
  }
}

// relationPass (village.ts): sweethearts and spouses grow closer with time together.
export function coupleBonus(c: Colonist, o: Colonist): number {
  return c.person?.village?.sweetheart === o.id || c.person?.spouse === o.id ? VILLAGE.COUPLE_BOND_PER_PASS : 0;
}

// colonists.ts updateVillager at dusk: a free villager walks over to its sweetheart / spouse (a tile beside them).
export function coupleEveningTarget(c: Colonist): { x: number; y: number } | null {
  if (!isDuskNow() || c.kind !== "villager" || c.person?.child) return null;
  const mate = sweetheartOf(c) ?? villagerSpouse(c);
  if (!mate || distTiles(c, mate) > VILLAGE.COUPLE_EVENING_TILES || distTiles(c, mate) < 1.5) return null;
  const t = tileOf(mate);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (isWalkableTile(t.x + dx, t.y + dy)) return { x: t.x + dx, y: t.y + dy };
  return null;
}
// Once a second at dusk: a couple standing together shows a heart now and then.
const heartAt = new Map<string, number>();
function coupleHearts() {
  if (!isDuskNow()) return;
  for (const c of colonists.values()) {
    const mate = c.person?.village?.sweetheart ? sweetheartOf(c) : c.person?.spouse ? villagerSpouse(c) : undefined;
    if (!mate || c.id > mate.id || distTiles(c, mate) > 1.6) continue;
    if ((heartAt.get(c.id) ?? -1e9) + 90 * TICK_RATE > state.cycleTick) continue;
    heartAt.set(c.id, state.cycleTick);
    say(c, "♥");
  }
}

// combat.ts / village.ts noteVillagerDeath: a sweetheart or spouse is widowed (mourning comes from village.ts).
export function noteRomanceDeath(dead: Colonist) {
  for (const c of colonists.values()) {
    if (c === dead || !c.person) continue;
    if (c.person.village?.sweetheart === dead.id) {
      delete c.person.village.sweetheart;
      delete c.person.village.sweetSince;
    }
    if (c.person.spouse === dead.id) {
      delete c.person.spouse;
      if (c.person.partner === dead.id) delete c.person.partner;
      if (c.person.village) c.person.village.widowedDay = gameDay();
      chronicle("village", `${label(c)} is widowed: ${label(dead)} is gone.`, tileOf(c));
    }
  }
  for (const w of [...weddings]) if (w.couple.includes(dead.id)) endWedding(w);
}

// ---- weddings ----
export interface Wedding {
  clan: number;
  couple: string[];
  names: string[];
  guests: string[];
  arrived: string[];
  // The building (anchor), its kind and where the guests stand (the door tile below it).
  tx: number;
  ty: number;
  place: "church" | "townCenter";
  inside: boolean;
  doorX: number;
  doorY: number;
  phase: "gathering" | "ceremony";
  until: number;
  // The hero's own wedding (already married by family.ts): the ceremony only gathers their spouse's people.
  hero?: boolean;
  heroCame?: boolean;
}
export const weddings: Wedding[] = [];

function placeFor(clan: number, near: Colonist): { tx: number; ty: number; place: Wedding["place"] } | null {
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const i of tileIndicesOf(TileType.ChurchPost)) {
    const x = i % state.WORLD_TILES_X, y = Math.floor(i / state.WORLD_TILES_X);
    if (ownerAt(i) !== 0 || clanIdAt(x, y) !== clan) continue;
    const a = anchorOfTile(x, y);
    const d = Math.hypot(a.x - near.x / TILE_SIZE, a.y - near.y / TILE_SIZE);
    if (d < bestD) (best = a), (bestD = d);
  }
  if (best) return { tx: best.x, ty: best.y, place: "church" };
  const tc = nearestTownCenter(near.x, near.y, townCentersOfClan(clan));
  return tc ? { tx: tc.x, ty: tc.y, place: "townCenter" } : null;
}
const placeName = (w: Wedding) => {
  const tc = nearestTownCenter((w.tx + 0.5) * TILE_SIZE, (w.ty + 0.5) * TILE_SIZE, townCentersOfClan(w.clan));
  const town = tc?.name ?? "the village";
  return w.place === "church" ? `the Church of ${town}` : `the Town Center hall of ${town}`;
};
// The guests: the couple, their family and friends (living, of the clan, not training or levied), at most
// WEDDING_GUESTS.
function guestsFor(couple: Colonist[]): string[] {
  const out = couple.map((c) => c.id);
  const add = (id: string) => {
    const c = colonists.get(id);
    if (!c?.person || c.hp <= 0 || c.training || c.callUp || c.kind === "hero" || c.kind === "wagon" || out.includes(id)) return;
    if (out.length < VILLAGE.WEDDING_GUESTS) out.push(id);
  };
  for (const c of couple) for (const f of familyLinks(c)) add(f.id);
  for (const c of couple) for (const f of friendsOf(c)) add(f.id);
  return out;
}
export function startWedding(clan: number, coupleIds: string[], hero: boolean): Wedding | null {
  const couple = coupleIds.map((id) => colonists.get(id)).filter((c): c is Colonist => !!c?.person);
  if (couple.length !== coupleIds.length || weddings.some((w) => w.clan === clan)) return null;
  const at = placeFor(clan, couple[0]);
  if (!at) return null;
  const fp = placedFootprint(at.tx, at.ty);
  const tile = state.tiles[tileIndex(at.tx, at.ty)] as TileType;
  const w: Wedding = {
    clan, couple: coupleIds, names: couple.map(label), guests: guestsFor(couple), arrived: [],
    tx: at.tx, ty: at.ty, place: at.place, inside: !!INTERIOR_TEMPLATE_BY_TILE[tile],
    doorX: at.tx + Math.floor(fp.w / 2), doorY: at.ty + fp.h,
    phase: "gathering", until: state.cycleTick + VILLAGE.WEDDING_GATHER_SECONDS * TICK_RATE,
    ...(hero ? { hero: true } : {}),
  };
  for (const id of w.guests) {
    const g = colonists.get(id);
    if (g) g.path = [];
  }
  weddings.push(w);
  const who = hero ? `the hero and ${w.names[0]}` : `${w.names[0]} and ${w.names[1]}`;
  for (const p of players.values()) {
    if ((p.clan ?? 0) !== clan) continue;
    const invited = !hero && couple.some((c) => kinRelation(p, c) || (c.person!.village?.opinion ?? 0) >= VILLAGE.FRIENDLY_AT);
    sendEvent(p, "milestone", hero ? `Your wedding guests gather at ${placeName(w)}` : `${who} are to be married at ${placeName(w)}${invited ? ": you are invited (walk in to watch)" : ""}`);
  }
  return w;
}
const weddingOf = (id: string) => weddings.find((w) => w.guests.includes(id));
// colonists.ts updateColonist: a wedding guest walks to the door and waits inside; false: not a guest now.
export function weddingStep(c: Colonist, dt: number): boolean {
  const w = weddings.length ? weddingOf(c.id) : undefined;
  if (!w) return false;
  if (w.arrived.includes(c.id)) {
    c.path = [];
    c.state = "idle";
    return true;
  }
  const door = { x: (w.doorX + 0.5) * TILE_SIZE, y: (w.doorY + 0.5) * TILE_SIZE };
  if (Math.hypot(c.x - door.x, c.y - door.y) <= VILLAGE.WEDDING_ARRIVE_TILES * TILE_SIZE) {
    w.arrived.push(c.id);
    c.path = [];
    c.state = "idle";
    if (w.inside) refreshInteriorView();
    return true;
  }
  if (c.path.length === 0) {
    if (c.repathCooldown > 0) {
      c.repathCooldown--;
      return true;
    }
    const path = findPath(tileOf(c), { x: w.doorX, y: w.doorY });
    if (!path) {
      // Cannot get there: not a guest after all.
      w.guests.splice(w.guests.indexOf(c.id), 1);
      return false;
    }
    c.path = path;
    c.repathCooldown = TICK_RATE;
  }
  advanceAlongPath(c, dt, COLONIST_SPEED * 0.8);
  c.state = "returning";
  return true;
}
// index.ts snapshot: a guest who has gone in is drawn inside (hidden), like a sheltered worker.
export function weddingInside(c: Colonist): boolean {
  const w = weddings.length ? weddingOf(c.id) : undefined;
  return !!w && w.inside && w.arrived.includes(c.id);
}
// interiors.ts bindNpcs: the guests inside this building now (couple first).
export function weddingGuestsAt(tx: number, ty: number): { couple: Colonist[]; guests: Colonist[] } | null {
  const w = weddings.find((x) => x.inside && x.tx === tx && x.ty === ty);
  if (!w) return null;
  const inside = w.arrived.map((id) => colonists.get(id)).filter((c): c is Colonist => !!c);
  return { couple: inside.filter((c) => w.couple.includes(c.id)), guests: inside.filter((c) => !w.couple.includes(c.id)) };
}
function heroAt(w: Wedding, p: Player): boolean {
  if (p.interior) return p.interior.tx === w.tx && p.interior.ty === w.ty;
  return Math.hypot(p.x / TILE_SIZE - (w.doorX + 0.5), p.y / TILE_SIZE - (w.doorY + 0.5)) <= 4;
}
// The wedding is over (or called off): the guests are released to their work.
function endWedding(w: Wedding) {
  const i = weddings.indexOf(w);
  if (i >= 0) weddings.splice(i, 1);
  if (w.inside) refreshInteriorView();
}
// Once a second (village.ts updateVillage): gathering -> ceremony -> everyone back to work.
export function updateRomance() {
  coupleHearts();
  for (const w of [...weddings]) {
    const couple = w.couple.map((id) => alive(id, w.clan));
    if (couple.some((c) => !c)) {
      endWedding(w);
      continue;
    }
    for (const p of heroesOf(w.clan)) if (heroAt(w, p)) w.heroCame = true;
    if (w.phase === "gathering") {
      const allIn = w.guests.every((id) => w.arrived.includes(id) || !colonists.has(id));
      if (!allIn && state.cycleTick < w.until) continue;
      w.phase = "ceremony";
      w.until = state.cycleTick + VILLAGE.WEDDING_CEREMONY_SECONDS * TICK_RATE;
      if (!w.hero) marryVillagers(couple[0]!, couple[1]!);
      const guests = w.arrived.length - w.couple.filter((id) => w.arrived.includes(id)).length;
      const text = w.hero ? `The hero and ${w.names[0]} celebrate their wedding at ${placeName(w)} with ${guests} guests.`
        : `${w.names[0]} and ${w.names[1]} are wed at ${placeName(w)}, with ${guests} family and friends.`;
      chronicle("village", text, { x: w.tx, y: w.ty });
      addTiding(w.clan, "wedding", `wedding:${w.couple.join("+")}`, w.hero ? `You and ${w.names[0]} were wed.` : `${w.names[0]} and ${w.names[1]} were wed.`, { x: w.tx, y: w.ty }, { about: w.couple });
      toClan(w.clan, text.replace(/\.$/, ""));
      if (!w.hero) crierAnnounce(w.clan, "wedding", `${w.names[0]} and ${w.names[1]} are wed at ${placeName(w)}`, { subject: `${w.names[0]} and ${w.names[1]}`, key: `wed:${w.couple.join("+")}`, at: { x: w.tx, y: w.ty } });
      for (const c of couple) say(c!, "♥");
      if (w.inside) refreshInteriorView();
      continue;
    }
    if (state.cycleTick < w.until) continue;
    if (w.heroCame && !w.hero) for (const c of couple) addOpinion(c!, VILLAGE.WEDDING_HERO_OPINION, "you came to their wedding");
    endWedding(w);
  }
}

// ---- hero romance (herolife.ts courtship of one of your own people; family.ts marry / partWays) ----
// Why the hero cannot court / propose to c now ("" = may).
export function heroCourtBlock(c: Colonist, propose: boolean): string {
  const m = c.person?.village;
  if (!m) return "";
  if (m.sweetheart && sweetheartOf(c)) return `${label(c)} is already spoken for`;
  const need = propose ? VILLAGE.PROPOSE_MIN_OPINION : VILLAGE.COURT_MIN_OPINION;
  return m.opinion < need ? `${label(c)} is not fond enough of you (${opinionWord(m.opinion)}; needs ${need}+)` : "";
}
// Courtship points for spending time (Devoted: +1) / a gift (by trait), and the opinion it moves.
export function heroCourtPoints(c: Colonist, gift: boolean): number {
  const m = c.person?.village;
  if (!m) return gift ? 2 : 1;
  if (gift) {
    addOpinion(c, VILLAGE.COURT_GIFT_OPINION[m.trait], "you courted them with a gift");
    return VILLAGE.COURT_GIFT_POINTS[m.trait];
  }
  addOpinion(c, VILLAGE.COURT_TIME_OPINION, "spent time with you");
  return m.opinion >= VILLAGE.DEVOTED_AT ? 2 : 1;
}
// herolife.ts startTalk: the hero spoke to this person today (a spouse's neglect clock).
export function noteHeroTalk(c: Colonist) {
  if (c.person?.village) c.person.village.heroTalkDay = gameDay();
}
// family.ts marry (one of your own people): the spouse and their family are glad; the guests gather.
export function onHeroMarried(p: Player, c: Colonist) {
  const m = c.person?.village;
  if (!m) return;
  m.marriedDay = gameDay();
  m.heroTalkDay = gameDay();
  delete m.sweetheart;
  noteLife(c, "married", "the hero", p.profileKey);
  addOpinion(c, VILLAGE.MARRIED_HERO_OPINION, "married you");
  for (const f of familyLinks(c)) {
    const k = colonists.get(f.id);
    if (k) addOpinion(k, VILLAGE.MARRIED_HERO_KIN_OPINION, `their ${relWord(f.rel)} ${label(c)} married you`, true);
  }
  startWedding(p.clan ?? 0, [c.id], true);
}
// family.ts partWays: the spouse and their family take it badly.
export function onHeroParted(c: Colonist) {
  if (!c.person?.village) return;
  addOpinion(c, VILLAGE.PARTED_HERO_OPINION, "you left them");
  for (const f of familyLinks(c)) {
    const k = colonists.get(f.id);
    if (k) addOpinion(k, VILLAGE.PARTED_HERO_KIN_OPINION, `you left their ${relWord(f.rel)} ${label(c)}`, true);
  }
}
const relWord = (rel?: string) => (rel === "parent" ? "child" : rel === "child" ? "parent" : rel ?? "kin");
// Dawn: a hero's spouse not spoken to for SPOUSE_NEGLECT_DAYS feels neglected.
export function heroSpouseDawn() {
  const day = gameDay();
  for (const c of colonists.values()) {
    const m = c.person?.village;
    if (!m || !c.person!.spouse || colonists.has(c.person!.spouse) || !heroWithSelf(c.person!.spouse)) continue;
    const last = m.heroTalkDay ?? m.marriedDay ?? day;
    if (day - last >= VILLAGE.SPOUSE_NEGLECT_DAYS) addOpinion(c, VILLAGE.SPOUSE_NEGLECT_OPINION, "you have neglected them");
  }
}
// The person card: "married to you".
export function isHeroSpouse(c: Colonist): boolean {
  return !!c.person?.spouse && !colonists.has(c.person.spouse) && !!heroWithSelf(c.person.spouse);
}

// ---- save / load ----
export function romanceForSave() {
  return weddings.map((w) => ({ ...w, guests: [...w.guests], arrived: [...w.arrived] }));
}
export function restoreRomance(saved: Wedding[] | undefined) {
  weddings.length = 0;
  heartAt.clear();
  weddings.push(...(saved ?? []));
}
