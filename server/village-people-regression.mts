// In-process regression for village people (VILLAGE-PEOPLE-2026-11-29.md): villagers who remember you + villager
// requests. No server, no sockets: the modules run on a hand-built map with a stub hero.
//   A  every person remembers (children, soldiers), traits spread evenly, stable, newcomers, the card for anyone
//   B  gifts: gold / goods with trait weights (greedy, devout), one a day, pack and stock charged
//   C  rescue (a kill of a mob attacking them), once a day, thanks greeting, chronicle; brave kill credit + cap
//   D  losses: house (hero far / near), workplace, devout and the Church (built / destroyed), family death + mourning
//   E  spread: friends (FRIEND_SHARE), rivals inverted, a gossip's neighbours (GOSSIP_SHARE), never re-spread
//   F  thresholds: drift at dawn, avoid (walks away), join the hero's fight (militia, once a day), leave after LEAVE_DAYS
//   G  requests: generation and REQUEST_MAX, deadline, hunt success + reward, fetch deliver (pack then stock), repair,
//      clearCamp, fail / decline / ignore / give up penalties with trait weights, journal entries + actions, marks
//   H  talk: a named villager's greeting, gift and request choices, refusal when resentful, the real damageMob hook
//   I  save / load round trip (Person.village + requests), and a save without the new fields
//   R  relationships: friends / rivals from shared work by trait, side by side, a job taken, caps, happiness, grief,
//      dawn fade + pruning, the person card's family / friends / rivals, a friend named in a request, bonds saved
//   P  performance: 200 villagers, cost of the village second (relationship passes included), data size
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { VILLAGE, VILLAGER_TRAITS, REQUEST_DAYS, opinionWord } from "@colony/shared/village";
import { DAY_TICKS, GAME_DAY_TICKS } from "./src/constants.js";
import { buildingHp, colonists, hearths, mobs, players, respawnQueue, state } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { newPerson, spawnColonistForPost } from "./src/colonists.js";
import { chronicleEntries, restoreChronicle } from "./src/chronicle.js";
import { createRaidMob } from "./src/raids.js";
import { damageMob, structureHp } from "./src/combat.js";
import { lifeOf, startTalk, handleDialogueChoice } from "./src/herolife.js";
import { journalSnapshot } from "./src/story.js";
import { addItem, itemCount } from "./src/progression.js";
import * as V from "./src/village.js";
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
  state.townCenters = [{ x: TCX, y: TCY, level: 1, hp: 1000 } as any];
  setTile(TCY * W + TCX, T.TownCenter);
  state.buildingTargetsDirty = true;
  state.cycleTick = 10 * GAME_DAY_TICKS + 100; // day 10, morning
  state.stock.gold = 500; state.stock.wood = 0; state.stock.grain = 0; state.stock.fruit = 0; state.stock.meat = 0;
  restoreChronicle(undefined);
  V.restoreVillage(undefined);
  V.setVillageRequestRoll(() => 0);
  sent.length = 0;
  hero = {
    id: "hero1", profileKey: "village-test-hero", clan: 0, dead: false, hp: 100, x: (TCX + 0.5) * TILE_SIZE, y: (TCY + 8.5) * TILE_SIZE,
    input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (m: string) => sent.push(JSON.parse(m)) },
  } as unknown as Player;
  players.set(hero.id, hero);
  lifeOf(hero).pack = {};
}
let born = 0;
function person(x: number, y: number, kind: Colonist["kind"] = "villager"): Colonist {
  const c = spawnColonistForPost(TCX, TCY, kind);
  c.person = newPerson("start", -1000 + born++);
  c.x = (x + 0.5) * TILE_SIZE; c.y = (y + 0.5) * TILE_SIZE;
  return c;
}
const op = (c: Colonist) => c.person!.village!.opinion;
const setOp = (c: Colonist, v: number) => { c.person!.village!.opinion = v; c.person!.village!.reasons = []; };
const setTrait = (c: Colonist, t: (typeof VILLAGER_TRAITS)[number]) => { c.person!.village!.trait = t; };
const fresh = (c: Colonist) => { const m = c.person!.village!; m.opinion = 0; m.reasons = []; delete m.giftDay; delete m.rescueDay; delete m.braveDay; delete m.braveGain; delete m.joinDay; delete m.askedDay; delete m.mourningUntil; delete m.thanks; delete m.bonds; m.lowDays = 0; };
function wolfAt(x: number, y: number) {
  const m = createRaidMob("wolf", { x, y }, "g-test", false);
  m.groupId = null; m.passive = false;
  return m;
}
const tickSecond = () => { state.cycleTick += TICK_RATE - (state.cycleTick % TICK_RATE); V.updateVillage(); };
const nextDay = () => { state.cycleTick += GAME_DAY_TICKS; };

// ---- A: every villager remembers ----
freshWorld();
const folk: Colonist[] = [];
for (let i = 0; i < 10; i++) folk.push(person(TCX - 5 + i, TCY + 2));
const kid = person(TCX, TCY + 4); kid.person!.child = true;
const soldier0 = person(TCX - 3, TCY + 4, "militia");
V.ensureNamedVillagers();
const named = V.namedVillagers(0);
ok(named.length === 12 && !!kid.person!.village && !!soldier0.person!.village, `A: every person remembers the hero: ${named.length} of 12 (children and soldiers too)`);
const traitCount = new Map<string, number>();
for (const c of named) traitCount.set(c.person!.village!.trait, (traitCount.get(c.person!.village!.trait) ?? 0) + 1);
ok(VILLAGER_TRAITS.every((t) => traitCount.get(t) === 3), `A: traits spread evenly (${[...traitCount].map(([t, n]) => t + " " + n).join(", ")})`);
ok(named.every((c) => c.person!.village!.opinion === 0 && c.person!.village!.reasons.length === 0), "A: everyone starts Neutral at 0");
const before = named.map((c) => `${c.id}:${c.person!.village!.trait}`).join();
V.ensureNamedVillagers();
ok(V.namedVillagers(0).map((c) => `${c.id}:${c.person!.village!.trait}`).join() === before, "A: a re-run changes nobody (stable)");
const lost = named[0];
colonists.delete(lost.id);
const newcomer = person(TCX + 6, TCY + 6);
V.ensureNamedVillagers();
ok(newcomer.person!.village?.trait === lost.person!.village!.trait, "A: a newcomer gets the least-used trait");
ok(opinionWord(60) === "Devoted" && opinionWord(20) === "Friendly" && opinionWord(0) === "Neutral" && opinionWord(-30) === "Wary" && opinionWord(-60) === "Resentful", "A: opinion words by threshold");
const card = V.personCard(0, soldier0.id);
ok(card?.name === soldier0.person!.name && card.village?.word === "Neutral", "A: the person card works for a soldier too");
colonists.delete(kid.id); colonists.delete(soldier0.id); colonists.delete(newcomer.id);

