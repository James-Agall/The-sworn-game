// In-process regression for romance and weddings (VILLAGE-PEOPLE-2026-11-29.md "Romance and weddings"; romance.ts).
// No server, no sockets: a hand-built map, a stub hero, colonists stepped through the real updateColonist.
//   S  sweethearts form from best friends (trait compatibility, the dice); greedy pairs and kin never; a second suitor
//      becomes a rival in love
//   W  a wedding with a Church: the couple, family and friends walk there, are inside the church interior during the
//      ceremony (the hero walks in and sees them), are married both ways (and partners: the birth path), share a home,
//      the chronicle / toast names the Church, then everyone goes back to work
//   T  no Church: the Town Center hall
//   B  breakups (sweethearts grow apart), separation (spouses as rivals for DIVORCE_DAYS), widowing (mourning, links
//      cleared), births through the existing couples rule, evenings together, hearts
//   H  the hero: courtship gated by opinion, gifts by trait, marriage reactions (spouse, family), a spouse's opinion
//      over time (neglect), parting ways
//   I  save / load of a wedding under way and of sweethearts; P the dawn pass on 200 villagers
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { VILLAGE } from "@colony/shared/village";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { buildingHp, colonists, hearths, mobs, players, respawnQueue, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { newPerson, spawnColonistForPost, updateColonist } from "./src/colonists.js";
import { chronicleEntries, restoreChronicle } from "./src/chronicle.js";
import { enterInterior, exitInterior } from "./src/interiors.js";
import { lifeOf, startTalk, handleDialogueChoice } from "./src/herolife.js";
import { familyOf, marry, partWays } from "./src/family.js";
import { peopleDawnForClan } from "./src/people.js";
import { isDuskNow } from "./src/structures.js";
import * as V from "./src/village.js";
import * as R from "./src/romance.js";
import type { Colonist, Player } from "./src/types.js";

const W = 80, H = 60, TCX = 40, TCY = 30;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const sent: any[] = [];
let hero: Player;

function freshWorld() {
  state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
  state.tiles = new Uint8Array(W * H); state.biomes = new Uint8Array(W * H);
  state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
  state.siteGrounds = new Uint8Array(W * H); state.hostileMover = false; state.seasonsOff = true;
  state.routeCost = new Float64Array(W * H);
  colonists.clear(); mobs.clear(); players.clear(); hearths.clear(); buildingHp.clear(); respawnQueue.length = 0;
  markTileRegistryStale();
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000, name: "Ashford" } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  state.buildingTargetsDirty = true;
  state.cycleTick = 10 * GAME_DAY_TICKS + 100;
  state.colonyHappiness = 70;
  state.stock.gold = 500;
  restoreChronicle(undefined);
  V.restoreVillage(undefined);
  V.setVillageRequestRoll(() => 0.99);
  R.setRomanceRoll(() => 0);
  sent.length = 0;
  hero = {
    id: "hero1", profileKey: "romance-test-hero", clan: 0, dead: false, hp: 100, x: 3 * TILE_SIZE, y: 3 * TILE_SIZE,
    input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (m: string) => sent.push(JSON.parse(m)) },
  } as unknown as Player;
  players.set(hero.id, hero);
  lifeOf(hero).pack = {};
}
let born = 0;
function person(x: number, y: number, trait: "brave" | "greedy" | "devout" | "gossip" = "brave", kind: Colonist["kind"] = "villager"): Colonist {
  const c = spawnColonistForPost(TCX, TCY, kind);
  c.person = newPerson("start", -1000 + born++);
  c.x = (x + 0.5) * TILE_SIZE; c.y = (y + 0.5) * TILE_SIZE;
  c.person.homeX = TCX; c.person.homeY = TCY;
  V.ensureNamedVillagers();
  c.person.village!.trait = trait;
  return c;
}
const op = (c: Colonist) => c.person!.village!.opinion;
const day = () => Math.floor(state.cycleTick / (GAME_DAY_TICKS));
const second = () => { state.cycleTick += TICK_RATE - (state.cycleTick % TICK_RATE); V.updateVillage(); };
// Real ticks: every colonist through updateColonist, the village second every TICK_RATE ticks.
function ticks(n: number) {
  for (let i = 0; i < n; i++) {
    state.cycleTick++;
    for (const c of Array.from(colonists.values())) updateColonist(c, 1 / TICK_RATE);
    if (state.cycleTick % TICK_RATE === 0) V.updateVillage();
  }
}
const lastInterior = () => sent.filter((m) => m.type === "interior").at(-1)?.view;
const toasts = () => sent.filter((m) => m.type === "event").map((m) => m.text as string);

