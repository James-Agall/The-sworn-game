// What a talk can bring about (server/src/talkDeals.ts) and village troubles as news (server/src/townNews.ts), model off,
// on the made-up village of the multi-turn test.
import assert from "node:assert/strict";
import { TICK_RATE, TileType, TILE_SIZE } from "@colony/shared/protocol";
import { VILLAGE } from "@colony/shared/village";
import { winterNow } from "./src/today.js";
import { colonists, mobs, sites, state } from "./src/state.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import type { Player, SiteState } from "./src/types.js";
import { converse, resetThreads, settlePromise, understand } from "./src/conversation.js";
import { prowlPacks, restoreProwlers, prowlersForSave, spawnProwlPack, updateProwlers } from "./src/prowlers.js";
import { PROMISE_DAYS, SPREAD_TICKS, openTidings, promisesDue, restoreTidings, tidingJournalEntries, tidingsForSave, tidingsKnownBy } from "./src/tidings.js";
import { TALK_CAP, askToStay, creditTalk, isLeaving, leadFrom, takeJob } from "./src/talkDeals.js";
import { townNewsDawn } from "./src/townNews.js";
import { acceptRequest, bondOf, villageRequests, villageTalkChoices as talkChoices } from "./src/village.js";
import { lifeOf } from "./src/herolife.js";
import { DAYS_PER_SEASON, WINTER } from "@colony/shared/calendar";
import { jobPlacesFor } from "./src/work.js";

import { makeVillage } from "./talk-multi-lib.mjs";

const village = makeVillage();
const get = (n: string) => village.get(n)!;
const edda = get("Edda"), bram = get("Bram"), oswin = get("Oswin"), mabel = get("Mabel"), hew = get("Hew");
const hero = { id: "hero", profileKey: "hero", clan: 0, x: 12 * TILE_SIZE, y: 20 * TILE_SIZE } as unknown as Player;
const say = (c: typeof edda, text: string) => converse(c, hero, text);
const nextDay = (n = 1) => { state.cycleTick += GAME_DAY_TICKS * n; };
const clean = () => { restoreTidings(); resetThreads(); };
const dawn = () => { townNewsDawn([0]); promisesDue(settlePromise); };
state.tiles[20 * 200 + 5] = TileType.TownCenter;
state.townCenters.push({ x: 5, y: 20, clan: 0 } as never);
for (const c of village.values()) { c.person!.homeX = c.x / TILE_SIZE | 0; c.person!.homeY = 20; c.clan = 0; }
state.stock.grain = state.stock.meat = state.stock.fruit = 500;
sites.clear(); clean();

// ---- a quiet village has no troubles ----
dawn();
assert.deepEqual(tidingsForSave().tidings.filter((t) => t.kind !== "quarrel").map((t) => t.kind), []);
console.log("PASS nothing is wrong when nothing is wrong");

// ---- food: opened, told, promised, kept ----
clean();
for (const c of village.values()) c.person!.village!.bonds = undefined;
state.stock.grain = state.stock.meat = state.stock.fruit = 0;
nextDay(); dawn();
const food = openTidings(0, "food")[0];
assert.ok(food, "hunger is news"); assert.match(food.what, /less than a day/);
nextDay(); dawn();
assert.equal(openTidings(0, "food").length, 1, "one piece of news while it lasts");
let r = say(hew, "What's on your mind?");
assert.match(r.line, /Food is short/);
assert.match(r.note ?? "", /opinion \+1/, "listening counts, and the player is told");
assert.ok(r.suggest.includes("I'll deal with it."), r.suggest.join());
assert.match(say(hew, "Why does it matter?").line, /Hungry people cannot work/);
assert.match(say(hew, "I'll deal with it.").line, /do I have your word/);
say(hew, "You have my word.");
assert.equal(food.promise?.hero, "hero");
assert.match(tidingJournalEntries(hero)[0].objective, /^You gave your word: fill the stores.*\(3 days left\)$/);
state.stock.grain = 500;
nextDay(); let before = hew.person!.village!.opinion; dawn();
assert.equal(food.promise?.settled, "kept"); assert.ok(food.ended);
assert.ok(hew.person!.village!.opinion > before);
console.log("PASS hunger: told, promised, kept");

// ---- homes: a word broken at its own deadline ----
clean();
for (const c of [bram, hew]) c.person!.homeX = c.person!.homeY = -1;
nextDay(); dawn();
const homes = openTidings(0, "homes")[0];
assert.match(homes.what, /^Two of us have no home/);
say(oswin, "What's on your mind?"); say(oswin, "I'll deal with it."); say(oswin, "You have my word.");
assert.ok(homes.promise);
nextDay(PROMISE_DAYS.homes! - 1); dawn();
assert.equal(homes.promise!.settled, undefined, "still time");
nextDay(1); before = oswin.person!.village!.opinion; dawn();
assert.equal(homes.promise!.settled, "broken"); assert.ok(oswin.person!.village!.opinion < before);
for (const c of [bram, hew]) { c.person!.homeX = c.x / TILE_SIZE | 0; c.person!.homeY = 20; }
nextDay(); dawn();
assert.ok(homes.ended);
console.log("PASS homes: a broken word");