// ---- B: gifts ----
const [g1, g2, g3] = V.namedVillagers(0);
for (const c of [g1, g2, g3]) fresh(c);
setTrait(g1, "greedy"); setTrait(g2, "devout"); setTrait(g3, "brave");
const gold0 = state.stock.gold;
V.giveGift(hero, g1, "gold"); V.giveGift(hero, g2, "gold"); V.giveGift(hero, g3, "gold");
ok(op(g1) === VILLAGE.GIFT_GOLD_OPINION * VILLAGE.GREEDY_GOLD_MULT && op(g2) === Math.round(VILLAGE.GIFT_GOLD_OPINION * VILLAGE.DEVOUT_GOLD_MULT) && op(g3) === VILLAGE.GIFT_GOLD_OPINION,
  `B: 10 gold: greedy ${op(g1)}, devout ${op(g2)}, brave ${op(g3)}`);
ok(state.stock.gold === gold0 - 3 * VILLAGE.GIFT_GOLD, "B: each gold gift is paid from the stores");
ok(/once|already/i.test(V.giveGift(hero, g1, "gold")) && op(g1) === 12 && state.stock.gold === gold0 - 30, "B: a second gift the same day is refused, nothing taken");
ok(g1.person!.village!.reasons[0].text.includes("10 gold") && g1.person!.village!.reasons[0].d === 12, `B: the reason is kept: "${g1.person!.village!.reasons[0].text}"`);
nextDay();
lifeOf(hero).pack.fruit = 5;
V.giveGift(hero, g1, "fruit");
ok(op(g1) === 12 + Math.round(VILLAGE.GIFT_GOODS_OPINION * VILLAGE.GREEDY_GOODS_MULT) && lifeOf(hero).pack.fruit === 2, `B: goods to a greedy villager count less (${op(g1)}) and leave the pack`);
ok(/Needs 3/.test(V.giftBlock(hero, g2, "fruit")), "B: a goods gift needs 3 in the pack");

// ---- C: rescue, brave ----
freshWorld();
const rescueFolk = [person(TCX, TCY + 3), person(TCX + 20, TCY + 3), person(TCX + 3, TCY + 3)];
V.ensureNamedVillagers();
const [r1, far, br] = rescueFolk;
for (const c of rescueFolk) fresh(c);
setTrait(r1, "greedy"); setTrait(far, "greedy"); setTrait(br, "brave");
const w1 = wolfAt(TCX - 12, TCY + 3);
w1.targetType = "colonist"; w1.targetId = r1.id;
V.noteVillageKill(w1, "p:" + hero.id);
ok(op(r1) === VILLAGE.RESCUE_OPINION && r1.person!.village!.thanks === true, `C: killing the wolf attacking them: +${op(r1)} and a thank-you due`);
ok(op(far) === 0, "C: a villager far away is not rescued");
ok(chronicleEntries().some((e) => e.kind === "village" && e.text.includes(r1.person!.name) && e.text.includes("saved")), "C: the rescue is in the chronicle");
const w2 = wolfAt(TCX, TCY + 4); w2.targetType = "colonist"; w2.targetId = r1.id;
V.noteVillageKill(w2, "p:" + hero.id);
ok(op(r1) === VILLAGE.RESCUE_OPINION, "C: a second rescue the same day adds nothing");
ok(op(br) === Math.round(VILLAGE.RESCUE_OPINION * VILLAGE.BRAVE_RESCUE_MULT), `C: the wolf 1 tile from the brave villager rescued it too: +${op(br)} (x${VILLAGE.BRAVE_RESCUE_MULT})`);
const braveAt = op(br);
for (let i = 0; i < 6; i++) V.noteVillageKill(wolfAt(TCX + 9, TCY + 3), "p:" + hero.id);
ok(op(br) === braveAt + VILLAGE.BRAVE_KILL_DAY_CAP, `C: brave kill credit stops at +${VILLAGE.BRAVE_KILL_DAY_CAP} a day (${op(br) - braveAt})`);
V.noteVillageKill(wolfAt(TCX, TCY + 3), "c:someone");
ok(op(far) === 0 && op(r1) === VILLAGE.RESCUE_OPINION, "C: kills by others than the hero do not count");
hero.x = r1.x + TILE_SIZE; hero.y = r1.y;
tickSecond();
const thanks = V.villageBubblesFor(hero).find((b) => b.id === r1.id);
ok(!!thanks && /thank|owe|bless|forget/i.test(thanks.text) && !r1.person!.village!.thanks, `C: passing by, they thank you: "${thanks?.text}"`);
// Greeting timing (James 2026-11-30: keep 60 s cooldown / 4 s bubble; LOOSE-ENDS-2026-11-30.md). The client shows a
// bubble only while the snapshot carries it, so the server's expiry is the bubble's length.
ok(VILLAGE.GREET_COOLDOWN_SECONDS === 60 && VILLAGE.BUBBLE_SECONDS === 4, "C: greeting cooldown 60 s, bubble 4 s");
const greetAt = state.cycleTick, bubbleOf = () => V.villageBubblesFor(hero).find((b) => b.id === r1.id);
while (state.cycleTick < greetAt + (VILLAGE.BUBBLE_SECONDS - 1) * TICK_RATE) tickSecond();
ok(!!bubbleOf(), `C: the bubble still shows after ${VILLAGE.BUBBLE_SECONDS - 1} s`);
tickSecond();
ok(!bubbleOf(), `C: the bubble is gone after ${VILLAGE.BUBBLE_SECONDS} s`);
while (state.cycleTick < greetAt + (VILLAGE.GREET_COOLDOWN_SECONDS - 1) * TICK_RATE) tickSecond();
ok(!bubbleOf(), `C: no new greeting before ${VILLAGE.GREET_COOLDOWN_SECONDS} s with the hero standing by`);
tickSecond();
ok(!!bubbleOf(), `C: greeted again at ${VILLAGE.GREET_COOLDOWN_SECONDS} s`);

