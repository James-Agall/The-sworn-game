// crusade.ts (Q7.11): "The Crusade's call", the first quest line out of James's novel. The Church's envoy asks the town for
// people and a tithe; they go over the sea to the First Wound; a letter comes; the ones who live come home with a relic;
// and something of the Abyss follows its light. Told through what is there: three cases at the hero's own court
// (court.ts), the crier and the tidings (so villagers talk of it), the journal, the hero's relics and the Hungers' marks.
// One line per clan, once a game. State: clan progress `crusade` (saved with it; the travellers whole, as they left).
// Kept out, as LORE-PACK.md says: Book One's people and plot, the pact secrets, whose war it truly is.
import { HungerMark, TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import type { Colonist, Mob } from "./types.js";
import { colonists, foundingDay, mobs, players, sites, state } from "./state.js";
import { GAME_DAY_TICKS } from "./constants.js";
import { clanById, forEachClan, townCentersOfClan, withClan } from "./clans.js";
import { gameDay } from "./today.js";
import { CRUSADE, type CrusadeState, crusadeOf as of, list, travellers as lines } from "./crusadeView.js";
import { dayDice } from "./directorPlan.js";
import { addCases, clanMood, disputeOf, postDispute, type Dispute } from "./court.js";
import { addTiding, endTiding } from "./tidings.js";
import { chronicle } from "./chronicle.js";
import { crierAnnounce } from "./crier.js";
import { addOpinion, familyLinks, friendsOf, hash, namedVillagers, noteVillagerDeath } from "./village.js";
import { noteLife } from "./lifeEvents.js";
import { grantRelic, heroProfileOf } from "./heroes.js";
import { gainRelation, standingTown } from "./diplomacy.js";
import { applyHungerMark } from "./mobs.js";
import { createRaidMob } from "./raids.js";
import { findAdjacentWalkable, isWalkableTile } from "./pathfinding.js";
import { queueRespawn } from "./colonists.js";
import { isSoldierKind } from "./unitKinds.js";
import { leaveOrderGroup } from "./orders.js";
import { releaseResourceReservation } from "./economy.js";
import { unassignWorker } from "./work.js";

const hallOf = (clan: number) => townCentersOfClan(clan)[0];

// Tells it once: the crier's news (villagers speak of it), the tidings, the world log.
function tell(clan: number, key: string, text: string) {
  const tc = hallOf(clan);
  crierAnnounce(clan, "ruling", text, { key: `crusade:${key}`, ...(tc ? { at: { x: tc.x, y: tc.y } } : {}) });
  if (tc) addTiding(clan, "news", `crusade:${key}`, `${text}.`, tc);
  chronicle("village", `${text}.`, tc);
}

// Those who could go: grown, no hero, not on call, not the only ones of their trade if there are others.
const willing = (c: Colonist) => c.kind !== "hero" && !c.callUp && !c.creativeSpawned && !!c.person?.village && !c.person.child;
const zeal = (c: Colonist) => { const t = c.person!.village!.trait; return t === "devout" ? 0 : t === "brave" ? 1 : c.kind === "villager" ? 2 : 3; };

function depart(clan: number, who: Colonist[], way: CrusadeState["way"]) {
  const c = of(clan)!;
  for (const w of who) {
    // A worker gives up the post first: another may take it, and they come home free for any work.
    if (!isSoldierKind(w.kind) && w.kind !== "villager") withClan(clanById(clan), () => unassignWorker(clan, w.id));
    const m = colonists.get(w.id) ?? w;
    withClan(clanById(clan), () => {
      leaveOrderGroup(m.id);
      releaseResourceReservation(m);
      colonists.delete(m.id);
    });
    c.men.push({ ...structuredClone(m), path: [], state: "idle" } as Colonist);
    c.names.push(m.person!.name);
  }
  Object.assign(c, { stage: "gone", day: gameDay(), way });
}
function kinAtHome(clan: number, c: CrusadeState): Colonist | undefined {
  const men = new Set(c.men.map((m) => m.id));
  const people = namedVillagers(clan).filter((p) => !p.person!.child);
  return people.find((p) => familyLinks(p).some((l) => men.has(l.id)) || c.men.some((m) => familyLinks(m).some((l) => l.id === p.id)))
    ?? people.find((p) => friendsOf(p).some((f) => men.has(f.id))) ?? people.find((p) => p.person!.village!.trait === "devout") ?? people[0];
}
const against = (people: Colonist[], a: Colonist, salt: string) => {
  const rest = people.filter((p) => p.id !== a.id), tight = rest.filter((p) => p.person!.village!.trait === "greedy");
  return (tight.length ? tight : rest)[hash(salt) % (tight.length || rest.length)];
};
const s = (d: Dispute, k: string) => String(d.data[k] ?? "");

addCases([
  {
    kind: "crusadeCall", asked: true, title: () => "The Crusade's call",
    bind(_clan, people, salt) {
      const can = people.filter(willing).sort((x, y) => zeal(x) - zeal(y) || (x.id < y.id ? -1 : 1));
      if (can.length < 4) return null;
      const a = can[0], b = against(people, a, salt);
      return { a, b, data: { with: list(can.slice(1, 3).map((c) => c.person!.name)), ids: can.slice(0, 3).map((c) => c.id).join(",") } };
    },
    ask: (d) => `${CRUSADE.ENVOY} has come from the abbey with the tithe-book under his arm. The line at the First Wound is thin, and every town is asked for people and a tithe to go with the convoys from the Saltway Coast. ${d.aName} wants to go. ${d.bName} says we have our own dead to bury first.`,
    pleas: () => ["The First Wound is held by people no better than me. I ask leave to go and stand there.", "It is a war with no end, over the sea. We have our own dead to bury first."],
    rulings: (d) => [
      { id: "sent", label: `Send three (${d.aName}, ${s(d, "with")}) and 30 gold.`, a: 10, b: -8, church: true, goods: { gold: -30 }, rep: { harsh: 4, generous: 4 }, note: "three people gone for eleven days or so, and perhaps for good; the Church remembers it", cry: `three of us go to the Hallowlands with the Church's convoy`,
        act: (q) => goWith(q.clan, s(q, "ids").split(","), "sent") },
      { id: "one", label: `${d.aName} may go, with 20 grain for the convoy.`, a: 8, b: -2, church: true, goods: { grain: -20 }, rep: { fair: 6 }, note: "one gone for eleven days or so, and perhaps for good", cry: `${d.aName} goes to the Hallowlands with our leave and our bread`,
        act: (q) => goWith(q.clan, [q.a], "one") },
      { id: "refused", label: "The town pays nothing and nobody goes.", a: -10, b: 8, firm: true, rep: { harsh: 6 }, note: `the devout will not like it, and ${d.aName} may go without your leave`, cry: `the Church's envoy goes home with an empty book`, act: (q) => refuse(q) },
    ],
  },
  {
    kind: "crusadeLetter", asked: true, title: () => "A letter from the Hallowlands",
    bind(clan, people, salt) {
      const c = of(clan), a = c && kinAtHome(clan, c);
      if (!a || people.length < 2) return null;
      return { a, b: against(people, a, salt), data: { from: c.names[0], who: list(c.names), many: c.names.length > 1 ? 1 : 0 } };
    },
    ask: (d) => `A letter has come up the convoy road, in ${s(d, "from")}'s hand. "We hold a length of wall in sight of the First Wound. At dusk the horns call the Vigil and we stand until dawn, and nobody sings about that part. The nights are cold, the oil for the blades is low, and the convoys come late." ${d.aName} asks you to send something. ${d.bName} asks who will send something to us.`,
    pleas: (d) => [`${s(d, "from")} wrote with cold hands. I ask that we send something, whatever we can.`, "The Crusade eats all it is given. Who will send something to us?"],
    rulings: (d) => [
      { id: "stores", label: "Send warm things and food (3 clothes, 15 grain).", a: 8, b: -4, goods: { clothes: -3, grain: -15 }, rep: { generous: 8 }, note: "they are likelier to live", cry: `a chest of warm things goes to ${s(d, "who")}`, act: (q) => answer(q.clan, "stores") },
      { id: "blessing", label: "Send silver to the abbey, for oil and prayers (20 gold).", a: 6, b: -2, church: true, goods: { gold: -20 }, rep: { generous: 4, fair: 2 }, note: "a little likelier to live, and the Church will bless what they bring home", cry: `the abbey will say the watch for ${s(d, "who")}`, act: (q) => answer(q.clan, "blessing") },
      { id: "none", label: "Write back kindly. The stores are for those who are here.", a: -8, b: 6, rep: { fair: 4 }, cry: `a letter goes back over the sea, and nothing with it`, act: (q) => answer(q.clan, "none") },
    ],
  },
  {
    kind: "crusadeRelic", asked: true, title: () => "What came home from the war",
    bind(clan, people, salt) {
      const c = of(clan), a = c && people.find((p) => c.names.includes(p.person!.name));
      return a && people.length > 1 ? { a, b: against(people, a, salt), data: { lost: list(c.dead ?? []) } } : null;
    },
    ask: (d) => `${d.aName} lays a small lead box before you, sealed with the Church's wax. "A dying Sworn put it in my hands. A saint's bone, he said, from before the kingdoms. It is warm. On the road home the dogs would not come near it, and at night there was something behind us that never quite showed." ${d.bName} wants it out of the town by dark.`,
    pleas: () => ["It was given into my hands at the First Wound. It should be where it does some good.", "Whatever was behind them on the road can smell that thing. Out of the town with it, by dark."],
    rulings: (d) => [
      { id: "hero", label: "You will carry it yourself.", a: 6, b: 2, firm: true, rep: { harsh: 2, fair: 2 }, note: "a relic for you; whatever follows it will come for it", cry: `the lord carries ${d.aName}'s relic`, act: (q) => keepRelic(q.clan, "hero") },
      { id: "hall", label: "It stays in the hall, for the whole town.", a: 8, b: -6, church: true, mood: 3, rep: { generous: 8 }, note: "the town takes heart; what follows it will come, and hate to be near it", cry: `a saint's bone lies in our hall, for all of us`, act: (q) => keepRelic(q.clan, "hall") },
      { id: "abbey", label: "Send it on to the abbey, with an escort.", a: -4, b: 8, church: true, rep: { fair: 6 }, note: "other towns think better of you; what follows it goes after it", cry: `the relic goes on to the abbey`, act: (q) => keepRelic(q.clan, "abbey") },
    ],
  },
]);

function goWith(clan: number, ids: string[], way: CrusadeState["way"]) {
  const who = ids.map((id) => colonists.get(id)).filter((c): c is Colonist => !!c && c.hp > 0 && willing(c));
  depart(clan, who, way);
  const c = of(clan)!;
  tell(clan, "gone", `${lines(c).who} ${lines(c).many ? "have" : "has"} gone over the sea to the Crusade`);
}
function refuse(q: Dispute) {
  const a = colonists.get(q.a);
  for (const v of namedVillagers(q.clan)) if (v.person!.village!.trait === "devout" && v.id !== q.a) addOpinion(v, -6, "you turned the Church's envoy away", true);
  if (!a) return void (of(q.clan)!.stage = "done");
  depart(q.clan, [a], "refused");
  tell(q.clan, "gone", `${a.person!.name} left by night to follow the Church's envoy, without the lord's leave`);
}
function answer(clan: number, help: NonNullable<CrusadeState["help"]>) {
  Object.assign(of(clan)!, { stage: "answered", day: gameDay(), help });
}
function keepRelic(clan: number, where: NonNullable<CrusadeState["relic"]>) {
  const c = of(clan)!;
  Object.assign(c, { relic: where, stage: where === "abbey" ? "done" : "followed", day: gameDay() });
  if (where === "hero") for (const p of players.values()) if ((p.clan ?? 0) === clan) { grantRelic(heroProfileOf(p), "the Crusade"); break; }
  if (where === "abbey") {
    for (const t of sites.values()) if (standingTown(t)) gainRelation(clan, t, 6, "quest");
    tell(clan, "done", "The relic is at the abbey, and the dogs sleep again");
  }
}

// Does the traveller live? Better with help from home; the seeded roll is the same however often it is asked.
export function survives(clan: number, c: CrusadeState, i: number): boolean {
  if (i === 0) return true; // one always comes home to tell it
  return dayDice(foundingDay() + 7, 40 + clan * 10 + i) < 0.4 + (c.help === "stores" ? 0.35 : c.help === "blessing" ? 0.2 : 0);
}
function comeHome(clan: number) {
  const c = of(clan)!, tc = hallOf(clan)!, dead: string[] = [];
  // The one who tells it is not always the one who wanted to go.
  const first = c.men.length ? hash(`crusade:${clan}:${c.names.join()}`) % c.men.length : 0;
  const men = [...c.men.slice(first), ...c.men.slice(0, first)];
  const alive = men.filter((_, i) => survives(clan, c, i)), at = findAdjacentWalkable(tc.x, tc.y) ?? tc;
  withClan(clanById(clan), () => {
    for (const m of alive) {
      Object.assign(m, { x: (at.x + 0.5) * TILE_SIZE, y: (at.y + 0.5) * TILE_SIZE, path: [], state: "idle", hp: Math.max(1, Math.round(m.hp * 0.6)) });
      colonists.set(m.id, m);
      noteLife(m, "crusade", alive.length < men.length ? "and not all of us came home" : "and lived");
    }
    for (const m of men) {
      if (alive.includes(m)) continue;
      dead.push(m.person!.name);
      Object.assign(m, { x: (tc.x + 0.5) * TILE_SIZE, y: (tc.y + 0.5) * TILE_SIZE });
      noteVillagerDeath(m, "died in the Hallowlands");
      queueRespawn(m);
    }
  });
  Object.assign(c, { men: [], dead, stage: "home", day: gameDay() });
  const home = list(alive.map((m) => m.person!.name));
  tell(clan, "home", `${home} ${alive.length > 1 ? "have" : "has"} come home from the Hallowlands${dead.length ? `. ${list(dead)} did not` : ""}`);
  endTiding(clan, "crusade:gone", dead.length ? "Not all of them came home." : "They came home.");
}

// The thing that followed: an armoured orc or a troll with a Hunger's mark on it, alone, out of the dark. (The game's demons
// are its marked beasts.) A relic in the hall weakens it; the abbey's prayers too.
function follow(clan: number) {
  const c = of(clan)!, tc = hallOf(clan)!;
  for (let r = 16; r >= 8; r -= 2) for (let k = 0; k < 16; k++) {
    const a = ((k + (hash(`hunt:${clan}`) % 16)) * Math.PI) / 8, x = Math.round(tc.x + r * Math.cos(a)), y = Math.round(tc.y + r * Math.sin(a));
    if (x < 1 || y < 1 || x >= state.WORLD_TILES_X - 1 || y >= state.WORLD_TILES_Y - 1 || !isWalkableTile(x, y)) continue;
    const m: Mob = createRaidMob(people(clan) >= 20 ? "troll" : "armoredOrc", { x, y }, `crusade:${clan}`, false);
    applyHungerMark(m, HungerMark.Morvain);
    const weak = (c.relic === "hall" ? 0.7 : 1) * (c.help === "blessing" ? 0.85 : 1);
    m.maxHp = m.hp = Math.max(1, Math.round(m.hp * weak));
    Object.assign(m, { passive: false, raidClan: clan });
    mobs.set(m.id, m);
    c.hunter = m.id;
    tell(clan, "hunt", "Something has come out of the dark after the relic, with a Hunger's mark burning on it");
    return;
  }
  finish(clan, false);
}
const people = (clan: number) => namedVillagers(clan).length;
function finish(clan: number, slain: boolean) {
  const c = of(clan)!;
  c.stage = "done";
  c.day = gameDay();
  delete c.hunter;
  if (slain) {
    withClan(clanById(clan), () => void (state.stock.gold += CRUSADE.HUNT_REWARD));
    for (const v of namedVillagers(clan)) addOpinion(v, v.person!.village!.trait === "devout" ? 6 : 3, "the thing that followed the relic is dead", true);
    clanMood(clan, 2);
    tell(clan, "done", `The beast that followed the relic is dead, and the Church sends ${CRUSADE.HUNT_REWARD} gold and its thanks`);
  } else {
    clanMood(clan, -2);
    tell(clan, "done", "The thing in the dark went as it came, and nobody slept");
  }
  endTiding(clan, "crusade:hunt", slain ? "It is dead." : "It went away with the dawn.");
}

// Once a second (sim.ts).
export function updateCrusade() {
  if (state.cycleTick % TICK_RATE !== 0 || state.creative) return;
  const day = gameDay();
  forEachClan((clan) => {
    const id = clan.id, c = clan.progress.crusade;
    if (!hallOf(id) || ![...players.values()].some((p) => (p.clan ?? 0) === id)) return;
    const waiting = disputeOf(id);
    if (!c) {
      if (day - foundingDay() < CRUSADE.DAY || waiting || people(id) < CRUSADE.PEOPLE) return;
      if (typeof postDispute(id, "crusadeCall") !== "string") clan.progress.crusade = { stage: "called", day, way: "refused", men: [], names: [] };
      return;
    }
    const hears = waiting?.kind.startsWith("crusade") ?? false;
    if (c.stage === "called" && !hears) {
      // Unheard: the envoy goes home; as good as a refusal, but nobody left.
      c.stage = "done"; c.day = day;
      tell(id, "done", "The Church's envoy waited for an answer, had none, and went home");
    } else if (c.stage === "gone" && day - c.day >= CRUSADE.LETTER_AFTER && !waiting) {
      if (typeof postDispute(id, "crusadeLetter") !== "string") { c.stage = "letter"; c.day = day; } else answer(id, "none");
    } else if (c.stage === "letter" && !hears) answer(id, "none");
    else if (c.stage === "answered" && day - c.day >= CRUSADE.HOME_AFTER) comeHome(id);
    else if (c.stage === "home" && !waiting) {
      // (Its case waits for another to be heard; the box is not left lying about for ever.)
      if (day - c.day > 6 || typeof postDispute(id, "crusadeRelic") === "string") keepRelic(id, "abbey");
    } else if (c.stage === "followed") {
      const hunter = c.hunter ? mobs.get(c.hunter) : undefined;
      if (!c.hunter) { if (day - c.day >= CRUSADE.HUNT_AFTER && (state.cycleTick % GAME_DAY_TICKS) / GAME_DAY_TICKS >= CRUSADE.HUNT_HOUR) follow(id); }
      else if (!hunter || hunter.hp <= 0) finish(id, true);
      else if (day - c.day > CRUSADE.HUNT_AFTER) { mobs.delete(hunter.id); finish(id, false); }
    }
  });
}