// ---- cold: spring ends it, and the word given on it counts neither way ----
clean();
const day = Math.floor(state.cycleTick / GAME_DAY_TICKS);
state.calendarOffset = DAYS_PER_SEASON * (WINTER + 1) * 4 - (day % (DAYS_PER_SEASON * 4)) - DAYS_PER_SEASON * 3 * WINTER;
for (let i = 0; i < DAYS_PER_SEASON * 4 && !winterNow(); i++) state.calendarOffset++;
assert.ok(winterNow(), "winter found");
state.progress.winter = { day, cold: ["10,20"], carry: 0 } as never;
dawn();
const cold = openTidings(0, "cold")[0];
assert.match(cold.what, /^One home has no fire/);
state.cycleTick += SPREAD_TICKS;
say(oswin, "What's on your mind?"); say(oswin, "I'll deal with it."); say(oswin, "You have my word.");
assert.ok(cold.promise);
state.progress.winter = undefined;
for (let i = 0; i < DAYS_PER_SEASON + 1 && winterNow(); i++) state.calendarOffset++;
before = oswin.person!.village!.opinion; dawn();
assert.equal(cold.promise!.settled, "lapsed"); assert.equal(oswin.person!.village!.opinion, before);
console.log("PASS cold: spring settles nothing");

// ---- wolves: hunted down is kept, wandered off is not ----
clean(); restoreProwlers(undefined);
for (const how of ["killed", "strayed"] as const) {
  const pack = spawnProwlPack("wolves", { x: 30, y: 30 }, 2);
  dawn();
  const w = openTidings(0, "wolves")[0];
  assert.ok(w, "wolves near the village are news"); assert.ok(w.x > 20 && w.y > 20);
  if (how === "strayed") {
    for (const m of mobs.values()) if (m.siteId === pack.id) { m.x = m.y = 195 * TILE_SIZE; m.guardianActive = false; }
    state.cycleTick -= state.cycleTick % TICK_RATE;
    updateProwlers(1 / TICK_RATE);
    assert.equal(prowlPacks().length, 0, "far from every town the pack is gone");
    // Saved and loaded before the next dawn: still not "hunted down".
    const news = JSON.parse(JSON.stringify(tidingsForSave())), left = JSON.parse(JSON.stringify(prowlersForSave() ?? null));
    restoreTidings(news); restoreProwlers(left ?? undefined);
  } else for (const [id, m] of [...mobs]) if (m.siteId === pack.id) mobs.delete(id);
  if (how === "killed") restoreProwlers(undefined);
  nextDay(); dawn();
  const ended = tidingsForSave().tidings.find((t) => t.key === w.key)!.ended!;
  assert.equal(!!ended.lapsed, how === "strayed", how);
  clean();
  restoreProwlers(undefined);
}
assert.equal(prowlPacks().length, 0);
console.log("PASS wolves: hunted or gone");

// ---- quarrels: not news to the two, peace made by talking ----
clean();
oswin.person!.village!.bonds = [[mabel.id, -60]]; mabel.person!.village!.bonds = [[oswin.id, -60]];
dawn();
const row = openTidings(0, "quarrel")[0];
assert.ok(row); assert.ok(!tidingsKnownBy(oswin).includes(row));
oswin.person!.village!.opinion = 0;
assert.match(say(oswin, "Will you make peace with Mabel?").line, /Not yet/);
oswin.person!.village!.opinion = 60;
assert.match(say(oswin, "Will you make peace with Mabel?").line, /answer for today/, "one try a day");
nextDay();
assert.match(say(oswin, "Will you make peace with Mabel?").line, /shake hands/);
assert.ok(bondOf(oswin, mabel.id) > VILLAGE.RIVAL_AT); assert.ok(row.ended);
assert.match(say(oswin, "Make peace with Mabel.").line, /no quarrel/);
console.log("PASS quarrels and peace");

// ---- talk worth having: each thing once, capped a day ----
nextDay();
const o0 = bram.person!.village!.opinion;
for (const why of ["a", "a", "b", "c", "d"]) creditTalk(bram, 1, why);
assert.equal(bram.person!.village!.opinion, o0 + TALK_CAP);
nextDay(); assert.match(creditTalk(bram, 1, "a"), /\+1: a/);
console.log("PASS opinion for talk is capped");

