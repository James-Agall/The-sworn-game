// Q7.14: the big things in a villager's life are kept when they happen, and talk uses them.
import assert from "node:assert/strict";
import { TILE_SIZE } from "@colony/shared/protocol";
import { LIFE_KEPT, lifeAnswer, noteLife } from "./src/lifeEvents.js";
import { converse, resetThreads } from "./src/conversation.js";
import { speakFault, speakInput } from "./src/llm/speak.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { noteVillageKill, noteVillagerDeath, personCard } from "./src/village.js";
import { hero, makeVillage } from "./talk-multi-lib.mjs";
import { mobs, players, state } from "./src/state.js";
import type { Mob } from "./src/types.js";

const by = makeVillage(), edda = by.get("Edda")!, oswin = by.get("Oswin")!, mabel = by.get("Mabel")!, tom = by.get("Tom")!;
Object.assign(hero, { clan: 0, hp: 100, socket: { readyState: 3, send() {} } });
players.set(hero.id, hero);
state.cycleTick = 5 * GAME_DAY_TICKS;
const ask = (c: typeof edda, q: string) => { const r = converse(c, hero, q); return { r, i: speakInput(c, hero, q, r) }; };

// The rescue: the hero kills the wolf that is on Edda.
const wolf = { id: "w1", kind: "wolf", x: edda.x + TILE_SIZE, y: edda.y, hp: 0, maxHp: 10, targetType: "colonist", targetId: edda.id } as unknown as Mob;
noteVillageKill(wolf, `p:${hero.id}`);
assert.deepEqual(edda.person!.village!.life?.map((e) => [e.kind, e.what, e.by]), [["saved", "a wolf", "hero"]]);
resetThreads();
let t = ask(edda, "What's on your mind?");
assert.match(t.r.line, /^You saved me from a wolf today\./);
assert.ok(t.i.facts.some((f) => /The hero saved your life from a wolf today/.test(f)), "the model is told");
assert.match(ask(edda, "Were you hurt?").r.line, /More frightened than hurt/);
assert.match(ask(edda, "What do you think of me?").r.line, /You saved me from a wolf/);
assert.equal(speakFault("I was scratched, but you healed me.", t.i), "event", "a deed the hero never did");
assert.doesNotMatch(ask(edda, "How are you?").r.line, /saved me/, "said once, not every time");
state.cycleTick += 10 * GAME_DAY_TICKS;
edda.person!.village!.reasons = []; // long since rolled off the list of small things
resetThreads();
t = ask(edda, "Do you remember what I did for you?");
assert.match(t.r.line, /You saved me from a wolf some weeks ago/);
assert.equal(speakFault("You saved me from a wolf, some weeks ago. I'd not be here else.", t.i), null);
assert.ok(speakFault("You saved me and my son from a bear at the mill.", t.i), "and nothing is added to it");
console.log("PASS a rescue is remembered, at once and weeks later");

// A child killed, a hungry wolf beside him: his mother lost him to it, and says so when asked about her family.
Object.assign(tom.person!, { child: true, parents: [mabel.id] });
mobs.set("w2", { ...wolf, id: "w2", x: tom.x, y: tom.y, hp: 10 } as Mob);
mabel.person!.village!.opinion = 10;
noteVillagerDeath(tom);
assert.ok(mabel.person!.village!.life?.some((e) => e.kind === "lost" && e.what === "child Tom to a wolf"), JSON.stringify(mabel.person!.village!.life));
mobs.clear();
resetThreads();
assert.match(ask(mabel, "Tell me about your family.").r.line, /I lost my child Tom to a wolf today/);
assert.match(ask(mabel, "What is the worst thing that ever happened to you?").r.line, /lost my child Tom/);
assert.match(personCard(0, mabel.id)!.village!.life![0], /^Day 15: lost their child Tom to a wolf/);
console.log("PASS a loss is remembered");

// Nothing happened: nothing is made up. A cold villager keeps it to themselves.
resetThreads();
delete oswin.person!.village!.life; // he stood near the wolf as well
assert.match(ask(oswin, "Tell me about your life.").r.line, /Quiet years/);
noteLife(oswin, "married", "Edda");
noteLife(oswin, "home", "home");
assert.equal(lifeAnswer(oswin, "What was the best day of your life?", hero)?.kind, "married");
oswin.person!.village!.opinion = -40;
resetThreads();
assert.doesNotMatch(ask(oswin, "Tell me about your life.").r.line, /married/);
for (let n = 0; n < 12; n++) { state.cycleTick += GAME_DAY_TICKS; noteLife(oswin, "saved", "a wolf", "hero"); }
assert.ok(oswin.person!.village!.life!.length === LIFE_KEPT && oswin.person!.village!.life!.some((e) => e.kind === "married") && !oswin.person!.village!.life!.some((e) => e.kind === "home"), "the big things stay");
assert.deepEqual(JSON.parse(JSON.stringify(oswin.person)).village.life, oswin.person!.village!.life);
console.log("PASS no tale without an event; the list stays short");
process.exit(0);