// ---- S: sweethearts ----
freshWorld();
const a = person(TCX - 4, TCY + 3, "brave"), b = person(TCX - 3, TCY + 3, "brave");
const g1 = person(TCX + 4, TCY + 3, "greedy"), g2 = person(TCX + 5, TCY + 3, "greedy");
const s1 = person(TCX, TCY + 6, "devout"), s2 = person(TCX + 1, TCY + 6, "devout");
s1.person!.parents = ["p0"]; s2.person!.parents = ["p0"];
V.addBond(a, b, 60); V.addBond(g1, g2, 60); V.addBond(s1, s2, 60);
R.romanceDawn();
ok(a.person!.village!.sweetheart === b.id && b.person!.village!.sweetheart === a.id, "S: two brave best friends become sweethearts");
ok(chronicleEntries().some((e) => e.text === `${a.person!.name} and ${b.person!.name} are sweethearts.`), "S: the chronicle records it");
second();
ok(V.villageBubblesFor({ ...hero, x: a.x, y: a.y } as Player).some((x) => x.text === "♥"), "S: a heart over them");
ok(!g1.person!.village!.sweetheart && !s1.person!.village!.sweetheart, "S: greedy + greedy never fall for each other; siblings never");
R.setRomanceRoll(() => 0.99);
const c1 = person(TCX - 10, TCY + 10, "brave"), c2 = person(TCX - 9, TCY + 10, "brave");
V.addBond(c1, c2, 60);
R.romanceDawn();
ok(!c1.person!.village!.sweetheart, "S: the dice can say no");
R.setRomanceRoll(() => 0);
const suitor = person(TCX - 5, TCY + 4, "devout");
V.addBond(suitor, b, 70);
R.romanceDawn();
ok(V.rivalsOf(suitor).includes(a) && V.bondOf(a, suitor.id) <= VILLAGE.RIVAL_AT && chronicleEntries().some((e) => e.text.includes(`rivals for ${b.person!.name}'s heart`)), "S: a second suitor and the sweetheart become rivals in love");
ok(b.person!.village!.sweetheart === a.id, "S: the sweethearts stay together");