// ---- leads ----
clean();
sites.set("c1", { id: "c1", num: 1, name: "Blackthorn Camp", faction: "bandit", keepX: 60, keepY: 60, garrison: [], garrisonMax: 4, tier: 1 } as unknown as SiteState);
edda.person!.village!.opinion = 0;
assert.match(say(edda, "Do you know anything useful?").line, /knew you better/);
edda.person!.village!.opinion = VILLAGE.FRIEND_AT;
r = say(edda, "Do you know anything useful?");
assert.match(r.line, /bandit camp.*marked in your journal/);
const entry = tidingJournalEntries(hero).find((e) => e.title === "Something worth a look");
assert.deepEqual(entry?.marker && [entry.marker.x, entry.marker.y], [60, 60], "the true place");
assert.match(say(edda, "Do you know anything useful?").line, /another day/);
assert.equal(openTidings(0, "lead").length, 1);
assert.equal(leadFrom(edda, hero), null, "one a day");
assert.ok(!tidingsKnownBy(bram).some((t) => t.kind === "lead"), "a lead is not village gossip");
console.log("PASS leads");

// ---- leaving: a last chance, decided by speech ----
const m = hew.person!.village!;
m.opinion = VILLAGE.LEAVE_AT; m.lowDays = 1;
assert.ok(isLeaving(hew)); assert.ok(talkChoices(hero, hew).some((x) => x.arg === "stay"));
assert.equal(askToStay(hew, hero), "no");
assert.equal(askToStay(hew, hero), "again");
nextDay(); lifeOf(hero).skills.speech = 100000;
assert.equal(askToStay(hew, hero), "yes");
assert.ok(m.opinion > VILLAGE.LEAVE_AT && !isLeaving(hew));
console.log("PASS asked to stay");

// ---- what is and is not understood as these ----
for (const [text, want] of [
  ["Could you work at the bakery?", "jobAsk"], ["I need you in the mine.", "jobAsk"], ["Would you take a job at the smithy?", "jobAsk"], ["Go and work in the kitchen.", "jobAsk"],
  ["Make peace with Mabel.", "peace"], ["Will you forgive Mabel?", "peace"], ["Please end this quarrel.", "peace"],
  ["Know anything worth a look?", "lead"], ["Where can I find iron?", "lead"], ["Any advice?", "lead"],
] as const) assert.equal(understand(text, {}), want, text);
for (const text of ["Do you like your work?", "Can you help me in this fight?", "Forgive me.", "Make up your mind.", "What do you do at work?", "I work at the bakery.", "Is there anything I can do?", "Any news?", "I need you."])
  assert.ok(!["jobAsk", "jobYes", "peace", "lead"].includes(understand(text, {})), `${text} -> ${understand(text, {})}`);
console.log("PASS the new lines are told apart");

// ---- a change of job ----
resetThreads();
hew.person!.village!.opinion = 30;
const places = jobPlacesFor(0, hew.id);
assert.ok(places.some((j) => /Bakery/i.test(j.name)), "the bakery has room: " + JSON.stringify(places));
assert.match(say(hew, "Could you work at the castle?").line, /no place there/);
r = say(hew, "Could you work at the bakery?");
assert.match(r.line, /Bakery.*Shall I start\?/); assert.ok(r.ask);
const was = hew.kind;
assert.equal(say(hew, "Never mind.").move === "jobYes", false);
assert.equal(hew.kind, was, "nothing changes without a yes");
assert.match(say(hew, "Yes, start there.").line, /Start where/, "the offer does not linger");
say(hew, "Could you work at the bakery?");
assert.match(say(hew, "Yes, start there.").line, /I will go there now/);
const moved = colonists.get(hew.id)!;
assert.equal(moved.kind, "artisan"); assert.ok(moved.person!.pinned); assert.equal(moved.person, hew.person, "the same person");
// The place goes while they wait for an answer: they keep the post they have.
const smithy = { tx: 14, ty: 20, name: "smith", dist: 0, love: 0 };
state.tiles[20 * 200 + 14] = TileType.Empty;
assert.match(takeJob(moved, smithy), /taken the place/);
assert.equal(colonists.get(hew.id)!.kind, "artisan");
state.tiles[20 * 200 + 14] = TileType.Blacksmith;
// The Town Center fell: they stay at their post instead of leaving the clan.
const centres = state.townCenters.splice(0);
assert.match(takeJob(moved, smithy), /no Town Center/);
assert.ok(colonists.has(hew.id));
state.townCenters.push(...centres);
hew.person!.village!.opinion = -20;
assert.match(say(moved, "Could you work at the smithy?").line, /For you\? No|no place/);
console.log("PASS a job asked for");

// ---- their own favour, on your word ----
clean();
const req = { id: 900, clan: 0, colonistId: edda.id, name: "Edda", kind: "fetch", status: "offered", postedDay: 0, good: "wood", qty: 5, from: "stock", label: "wood", tx: 10, ty: 20, reward: "opinion" } as never as Parameters<typeof acceptRequest>[0];
villageRequests.push(req);
edda.person!.village!.opinion = 10;
assert.ok(say(edda, "Can I help you?").suggest.includes("I'll see to it."));
assert.match(say(edda, "I'll see to it.").line, /do I have your word/);
assert.equal(req.status, "offered", "not before you give it");
say(edda, "You have my word.");
assert.equal(req.status, "active"); assert.ok(req.word);
console.log("PASS a favour on your word");
console.log("ALL PASS");