// ---- D: losses ----
freshWorld();
const hx = TCX + 6, hy = TCY - 6, wx = TCX - 6, wy = TCY - 6;
setTile(hy * W + hx, T.House); setTile(wy * W + wx, T.ChurchPost);
const home1 = person(hx, hy + 1), worker = person(wx, wy + 1), dev = person(TCX, TCY + 2), dev2 = person(TCX + 1, TCY + 2);
V.ensureNamedVillagers();
for (const c of [home1, worker, dev, dev2]) fresh(c);
setTrait(home1, "greedy"); setTrait(worker, "greedy"); setTrait(dev, "devout"); setTrait(dev2, "brave");
home1.person!.homeX = hx; home1.person!.homeY = hy;
worker.kind = "lumberjack"; worker.postX = wx; worker.postY = wy;
hero.x = 5 * TILE_SIZE; hero.y = 5 * TILE_SIZE;
V.noteVillageBuildingLost(hx, hy, T.House);
ok(op(home1) === VILLAGE.HOUSE_LOST_OPINION, `D: their home destroyed, hero far away: ${op(home1)}`);
fresh(home1);
hero.x = (hx + 3) * TILE_SIZE; hero.y = hy * TILE_SIZE;
V.noteVillageBuildingLost(hx, hy, T.House);
ok(op(home1) === Math.round(VILLAGE.HOUSE_LOST_OPINION * 0.5), `D: with the hero nearby the loss is halved: ${op(home1)}`);
hero.x = 5 * TILE_SIZE; hero.y = 5 * TILE_SIZE;
V.noteVillageBuildingLost(wx, wy, T.ChurchPost);
ok(op(worker) === VILLAGE.WORK_LOST_OPINION && op(dev) === VILLAGE.CHURCH_LOST_OPINION && op(dev2) === 0, `D: the workplace (${op(worker)}); the Church only hurts the devout (${op(dev)} / brave ${op(dev2)})`);
fresh(dev);
V.noteVillageChurchBuilt(wx, wy);
ok(op(dev) === VILLAGE.CHURCH_BUILT_OPINION && op(dev2) === 0, `D: a Church raised pleases the devout: +${op(dev)}`);
// family
const parent = person(TCX + 2, TCY + 5);
fresh(dev2);
dev2.person!.parents = [parent.id];
V.noteVillagerDeath(parent);
ok(op(dev2) === VILLAGE.FAMILY_DEATH_OPINION && (dev2.person!.village!.mourningUntil ?? -1) >= Math.floor(state.cycleTick / GAME_DAY_TICKS), `D: a parent killed while the hero was away: ${op(dev2)}, mourning`);
ok(chronicleEntries().some((e) => e.kind === "village" && e.text.includes("mourns")), "D: mourning is in the chronicle");
hero.x = dev2.x + TILE_SIZE; hero.y = dev2.y;
tickSecond();
ok(/\.\.\.|Not today|thinking/.test(V.villageBubblesFor(hero).find((b) => b.id === dev2.id)?.text ?? ""), "D: a mourning greeting");
const partner = person(TCX + 3, TCY + 5);
fresh(dev); dev.person!.partner = partner.id;
hero.x = partner.x; hero.y = partner.y;
V.noteVillagerDeath(partner);
ok(op(dev) === VILLAGE.FAMILY_DEATH_NEAR_OPINION, `D: a partner killed with the hero fighting nearby: ${op(dev)}`);

// ---- E: spread through friends, rivals and a gossip's neighbours ----
freshWorld();
const gp = [person(TCX, TCY + 2), person(TCX + 1, TCY + 2), person(TCX + 2, TCY + 2), person(TCX + 3, TCY + 2), person(TCX + 25, TCY + 2), person(TCX + 26, TCY + 2), person(TCX + 27, TCY + 2)];
V.ensureNamedVillagers();
for (const c of gp) fresh(c);
gp.forEach((c, i) => { setTrait(c, "greedy"); c.person!.homeX = TCX + (i >= 4 ? 21 + i : i); c.person!.homeY = TCY + 2; });
// gp[0] (not a gossip): friends with gp[5], rivals with gp[6]; gp[1..3] are just neighbours.
V.addBond(gp[0], gp[5], 60); V.addBond(gp[0], gp[6], -50);
ok(V.friendsOf(gp[0]).map((c) => c.id).join() === gp[5].id && V.rivalsOf(gp[0]).map((c) => c.id).join() === gp[6].id, "E: friends / rivals read from the bonds");
V.addOpinion(gp[0], 12, "you saved them from a wolf");
const fShare = Math.round(12 * VILLAGE.FRIEND_SHARE), rShare = Math.round(-12 * VILLAGE.RIVAL_SHARE);
ok(op(gp[5]) === fShare && op(gp[6]) === rShare && gp.slice(1, 5).every((c) => op(c) === 0), `E: a friend hears it (+${fShare}), a rival takes it the other way (${rShare}), neighbours do not`);
ok(gp[5].person!.village!.reasons[0].text.startsWith(`heard from their friend ${gp[0].person!.name}`) && /rival/.test(gp[6].person!.village!.reasons[0].text), `E: "${gp[5].person!.village!.reasons[0].text}" / "${gp[6].person!.village!.reasons[0].text}"`);
for (const c of gp) { c.person!.village!.opinion = 0; c.person!.village!.reasons = []; }
setTrait(gp[0], "gossip");
V.addOpinion(gp[0], 12, "you saved them from a wolf");
const gShare = Math.round(12 * VILLAGE.GOSSIP_SHARE);
ok(op(gp[5]) === gShare && gp.slice(1, 4).every((c) => op(c) === gShare) && op(gp[4]) === 0, `E: a gossip tells its friend and its 3 nearest neighbours more (+${gShare}), not the far one`);
setTrait(gp[5], "gossip");
const g4 = op(gp[4]);
V.addOpinion(gp[0], -10, "their home was destroyed");
ok(op(gp[4]) === g4, "E: spread is not passed on again (no chain)");
const e2 = op(gp[2]);
V.addOpinion(gp[0], 3, "small talk");
ok(op(gp[2]) === e2, "E: deeds under SPREAD_MIN are not spread");