// ---- W: a wedding at the Church ----
const CH = { x: TCX + 10, y: TCY - 8 };
setTile(CH.y * W + CH.x, T.ChurchPost);
const HOME = { x: TCX - 8, y: TCY - 8 };
setTile(HOME.y * W + HOME.x, T.BigHouse);
a.person!.homeX = HOME.x; a.person!.homeY = HOME.y;
b.person!.homeX = TCX; b.person!.homeY = TCY;
const parentOfA = person(TCX - 12, TCY + 2, "gossip");
a.person!.parents = [parentOfA.id];
const friendOfB = person(TCX + 12, TCY + 8, "gossip", "lumberjack");
friendOfB.postX = TCX + 12; friendOfB.postY = TCY + 9;
setTile(friendOfB.postY * W + friendOfB.postX, T.LumberjackPost);
for (const dx of [2, 3]) setTile((friendOfB.postY + 1) * W + friendOfB.postX + dx, T.Tree);
V.addBond(b, friendOfB, 55);
V.addBond(a, b, 30); // 90
a.person!.village!.sweetSince = day() - VILLAGE.SWEETHEART_DAYS;
b.person!.village!.sweetSince = day() - VILLAGE.SWEETHEART_DAYS;
a.person!.village!.opinion = 30;
R.romanceDawn();
const w = R.weddings[0];
ok(!!w && w.place === "church" && w.tx === CH.x && w.ty === CH.y && w.inside, "W: the sweethearts' wedding is set at the Church (with an interior)");
ok([a, b, parentOfA, friendOfB].every((c) => w.guests.includes(c.id)), `W: guests: the couple, family (${parentOfA.person!.name}) and friends (${friendOfB.person!.name}): ${w.guests.length}`);
ok(toasts().some((t) => t.includes("to be married at the Church of Ashford") && t.includes("you are invited")), "W: the hero is told (and invited: they are fond of you)");
let n = 0;
while (w.phase === "gathering" && n++ < VILLAGE.WEDDING_GATHER_SECONDS * TICK_RATE) {
  ticks(1);
  if (w.arrived.length && n === 1) break;
}
ticks(20 * TICK_RATE);
ok(w.arrived.length === w.guests.length, `W: everyone walked to the Church door (${w.arrived.length}/${w.guests.length}, ${(n / TICK_RATE).toFixed(0)}+ s)`);
ok(w.guests.every((id) => R.weddingInside(colonists.get(id)!)), "W: the guests are inside (drawn sheltered in the world)");
const guestPos = new Map(w.guests.map((id) => [id, { x: colonists.get(id)!.x, y: colonists.get(id)!.y }]));
ticks(TICK_RATE * 2);
ok(w.phase === "ceremony", "W: all in: the ceremony begins");
ok(a.person!.spouse === b.id && b.person!.spouse === a.id && a.person!.partner === b.id && b.person!.partner === a.id, "W: married both ways (and each other's partner: the birth path)");
ok(b.person!.homeX === HOME.x && b.person!.homeY === HOME.y, "W: they share a home (the bride moves into the big house)");
const wedText = `${w.names[0]} and ${w.names[1]} are wed at the Church of Ashford`;
ok(w.names.includes(a.person!.name) && w.names.includes(b.person!.name) && chronicleEntries().some((e) => e.text.startsWith(wedText)) && toasts().some((t) => t.startsWith(wedText)), "W: chronicle + toast name the Church");
// The hero walks in and watches.
hero.x = (CH.x + 0.5) * TILE_SIZE; hero.y = (CH.y + 2.5) * TILE_SIZE;
const why = enterInterior(hero, CH.x, CH.y);
const view = lastInterior();
const names = (view?.npcs ?? []).map((x: any) => x.name);
ok(why === "" && view && [a, b, parentOfA, friendOfB].every((c) => names.includes(c.person!.name)), `W: inside the church interior the hero sees the couple and guests (${names.join(", ")})`);
ok(w.guests.every((id) => { const c = colonists.get(id)!, p0 = guestPos.get(id)!; return Math.abs(c.x - p0.x) < 1 && Math.abs(c.y - p0.y) < 1; }), "W: during the ceremony the guests stay put");
const opA = op(a);
ticks(VILLAGE.WEDDING_CEREMONY_SECONDS * TICK_RATE + TICK_RATE);
ok(R.weddings.length === 0, "W: the ceremony ends");
ok(op(a) >= opA + VILLAGE.WEDDING_HERO_OPINION, `W: the hero came: the couple is pleased (+${op(a) - opA})`);
ok(w.guests.every((id) => !R.weddingInside(colonists.get(id)!)), "W: nobody is inside any more");
const after = (lastInterior()?.npcs ?? []).map((x: any) => x.name);
ok(!after.includes(parentOfA.person!.name), "W: the interior no longer holds the guests");
exitInterior(hero);
const post = { x: (friendOfB.postX + 0.5) * TILE_SIZE, y: (friendOfB.postY + 0.5) * TILE_SIZE };
const d0 = Math.hypot(friendOfB.x - post.x, friendOfB.y - post.y);
ticks(TICK_RATE * 8);
const d1x = Math.hypot(friendOfB.x - post.x, friendOfB.y - post.y);
ok(!R.weddingStep(friendOfB, 1 / TICK_RATE) && d1x < d0 - TILE_SIZE, `W: back to work: the woodcutter heads back to its trees (${(d0 / TILE_SIZE).toFixed(1)} -> ${(d1x / TILE_SIZE).toFixed(1)} tiles from its post, ${friendOfB.state})`);

