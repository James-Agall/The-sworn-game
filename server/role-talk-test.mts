// Q7.6: orders in words to a smith or innkeeper, what they know of their trade, and talking while walking to someone's work.
import assert from "node:assert/strict";
import { TICK_RATE, TILE_SIZE, TileType } from "@colony/shared/protocol";
import { givesReason, innPrices, roleFacts, roleWant, tradeAt } from "./src/llm/roleTalk.js";
import { speakInput } from "./src/llm/speak.js";
import { converse } from "./src/conversation.js";
import { hero, makeVillage } from "./talk-multi-lib.mjs";
import { players, state } from "./src/state.js";
import { updateColonist } from "./src/colonists.js";
import { conversationActive, holdConversation, releaseConversation, walkingAndTalking } from "./src/conversationHold.js";
import { lendHand } from "./src/village.js";

for (const [text, want] of [
  ["That's too dear. Can you do a better price?", "shopHaggle"], ["Knock a little off for a friend?", "shopHaggle"], ["Will you haggle?", "shopHaggle"],
  ["Show me your wares.", "shop"], ["I'd like to buy some tools", "shop"], ["Pour me an ale, please", "drink"], ["I need a bed for the night", "innRest"],
  ["Sell me a rumour", "innRumour"], ["Any work for me?", "roleWork"],
  ["What do you sell?", null], ["How much is a bed?", null], ["What does an ale cost?", null], ["Do you like ale?", null], ["How are you?", null], ["You look tired, dear.", null], ["My room was cold", null],
] as const) assert.equal(roleWant(text), want, text);
assert.ok(givesReason("I buy from you every week") && !givesReason("Too dear."));
assert.equal(tradeAt(TileType.ChurchPost), "priest");
assert.ok(roleFacts("priest").some((f) => /offering/.test(f)) && /5 gold/.test(innPrices()));
console.log("PASS orders in words, and questions left as talk");

const by = makeVillage(), oswin = by.get("Oswin")!, edda = by.get("Edda")!;
const ask = "Tell me about the forge.";
assert.ok(speakInput(oswin, hero, ask, converse(oswin, hero, ask)).facts.some((f) => /charcoal for heat/.test(f)), "your smith knows the forge");
assert.ok(!speakInput(edda, hero, ask, converse(edda, hero, ask)).facts.some((f) => /charcoal for heat/.test(f)), "your farmer does not");
console.log("PASS your own smith talks shop");

// Edda is 14 tiles from her barn: lending a hand starts with the walk, and the talk goes on all the way.
state.cycleTick = 2000;
Object.assign(edda, { x: (edda.postX + 14.5) * TILE_SIZE, y: (edda.postY + 6.5) * TILE_SIZE, path: [], state: "idle" });
Object.assign(hero, { x: edda.x + TILE_SIZE, y: edda.y, hp: 100, dead: false, clan: 0, input: { dx: 0, dy: 0 }, socket: { readyState: 3, send() {} } });
players.set(hero.id, hero);
const m = edda.person!.village!;
assert.match(lendHand(hero, edda), /Walk with me/);
assert.equal(m.helpDay, undefined, "not done yet");
holdConversation(hero, edda);
const away = () => Math.hypot(edda.x - hero.x, edda.y - hero.y) / TILE_SIZE;
let moved = 0, farthest = 0;
for (let i = 0; i < TICK_RATE * 6; i++) { const x = edda.x, y = edda.y; state.cycleTick++; updateColonist(edda, 1 / TICK_RATE); moved += Math.hypot(edda.x - x, edda.y - y) / TILE_SIZE; }
assert.ok(moved > 1 && away() < 4.5, `she sets off and waits in earshot of a hero who stands still (${moved.toFixed(1)} tiles, ${away().toFixed(1)} away)`);
for (let i = 0; i < TICK_RATE * 60 && m.helpDay === undefined; i++) {
  state.cycleTick++;
  if (away() > 1.5) { hero.x += (edda.x - hero.x) * 0.1; hero.y += (edda.y - hero.y) * 0.1; }
  updateColonist(edda, 1 / TICK_RATE);
  farthest = Math.max(farthest, away());
  assert.ok(conversationActive(hero, edda), "the talk goes on");
}
assert.notEqual(m.helpDay, undefined, "there, the hand is lent");
assert.ok(farthest < 4.5);
const at = edda.x;
for (let i = 0; i < 40; i++) updateColonist(edda, 1 / TICK_RATE);
assert.ok(edda.x === at && !walkingAndTalking.has(edda.id), "then she stands and talks as ever");
releaseConversation(hero);
console.log("PASS lending a hand: you walk there together, talking");
process.exit(0);