// ---- F: thresholds ----
freshWorld();
const tf = [person(TCX + 4, TCY + 4), person(TCX + 6, TCY + 4), person(TCX + 8, TCY + 4)];
V.ensureNamedVillagers();
for (const c of tf) fresh(c);
setTrait(tf[0], "greedy"); setTrait(tf[1], "brave"); setTrait(tf[2], "greedy");
setOp(tf[0], 10); setOp(tf[2], -10);
V.villageDawn();
ok(op(tf[0]) === 10 - VILLAGE.DRIFT_PER_DAY && op(tf[2]) === -10 + VILLAGE.DRIFT_PER_DAY, "F: opinion drifts toward 0 at dawn");
// avoid
setOp(tf[0], VILLAGE.AVOID_AT - 5);
tf[0].path = []; tf[0].state = "idle";
hero.x = tf[0].x + TILE_SIZE * 1.5; hero.y = tf[0].y;
tickSecond();
const end = tf[0].path.at(-1);
ok(!!end && Math.hypot((end.x + 0.5) * TILE_SIZE - hero.x, (end.y + 0.5) * TILE_SIZE - hero.y) > Math.hypot(tf[0].x - hero.x, tf[0].y - hero.y) + 2 * TILE_SIZE, `F: a resentful idle villager walks away from the hero (to ${end?.x},${end?.y})`);
const opening = V.villageTalkOpening(tf[0]);
ok(!!opening?.refuse && /turns away/.test(opening.text), "F: and will not talk");
setOp(tf[0], VILLAGE.AVOID_AT + 30);
tf[0].path = [];
tickSecond();
ok(tf[0].path.length === 0, "F: a neutral villager does not avoid you");
// join
setOp(tf[1], VILLAGE.JOIN_AT + 5);
hero.x = tf[1].x + 3 * TILE_SIZE; hero.y = tf[1].y;
const raider = wolfAt(Math.floor(hero.x / TILE_SIZE) + 2, Math.floor(hero.y / TILE_SIZE));
tickSecond();
const joined = colonists.get(tf[1].id)!;
ok(joined.kind === "militia" && !!joined.callUp && joined.callUp.kind === "villager" && joined.person!.village!.trait === "brave", "F: a Devoted brave villager joins the hero's fight as militia (callUp keeps its old job)");
ok(Math.abs(joined.rallyX - hero.x) < 1 && Math.abs(joined.rallyY - hero.y) < 1, "F: rallied on the hero");
ok(joined.callUp!.untilTick - state.cycleTick === VILLAGE.JOIN_SECONDS * TICK_RATE, `F: for ${VILLAGE.JOIN_SECONDS} s`);
ok(chronicleEntries().some((e) => e.text.includes("took up a spear")), "F: joining is in the chronicle");
mobs.delete(raider.id);
const tf1b = person(TCX + 6, TCY + 5);
V.ensureNamedVillagers(); fresh(tf1b); setTrait(tf1b, "greedy"); setOp(tf1b, 90);
wolfAt(Math.floor(hero.x / TILE_SIZE) + 2, Math.floor(hero.y / TILE_SIZE));
tickSecond();
ok(colonists.get(tf1b.id)!.kind === "villager", "F: a Devoted villager who is not brave does not join");
// leave
setTile((TCY - 3) * W + TCX + 2, T.LumberjackPost);
const leaver = tf[2];
leaver.kind = "lumberjack"; leaver.postX = TCX + 2; leaver.postY = TCY - 3;
setOp(leaver, VILLAGE.LEAVE_AT - 10);
const q0 = respawnQueue.length;
V.villageDawn(); V.villageDawn();
ok(colonists.has(leaver.id) && leaver.person!.village!.lowDays === 2, "F: two dawns at the leave line: still here");
V.villageDawn();
ok(!colonists.has(leaver.id), `F: the third dawn at ${VILLAGE.LEAVE_AT} or below: they leave the colony`);
ok(respawnQueue.length === q0 + 1 && respawnQueue.at(-1)!.kind === "lumberjack", "F: their post becomes a vacancy");
ok(chronicleEntries().some((e) => e.kind === "village" && e.text.includes("has left the colony")), "F: leaving is in the chronicle");
const stay = person(TCX - 4, TCY + 4); V.ensureNamedVillagers(); fresh(stay); setOp(stay, VILLAGE.LEAVE_AT - 10);
V.villageDawn(); V.villageDawn(); stay.person!.village!.opinion = VILLAGE.LEAVE_AT + 20; V.villageDawn();
ok(colonists.has(stay.id) && stay.person!.village!.lowDays === 0, "F: climbing back over the line resets the count");