// ---- T: no Church: the Town Center hall ----
setTile(CH.y * W + CH.x, T.Empty ?? 0);
markTileRegistryStale();
const d1 = person(TCX - 6, TCY + 8, "devout"), d2 = person(TCX - 5, TCY + 8, "devout");
R.becomeSweethearts(d1, d2);
V.addBond(d1, d2, 90);
d1.person!.village!.sweetSince = d2.person!.village!.sweetSince = day() - 3;
R.romanceDawn();
const w2 = R.weddings[0];
ok(!!w2 && w2.place === "townCenter" && w2.tx === TCX && w2.inside, "T: no Church: the wedding is at the Town Center (its hall interior)");
for (let k = 0; w2.phase === "gathering" && k < VILLAGE.WEDDING_GATHER_SECONDS + 2; k++) ticks(TICK_RATE);
ok(w2.phase === "ceremony" && R.weddings.includes(w2) && chronicleEntries().some((e) => e.text.includes(`are wed at the Town Center hall of Ashford`)), "T: wed at the Town Center hall");
hero.x = (TCX + 0.5) * TILE_SIZE; hero.y = (TCY + 2) * TILE_SIZE;
const whyT = enterInterior(hero, TCX, TCY);
ok((lastInterior()?.npcs ?? []).some((x: any) => x.name === d1.person!.name), "T: and the guests are inside the hall");
exitInterior(hero);
ticks((VILLAGE.WEDDING_CEREMONY_SECONDS + 1) * TICK_RATE);
ok(R.weddings.length === 0, "T: over");

// ---- B: breakups, separation, widowing, births, evenings ----
const e1 = person(TCX + 15, TCY + 12, "brave"), e2 = person(TCX + 16, TCY + 12, "brave");
R.becomeSweethearts(e1, e2);
V.addBond(e1, e2, VILLAGE.BREAKUP_BOND - 5);
R.romanceDawn();
ok(!e1.person!.village!.sweetheart && !e2.person!.village!.sweetheart && chronicleEntries().some((x) => x.text.includes("have parted")), "B: sweethearts who grew apart part");
R.marryVillagers(e1, e2);
V.addBond(e1, e2, -100);
R.romanceDawn(); R.romanceDawn();
ok(e1.person!.spouse === e2.id, `B: spouses at odds: still married after ${VILLAGE.DIVORCE_DAYS - 1} dawns`);
R.romanceDawn();
ok(!e1.person!.spouse && !e2.person!.spouse && !e1.person!.partner, "B: after DIVORCE_DAYS they separate");
// widowing (a and b are married)
hero.x = 3 * TILE_SIZE; hero.y = 3 * TILE_SIZE;
const opB = op(b);
V.noteVillagerDeath(a); colonists.delete(a.id);
ok(!b.person!.spouse && !b.person!.partner && (b.person!.village!.mourningUntil ?? -1) >= Math.floor(state.cycleTick / GAME_DAY_TICKS) && op(b) - opB === VILLAGE.FAMILY_DEATH_OPINION, "B: widowed: mourning, the marriage links cleared");
ok(chronicleEntries().some((x) => x.text.includes(`${b.person!.name} is widowed`)), "B: the chronicle notes it");
// births: a married pair stays a couple in the existing rule and has a child (forced dice)
freshWorld();
const m1 = person(TCX + 1, TCY + 1, "brave"), m2 = person(TCX + 2, TCY + 1, "brave");
R.marryVillagers(m1, m2);
peopleDawnForClan({ birth: true });
const child = Array.from(colonists.values()).find((c) => c.person?.child);
ok(m1.person!.partner === m2.id && !!child && child.person!.parents!.includes(m1.id) && child.person!.parents!.includes(m2.id), `B: a married couple has a child through the existing birth path (${child?.person!.name})`);
const sw1 = person(TCX - 3, TCY + 1, "gossip"), sw2 = person(TCX - 2, TCY + 1, "gossip"), x1 = person(TCX - 1, TCY + 1, "gossip");
void x1;
R.becomeSweethearts(sw1, sw2);
peopleDawnForClan({});
ok(sw1.person!.partner === sw2.id, "B: sweethearts are paired with each other by the couples rule");
// evenings
let t = state.cycleTick;
while (!isDuskNow() && state.cycleTick < t + GAME_DAY_TICKS) state.cycleTick++;
ok(isDuskNow(), "B: (found dusk)");
m2.x = m1.x + 8 * TILE_SIZE;
const tgt = R.coupleEveningTarget(m1);
ok(!!tgt && Math.hypot(tgt.x - Math.floor(m2.x / TILE_SIZE), tgt.y - Math.floor(m2.y / TILE_SIZE)) <= 1, "B: at dusk a villager heads to a tile beside its spouse");
updateColonist(m1, 1 / TICK_RATE);
ok(m1.path.length > 0 && m1.path.at(-1)!.x === tgt!.x && m1.path.at(-1)!.y === tgt!.y, "B: and walks there (updateVillager)");
m2.x = m1.x + TILE_SIZE;
ok(R.coupleEveningTarget(m1) === null, "B: already together: stays");
second();
ok(V.villageBubblesFor({ ...hero, x: m1.x, y: m1.y } as Player).some((x) => x.text === "♥"), "B: a couple together at dusk shows a heart");

// ---- H: the hero ----
freshWorld();
const h1 = person(TCX + 2, TCY + 2, "greedy");
const kin = person(TCX + 5, TCY + 2, "devout"); h1.person!.parents = [kin.id];
hero.x = h1.x + TILE_SIZE; hero.y = h1.y;
const lastDialogue = () => sent.filter((m) => m.type === "dialogue" && m.dialogue).at(-1)?.dialogue;
startTalk(hero, { role: "folk", name: h1.person!.name, d: 1, colonist: h1 });
let dlg = lastDialogue();
const spend = dlg.choices.find((c: any) => c.label.startsWith("Spend time"));
ok(spend && /not fond enough/.test(spend.disabled ?? ""), `H: courting needs them fond of you: "${spend?.disabled}"`);
h1.person!.village!.opinion = VILLAGE.COURT_MIN_OPINION;
startTalk(hero, { role: "folk", name: h1.person!.name, d: 1, colonist: h1 });
dlg = lastDialogue();
ok(!dlg.choices.find((c: any) => c.label.startsWith("Spend time")).disabled, "H: Friendly: courting allowed");
handleDialogueChoice(hero, dlg.choices.findIndex((c: any) => c.label.startsWith("Spend time")));
const key = `court:c:${h1.id}`;
ok(lifeOf(hero).flags[key] === 1 && op(h1) === VILLAGE.COURT_MIN_OPINION + VILLAGE.COURT_TIME_OPINION, `H: time together: courtship 1, opinion +${VILLAGE.COURT_TIME_OPINION}`);
startTalk(hero, { role: "folk", name: h1.person!.name, d: 1, colonist: h1 });
dlg = lastDialogue();
handleDialogueChoice(hero, dlg.choices.findIndex((c: any) => c.label.startsWith("A gift for")));
ok(lifeOf(hero).flags[key] === 1 + VILLAGE.COURT_GIFT_POINTS.greedy && op(h1) === VILLAGE.COURT_MIN_OPINION + VILLAGE.COURT_TIME_OPINION + VILLAGE.COURT_GIFT_OPINION.greedy, `H: a gift counts by trait: greedy +${VILLAGE.COURT_GIFT_POINTS.greedy} courtship, +${VILLAGE.COURT_GIFT_OPINION.greedy} opinion`);
startTalk(hero, { role: "folk", name: h1.person!.name, d: 1, colonist: h1 });
dlg = lastDialogue();
const prop = dlg.choices.find((c: any) => c.label.startsWith("Will you marry me"));
ok(/not fond enough/.test(prop.disabled ?? "") && /needs 40/.test(prop.disabled ?? ""), `H: enough courtship, but a proposal needs ${VILLAGE.PROPOSE_MIN_OPINION}+: "${prop.disabled}"`);
h1.person!.village!.opinion = 45;
startTalk(hero, { role: "folk", name: h1.person!.name, d: 1, colonist: h1 });
dlg = lastDialogue();
ok(!dlg.choices.find((c: any) => c.label.startsWith("Will you marry me")).disabled, "H: fond enough: may propose");
const kinOp = op(kin), spOp = op(h1);
marry(hero, h1);
ok(h1.person!.spouse === familyOf(hero).selfId && op(h1) - spOp === VILLAGE.MARRIED_HERO_OPINION && op(kin) - kinOp === VILLAGE.MARRIED_HERO_KIN_OPINION, `H: married: the spouse +${VILLAGE.MARRIED_HERO_OPINION}, their parent +${VILLAGE.MARRIED_HERO_KIN_OPINION}`);
ok(R.weddings.length === 1 && R.weddings[0].hero && R.weddings[0].guests.includes(kin.id), "H: their family gathers for the hero's wedding");
ok(V.personCard(0, h1.id)!.village!.heroSpouse === true, "H: the card says married to you");
ticks((VILLAGE.WEDDING_GATHER_SECONDS + VILLAGE.WEDDING_CEREMONY_SECONDS + 2) * TICK_RATE);
ok(R.weddings.length === 0 && chronicleEntries().some((e) => e.text.includes(`The hero and ${h1.person!.name} celebrate their wedding at the Town Center hall`)), "H: the hero's wedding gathering is held and recorded");
const s0 = op(h1);
R.heroSpouseDawn();
ok(op(h1) === s0, "H: spoken to today: no neglect");
state.cycleTick += VILLAGE.SPOUSE_NEGLECT_DAYS * GAME_DAY_TICKS;
R.heroSpouseDawn();
ok(op(h1) === s0 + VILLAGE.SPOUSE_NEGLECT_OPINION && h1.person!.village!.reasons[0].text === "you have neglected them", `H: not spoken to for ${VILLAGE.SPOUSE_NEGLECT_DAYS} days: ${VILLAGE.SPOUSE_NEGLECT_OPINION}`);
hero.x = h1.x + TILE_SIZE; hero.y = h1.y;
startTalk(hero, { role: "folk", name: h1.person!.name, d: 1, colonist: h1 });
R.heroSpouseDawn();
ok(op(h1) === s0 + VILLAGE.SPOUSE_NEGLECT_OPINION, "H: a talk resets the neglect clock");
const k2 = op(kin), s2b = op(h1);
partWays(hero);
ok(op(h1) - s2b === VILLAGE.PARTED_HERO_OPINION && op(kin) - k2 === VILLAGE.PARTED_HERO_KIN_OPINION && !h1.person!.spouse, `H: parting ways: the spouse ${VILLAGE.PARTED_HERO_OPINION}, their family ${VILLAGE.PARTED_HERO_KIN_OPINION}`);