// ---- G: requests ----
freshWorld();
const rq = [person(TCX - 2, TCY + 2), person(TCX, TCY + 2), person(TCX + 2, TCY + 2), person(TCX + 4, TCY + 2), person(TCX + 6, TCY + 2)];
V.ensureNamedVillagers();
for (const c of rq) { fresh(c); setTrait(c, "greedy"); }
setTrait(rq[1], "brave");
const hunt = V.postVillageRequest(0, rq[1].id, "hunt") as V.VillageRequest;
ok(typeof hunt === "object" && hunt.status === "offered" && hunt.kind === "hunt" && hunt.need === VILLAGE.HUNT_KILLS, "G: a hunt request is offered");
ok(V.villageMarksFor(0).includes(rq[1].id), "G: the asker shows a \"!\"");
const fetch = V.postVillageRequest(0, rq[0].id, "fetch") as V.VillageRequest;
ok(typeof fetch === "object" && !!fetch.good && !!fetch.qty, `G: a fetch request: ${fetch.qty} ${fetch.label}`);
ok(V.postVillageRequest(0, rq[1].id) === "Nobody to ask", "G: one open request per villager");
const third = V.postVillageRequest(0, rq[2].id, "fetch") as V.VillageRequest;
ok(V.postVillageRequest(0, rq[3].id, "fetch") === "Too many open requests", `G: at most ${VILLAGE.REQUEST_MAX} open requests`);
// journal shows them as new leads with Accept / Decline
let j = journalSnapshot(hero).entries.filter((e) => e.id.startsWith("village:"));
ok(j.length === 3 && j.every((e) => e.status === "available" && e.choices?.some((c) => c.label.startsWith("Accept"))), "G: the journal lists the 3 as new leads with Accept / Decline");
// accept the hunt from the journal
ok(V.villageJournalAction(hero, `village:accept:${hunt.id}`) && hunt.status === "active" && hunt.deadlineDay === Math.floor(state.cycleTick / GAME_DAY_TICKS) + REQUEST_DAYS.hunt, "G: accepted from the journal: active, deadline set");
ok(!V.villageMarksFor(0).includes(rq[1].id), "G: no \"!\" once accepted");
j = journalSnapshot(hero).entries.filter((e) => e.id === `village:${hunt.id}`);
ok(j[0]?.status === "active" && /0\/3 killed/.test(j[0].progress ?? "") && j[0].marker?.x === TCX, `G: journal progress "${j[0]?.progress}", marker on the Town Center`);
const goldBefore = state.stock.gold;
for (let i = 0; i < 2; i++) V.noteVillageKill(wolfAt(TCX + 12, TCY), "p:" + hero.id);
ok(hunt.kills === 2 && V.villageRequests.includes(hunt), "G: 2 of 3 kills: still open");
V.noteVillageKill(wolfAt(TCX + 50 > W ? 2 : TCX + 50, 2), "p:" + hero.id);
ok(hunt.kills === 2, "G: a kill far from the Town Center does not count");
const opBefore = op(rq[1]);
V.noteVillageKill(wolfAt(TCX + 12, TCY + 1), "p:" + hero.id);
ok(!V.villageRequests.includes(hunt), "G: the third kill completes the hunt");
const huntReward = hunt.reward === "gold" ? state.stock.gold === goldBefore + hunt.gold : hunt.reward === "goods" ? state.stock[hunt.rewardGood!] >= hunt.rewardQty! : (lifeOf(hero).skills[hunt.skill!] ?? 0) >= VILLAGE.SKILL_REWARD_XP;
ok(huntReward, `G: reward paid (${V.rewardText(hunt)})`);
ok(op(rq[1]) - opBefore === VILLAGE.REQUEST_DONE_OPINION + VILLAGE.REQUEST_DONE_BRAVE_BONUS, `G: a brave asker +${op(rq[1]) - opBefore} for a finished hunt`);
ok(journalSnapshot(hero).entries.some((e) => e.id === `village-done:${hunt.id}` && e.status === "complete"), "G: the finished request is in the journal's completed list");
// fetch: deliver from pack then stores
V.acceptRequest(fetch);
Object.assign(fetch, { good: "grain", qty: 8, from: "stock", label: "grain" });
(lifeOf(hero).pack as Record<string, number>).grain = 1;
state.stock.grain = 0;
ok(V.deliverRequest(hero, fetch).startsWith("You need") && V.villageRequests.includes(fetch) && lifeOf(hero).pack.grain === 1, "G: fetch without enough goods is refused, nothing taken");
state.stock.grain = 12;
ok(V.deliverRequest(hero, fetch) === "" && lifeOf(hero).pack.grain === 0 && state.stock.grain === 5 + (fetch.reward === "goods" && fetch.rewardGood === "grain" ? fetch.rewardQty! : 0) && !V.villageRequests.includes(fetch), "G: fetch handed over: 1 from the pack, 7 from the stores; done");
// fetch of a crafted item (bread in the stores)
const fb = V.postVillageRequest(0, rq[0].id, "fetch") as V.VillageRequest;
Object.assign(fb, { good: "bread", qty: 3, from: "item", label: "bread" });
V.acceptRequest(fb);
ok(V.deliverRequest(hero, fb).startsWith("You need"), "G: bread fetch without bread is refused");
addItem("bread", 4);
ok(V.deliverRequest(hero, fb) === "" && itemCount("bread") === 1, "G: bread handed over from the stores (4 -> 1)");
// decline
const declineOp = op(rq[2]);
V.villageJournalAction(hero, `village:decline:${third.id}`);
ok(!V.villageRequests.includes(third) && op(rq[2]) - declineOp === VILLAGE.REQUEST_DECLINE_OPINION, `G: declining politely costs ${VILLAGE.REQUEST_DECLINE_OPINION}`);
// fail past the deadline, greedy fetch weight
const f2 = V.postVillageRequest(0, rq[3].id, "fetch") as V.VillageRequest;
V.acceptRequest(f2);
const failOp = op(rq[3]);
state.cycleTick += (REQUEST_DAYS.fetch + 1) * GAME_DAY_TICKS;
tickSecond();
ok(!V.villageRequests.includes(f2) && op(rq[3]) - failOp === Math.round(VILLAGE.REQUEST_FAIL_OPINION * VILLAGE.GREEDY_FETCH_FAIL_MULT), `G: a fetch past its deadline fails: greedy ${op(rq[3]) - failOp}`);
ok(VILLAGE.REQUEST_DECLINE_OPINION > Math.round(VILLAGE.REQUEST_FAIL_OPINION), "G: declining costs less than accepting and failing");
// ignored offer
const ig = V.postVillageRequest(0, rq[4].id, "hunt") as V.VillageRequest;
const igOp = op(rq[4]);
state.cycleTick += VILLAGE.REQUEST_OFFER_DAYS * GAME_DAY_TICKS;
tickSecond();
ok(!V.villageRequests.includes(ig) && op(rq[4]) - igOp === VILLAGE.REQUEST_IGNORE_OPINION, `G: an offer left unanswered for ${VILLAGE.REQUEST_OFFER_DAYS} days is ignored: ${op(rq[4]) - igOp}`);
// give up
const gu = V.postVillageRequest(0, rq[0].id, "hunt") as V.VillageRequest;
V.acceptRequest(gu);
const guOp = op(rq[0]);
V.villageJournalAction(hero, `village:abandon:${gu.id}`);
ok(!V.villageRequests.includes(gu) && op(rq[0]) - guOp === VILLAGE.REQUEST_GIVE_UP_OPINION, `G: giving up: ${op(rq[0]) - guOp}`);
// repair: only when their home is damaged; mended = done
const rhx = TCX + 10, rhy = TCY + 6;
setTile(rhy * W + rhx, T.House);
const rp = rq[2];
rp.person!.homeX = rhx; rp.person!.homeY = rhy;
ok(V.postVillageRequest(0, rp.id, "repair") === "No such request is possible", "G: no repair request for an undamaged house");
const max = structureHp(rhx, rhy)!.max;
buildingHp.set(`${rhx},${rhy}`, max / 2);
const rep = V.postVillageRequest(0, rp.id, "repair") as V.VillageRequest;
ok(typeof rep === "object" && rep.tx === rhx && rep.ty === rhy, "G: a damaged home gives a repair request, marker on the house");
V.acceptRequest(rep);
tickSecond();
ok(V.villageRequests.includes(rep), "G: still damaged: open");
buildingHp.delete(`${rhx},${rhy}`);
tickSecond();
ok(!V.villageRequests.includes(rep), "G: mended to full: done");
// clearCamp: a camp in range
hearths.set("camp-1", { siteId: "camp-1", siteKind: "encampment", x: TCX + 20, y: TCY, hp: 10, maxHp: 10, destroyed: false, faction: "bandit", garrison: 3 } as any);
const cc = V.postVillageRequest(0, rq[3].id, "clearCamp") as V.VillageRequest;
ok(typeof cc === "object" && cc.targetId === "camp-1" && cc.tx === TCX + 20, "G: a camp within range gives a clearCamp request");
V.acceptRequest(cc);
hearths.get("camp-1")!.destroyed = true;
tickSecond();
ok(!V.villageRequests.includes(cc), "G: the camp's hearth fell: done");
// dawn generation: chance + cap + cooldown
V.restoreVillage(undefined);
for (const c of rq) fresh(c);
V.villageDawn();
ok(V.villageRequests.length === 1, "G: one request posted at dawn (roll under the chance)");
V.setVillageRequestRoll(() => 0.99);
V.villageDawn();
ok(V.villageRequests.length === 1, "G: none when the roll fails");
V.setVillageRequestRoll(() => 0);
for (let i = 0; i < 6; i++) V.villageDawn();
ok(V.villageRequests.length === VILLAGE.REQUEST_MAX, `G: dawn posting stops at ${VILLAGE.REQUEST_MAX}`);
for (const c of rq) setOp(c, VILLAGE.REQUEST_MIN_OPINION - 1);
V.restoreVillage(undefined);
V.villageDawn();
ok(V.villageRequests.length === 0, "G: wary-to-resentful villagers ask nothing");
// the asker dies: dropped
for (const c of rq) setOp(c, 0);
const dr = V.postVillageRequest(0, rq[4].id, "hunt") as V.VillageRequest;
V.noteVillagerDeath(rq[4]); colonists.delete(rq[4].id);
ok(!V.villageRequests.includes(dr), "G: the asker's death drops the request");

// ---- H: talk + the real damageMob hook ----
freshWorld();
const tk = person(TCX, TCY + 2);
V.ensureNamedVillagers(); fresh(tk); setTrait(tk, "greedy");
const req = V.postVillageRequest(0, tk.id, "hunt") as V.VillageRequest;
hero.x = tk.x + TILE_SIZE; hero.y = tk.y;
const lastDialogue = () => sent.filter((m) => m.type === "dialogue" && m.dialogue).at(-1)?.dialogue;
startTalk(hero, { role: "folk", name: tk.person!.name, d: 1, colonist: tk });
let d = lastDialogue();
ok(d && d.text.includes(tk.person!.name) && /greedy/.test(d.text) && /neutral/.test(d.text), `H: a named villager greets with trait and mood: "${d?.text.slice(0, 80)}"`);
const labels = d.choices.map((c: any) => c.label);
ok(labels.some((l: string) => l.includes("troubling")) && labels.some((l: string) => l.startsWith("Give a gift")), `H: choices: ${labels.join(" | ")}`);
handleDialogueChoice(hero, labels.findIndex((l: string) => l.includes("troubling")));
d = lastDialogue();
ok(/Kill 3/.test(d.text) && d.choices.some((c: any) => c.label === "I'll do it."), "H: the request is explained with accept / decline");
handleDialogueChoice(hero, d.choices.findIndex((c: any) => c.label === "I'll do it."));
ok(req.status === "active" && /count on you/.test(lastDialogue().text), "H: accepted in conversation");
ok(sent.some((m) => m.type === "adventureJournal" && m.journal.entries.some((e: any) => e.id === `village:${req.id}` && e.status === "active")), "H: the journal is sent with the active request");
handleDialogueChoice(hero, lastDialogue().choices.findIndex((c: any) => c.label === "Back."));
handleDialogueChoice(hero, lastDialogue().choices.findIndex((c: any) => c.label.startsWith("Give a gift")));
d = lastDialogue();
handleDialogueChoice(hero, d.choices.findIndex((c: any) => c.label === "Give 10 gold."));
ok(op(tk) === 12 && /opinion \+12/.test(lastDialogue().text), `H: a gold gift in conversation: "${lastDialogue().text}"`);
setOp(tk, -70);
startTalk(hero, { role: "folk", name: tk.person!.name, d: 1, colonist: tk });
d = lastDialogue();
ok(/turns away/.test(d.text) && d.choices.length === 2 && d.choices[0].label.startsWith("Give a gift"), "H: a resentful villager turns away (only a gift or farewell)");
setOp(tk, 0);
const real = wolfAt(TCX + 1, TCY + 2);
real.targetType = "colonist"; real.targetId = tk.id; real.hp = 1;
damageMob(real, 1000, "p:" + hero.id);
ok(!mobs.has(real.id) && op(tk) === VILLAGE.RESCUE_OPINION && req.kills === 1, "H: the real damageMob kill rescues them and counts for the hunt");