// ---- I: save / load ----
freshWorld();
setTile(CH.y * W + CH.x, T.ChurchPost);
const i1 = person(TCX, TCY + 3), i2 = person(TCX + 1, TCY + 3);
R.becomeSweethearts(i1, i2);
const wi = R.startWedding(0, [i1.id, i2.id], false)!;
ticks(TICK_RATE * 3);
const saved = JSON.parse(JSON.stringify({ v: V.villageForSave(), c: i1 }));
V.restoreVillage(undefined);
ok(R.weddings.length === 0, "I: a save without weddings loads none");
V.restoreVillage(saved.v);
ok(R.weddings.length === 1 && R.weddings[0].guests.join() === wi.guests.join() && R.weddings[0].phase === wi.phase, "I: a wedding under way round-trips");
ok(saved.c.person.village.sweetheart === i2.id, "I: sweethearts round-trip with the colonist");

// ---- P: the dawn pass on 200 villagers ----
freshWorld();
const big: Colonist[] = [];
for (let i = 0; i < 200; i++) big.push(person(5 + (i % 20) * 3, 5 + Math.floor(i / 20) * 5, (["brave", "greedy", "devout", "gossip"] as const)[i % 4]));
for (let i = 0; i + 1 < 200; i += 2) V.addBond(big[i], big[i + 1], 60);
R.setRomanceRoll(() => 0);
const t0 = performance.now();
R.romanceDawn();
const ms = performance.now() - t0;
const pairs = big.filter((c) => c.person!.village!.sweetheart).length / 2;
console.log(`P: romanceDawn over 200 villagers: ${ms.toFixed(2)} ms, ${pairs} new couples`);
ok(ms < 50 && pairs > 50, `P: the romance dawn pass costs ${ms.toFixed(2)} ms for 200 villagers (once a day)`);

console.log(`\n${passed} checks passed`);
process.exit(0);