// ---- I: save / load ----
const saved = JSON.parse(JSON.stringify({ v: V.villageForSave(), c: tk }));
V.restoreVillage(undefined);
ok(V.villageRequests.length === 0, "I: a save without `village` loads empty");
V.restoreVillage(saved.v);
ok(V.villageRequests.length === 1 && V.villageRequests[0].id === req.id && V.villageRequests[0].kills === 1 && V.villageRequests[0].status === "active", "I: requests round-trip");
ok(saved.c.person.village.trait === "greedy" && saved.c.person.village.opinion === VILLAGE.RESCUE_OPINION && saved.c.person.village.reasons.length === tk.person!.village!.reasons.length, "I: Person.village round-trips with the colonist");
const noVillage = { ...saved.c.person }; delete noVillage.village;
const bare = person(TCX + 5, TCY + 5); bare.person = noVillage;
ok(V.villagerView(bare) === undefined && V.villageTalkOpening(bare) === null, "I: a person without `village` is simply not named yet");
const post = V.postVillageRequest(0, tk.id, "hunt");
ok(post === "Nobody to ask", "I: after load, one request per villager still holds");
ok(V.villageForSave().nextId > req.id, "I: the id counter round-trips");

// ---- R: relationships ----
freshWorld();
hero.x = 2 * TILE_SIZE; hero.y = 2 * TILE_SIZE;
const postX = TCX + 5, postY = TCY + 5;
setTile(postY * W + postX, T.LumberjackPost);
const mate = (x: number, y: number, trait: (typeof VILLAGER_TRAITS)[number]) => {
  const c = person(x, y, "lumberjack"); c.postX = postX; c.postY = postY; c.person!.homeX = -1;
  V.ensureNamedVillagers(); fresh(c); setTrait(c, trait); return c;
};
const b1 = mate(TCX + 5, TCY + 6, "brave"), b2 = mate(TCX + 6, TCY + 6, "brave");
const gr1 = mate(TCX - 10, TCY - 10, "greedy"), gr2 = mate(TCX - 9, TCY - 10, "greedy");
gr1.postX = gr2.postX = TCX - 10; gr1.postY = gr2.postY = TCY - 11;
const stranger = mate(TCX + 20, TCY - 20, "devout"); stranger.kind = "villager";
let hours = 0;
const passHour = () => { for (let i = 0; i < VILLAGE.RELATION_PASS_SECONDS; i++) tickSecond(); hours++; };
while (!V.friendsOf(b1).includes(b2) && hours < 48) passHour();
ok(V.friendsOf(b1).includes(b2) && V.friendsOf(b2).includes(b1), `R: two brave woodcutters at one post become friends after ${hours} game hours`);
ok(V.bondOf(b1, stranger.id) === 0, "R: someone far away with no shared home or work: no bond");
while (!V.rivalsOf(gr1).includes(gr2) && hours < 200) passHour();
ok(V.rivalsOf(gr1).includes(gr2), `R: two greedy workers at one post drift into rivals (${hours} game hours, bond ${V.bondOf(gr1, gr2.id).toFixed(1)})`);
// events: fought side by side; a job taken
const s1 = person(TCX + 15, TCY, "militia"), s2 = person(TCX + 16, TCY, "militia"), civ = person(TCX + 15, TCY + 1);
V.ensureNamedVillagers(); for (const c of [s1, s2, civ]) fresh(c);
V.noteVillageKill(wolfAt(TCX + 15, TCY + 2), "c:" + s1.id);
ok(V.bondOf(s1, s2.id) === VILLAGE.BOND_SIDE_BY_SIDE && V.bondOf(s2, s1.id) === VILLAGE.BOND_SIDE_BY_SIDE && V.bondOf(s1, civ.id) === 0, `R: fought side by side: +${VILLAGE.BOND_SIDE_BY_SIDE} both ways (a civilian nearby who did not fight: none)`);
V.noteJobTaken(civ.id, stranger.id); V.noteJobTaken(civ.id, stranger.id);
ok(V.rivalsOf(civ).includes(stranger) && V.bondOf(stranger, civ.id) === 2 * VILLAGE.BOND_JOB_RIVAL, "R: a job taken (twice) makes rivals");
// caps: a crowd sharing one home
const crowd: Colonist[] = [];
for (let i = 0; i < 20; i++) { const c = person(TCX - 20 + (i % 5), TCY + 10 + Math.floor(i / 5)); crowd.push(c); }
V.ensureNamedVillagers();
for (const c of crowd) { fresh(c); setTrait(c, "devout"); c.person!.homeX = TCX - 20; c.person!.homeY = TCY + 10; }
for (let h = 0; h < 30; h++) passHour();
const maxBonds = Math.max(...crowd.map((c) => c.person!.village!.bonds?.length ?? 0));
const maxFriends = Math.max(...crowd.map((c) => V.friendsOf(c).length));
ok(maxBonds <= VILLAGE.BOND_SLOTS && maxFriends === VILLAGE.FRIENDS_MAX && crowd.every((c) => V.rivalsOf(c).length <= VILLAGE.RIVALS_MAX), `R: caps hold in a crowd of 20 under one roof: at most ${maxBonds} bonds, ${maxFriends} friends`);
ok(V.friendsHappiness(0) > 0 && V.friendsHappiness(0) <= VILLAGE.FRIENDS_HAPPY_MAX, `R: friends nearby lift colony happiness (+${V.friendsHappiness(0).toFixed(2)} of ${VILLAGE.FRIENDS_HAPPY_MAX})`);
// grief for a friend
hero.x = 2 * TILE_SIZE; hero.y = 2 * TILE_SIZE;
const fr = V.friendsOf(b1)[0];
b1.person!.village!.opinion = 0;
V.noteVillagerDeath(fr); colonists.delete(fr.id);
ok(op(b1) === VILLAGE.FRIEND_DEATH_OPINION && (b1.person!.village!.mourningUntil ?? -1) >= Math.floor(state.cycleTick / GAME_DAY_TICKS), `R: grief for a dead friend (${op(b1)}, mourning)`);
ok(!V.friendsOf(b1).includes(fr), "R: the dead are no longer listed as friends");
V.villageDawn();
ok(!(b1.person!.village!.bonds ?? []).some((b) => b[0] === fr.id), "R: dawn prunes bonds to the dead");
const bBefore = V.bondOf(s1, s2.id);
V.villageDawn();
ok(V.bondOf(s1, s2.id) === bBefore - VILLAGE.BOND_DECAY_PER_DAY, "R: unattended bonds fade a little each dawn");
// person card
const pc = V.personCard(0, crowd[0].id)!;
crowd[1].person!.parents = [crowd[0].id];
const pc2 = V.personCard(0, crowd[0].id)!;
ok(pc.village!.friends!.length === VILLAGE.FRIENDS_MAX && pc2.village!.family!.some((f) => f.id === crowd[1].id && f.rel === "child"), `R: the card lists friends (${pc.village!.friends!.map((f) => f.name).join(", ")}) and family (${pc2.village!.family!.map((f) => f.name + " " + f.rel).join(", ")})`);
// a friend named in a request
V.restoreVillage(undefined);
const asker = crowd[2];
const rqf = V.postVillageRequest(0, asker.id, "hunt") as V.VillageRequest;
ok(rqf.friendName === V.friendsOf(asker)[0].person!.name && V.villageJournalEntries(hero).some((e) => e.text.includes(rqf.friendName!)), `R: the request names a friend: "${V.villageJournalEntries(hero)[0].text}"`);
// save / load of bonds
const savedBonds = JSON.parse(JSON.stringify(crowd[0].person!.village!.bonds));
ok(savedBonds.length === crowd[0].person!.village!.bonds!.length && savedBonds[0][0] === crowd[0].person!.village!.bonds![0][0], "R: bonds round-trip through JSON (saved with the colonist)");

// ---- P: performance with a big colony ----
freshWorld();
hero.x = 2 * TILE_SIZE; hero.y = 2 * TILE_SIZE;
const big: Colonist[] = [];
for (let i = 0; i < 200; i++) {
  const x = 10 + (i % 20) * 3, y = 5 + Math.floor(i / 20) * 5;
  const c = person(x, y, i % 3 === 0 ? "villager" : "lumberjack");
  c.postX = 10 + Math.floor((i % 20) / 4) * 12; c.postY = 5 + Math.floor(i / 40) * 10;
  c.person!.homeX = 10 + Math.floor(i / 4) % 20 * 3; c.person!.homeY = 5 + Math.floor(i / 80) * 5;
  big.push(c);
}
V.ensureNamedVillagers();
const times: number[] = [];
const t0 = performance.now();
for (let s2i = 0; s2i < VILLAGE.RELATION_PASS_SECONDS * 48; s2i++) {
  const a0 = performance.now();
  tickSecond();
  times.push(performance.now() - a0);
}
const total = performance.now() - t0;
times.sort((a, b) => a - b);
const avg = times.reduce((a, b) => a + b, 0) / times.length, p95 = times[Math.floor(times.length * 0.95)];
const bondsMax = Math.max(...big.map((c) => c.person!.village!.bonds?.length ?? 0));
const friendsN = big.filter((c) => V.friendsOf(c).length > 0).length;
console.log(`P: 200 villagers, ${times.length} village seconds (48 game hours): avg ${avg.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, max ${times.at(-1)!.toFixed(3)} ms per second (${total.toFixed(0)} ms total); ${friendsN} have friends; at most ${bondsMax} bonds each`);
ok(avg < 5 && p95 < 10, `P: the village second costs ${avg.toFixed(3)} ms on average with 200 villagers (budget 5 ms; once a second, not per tick)`);
ok(friendsN > 100 && bondsMax <= VILLAGE.BOND_SLOTS, `P: friendships form (${friendsN} of 200 have friends) and memory stays compact: at most ${bondsMax} bonds per villager`);
ok(JSON.stringify(big.map((c) => c.person!.village)).length / 200 < 600, `P: about ${Math.round(JSON.stringify(big.map((c) => c.person!.village)).length / 200)} bytes of saved village data per villager`);

console.log(`\n${passed} checks passed`);
process.exit(0);
