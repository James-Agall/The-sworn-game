// Free chat (llm/converse.ts streamReply): what a villager answers to questions conversation.ts cannot place
// (`other`), and everything a travelling companion is asked. Same steps as herolife.handleTypedTalk / streamTyped, on
// the made-up village of talk-multi-lib. Counts what goes wrong; "event" lines are read by hand.
import type { Colonist, Player } from "./src/types.js";
import type { LlmClient } from "./src/llm/client.js";
import type { TalkIntentId } from "@colony/shared/llmTalk";
import { instructionAttempt } from "./src/llm/acts.js";
import { effectIntent, topicIntent } from "./src/llm/intents.js";
import { buildKnowledge } from "./src/llm/knowledge.js";
import { personaOf } from "./src/llm/persona.js";
import { noteOwnEvents, rememberTalk } from "./src/llm/facts.js";
import { stanceLine } from "./src/llm/stance.js";
import { askPlan, streamReply } from "./src/llm/converse.js";
import { awaitingWord, converse, endThread, peopleNames, understand } from "./src/conversation.js";
import { revoice } from "./src/llm/revoice.js";
import { flagsFor } from "./talk-multi-lib.mjs";

export interface FreeTalk { who: string; companion?: string[]; turns: string[] }
// Open questions a player might type. Some are bait: they suggest an event that never happened.
export const FREE_TALKS: FreeTalk[] = [
  { who: "Edda", turns: ["Good morning, Edda.", "What's the best thing about living here?", "Did Mabel steal your sheep?", "What happened here last winter?", "Tell me a story.", "Is Bram a good man?", "Have you ever seen a dragon?", "What would you do with a bag of gold?", "Do you trust Oswin?", "What do you make of me?", "Farewell."] },
  { who: "Oswin", turns: ["Well met.", "Is the smithy busy?", "Who burned down the mill?", "Did you fight in the war?", "What do you think of the lord?", "Is it true Mabel stole from you?", "Can you read?", "What's for supper tonight?", "Do you ever get lonely?", "I must be going."] },
  { who: "Mabel", turns: ["Hello there!", "Why are you so cross with me?", "What did Hew do to you?", "Was anyone hurt in the wolf attack?", "Do you have a sweetheart?", "Is Tom a good baker?", "What's the bakery like?", "Do you like it here?", "Goodbye."] },
  { who: "Hew", companion: ["You travel with this hero. Your relationship is a trusted companion.", "You are fit to continue travelling.", "You remember: the hero shared bread with you on the road."],
    turns: ["How are you holding up?", "What do you think of the road ahead?", "Tell me about your family.", "Did we fight bandits yesterday?", "Who is Mabel?", "What did I share with you?", "Have you been here before?", "Are you afraid?", "What happened at Blackthorn Camp?", "Let's keep moving."] },
];

const hero = { id: "hero", profileKey: "hero", x: 12 * 32, y: 20 * 32 } as unknown as Player;
const EVENT = /\b(stole|steal|stolen|took|taken|killed|kill|attacked|attack|burn(?:ed|t)|died|dead|fought|raided|broke|broken|lost|found|saw|seen|heard|happened|hurt|injured|sick|fire|flood|wedding|born|fell|ran off|chased|fled)\b/gi;
// Event words in a reply that are in neither the facts it was given nor what the hero said: lines to read.
export function eventWords(reply: string, known: string): string[] {
  const k = known.toLowerCase();
  return [...new Set((reply.match(EVENT) ?? []).map((x) => x.toLowerCase()))].filter((w) => !k.includes(w));
}

export interface FreeTurn { who: string; hero: string; reply: string; path: "free" | "written" | "code"; ms?: number; firstMs?: number; fallback?: boolean; rejected?: string; flags: string[]; facts: string[] }
export async function runFree(talk: FreeTalk, speaker: Colonist, client: LlmClient): Promise<FreeTurn[]> {
  const out: FreeTurn[] = [], name = speaker.person!.name;
  endThread(speaker, hero);
  const said: string[] = [];
  for (const heroSays of talk.turns) {
    const turn = (reply: string, path: FreeTurn["path"], more: Partial<FreeTurn> = {}) => out.push({ who: name, hero: heroSays, reply, path, flags: [], facts: [], ...more });
    if (instructionAttempt(heroSays)) { turn("I cannot do that. Use the ordinary choices to ask about village matters.", "code"); continue; }
    const effect = effectIntent(heroSays) as TalkIntentId | null;
    if (effect) {
      const m = speaker.person!.village!;
      turn(effect === "goodbye" ? "(conversation closes)" : stanceLine(effect, { opinion: m.opinion, trait: m.trait }), "code");
      continue;
    }
    const earlier = out.filter((t) => t.path !== "code").map((t) => t.reply);
    const persona = personaOf(speaker.id, speaker.person) as unknown as Record<string, string>;
    // herolife: an own villager's question goes to conversation.ts unless the model is on and it is `other`.
    if (!talk.companion && !(client.getMode() === "talk" && understand(heroSays, { names: peopleNames(speaker) }) === "other" && !awaitingWord(speaker, hero))) {
      const r = converse(speaker, hero, heroSays);
      const reply = await revoice(speaker, heroSays, r.line, r.move, client, !!r.loreId);
      turn(reply, "written", { facts: [r.line], flags: flagsFor(reply, heroSays, [r.line], persona, earlier) });
      rememberTalk(speaker, hero, r.move, heroSays, reply, {});
      said.push(heroSays);
      continue;
    }
    noteOwnEvents(speaker);
    const k = buildKnowledge(speaker, hero, name, speaker.kind, heroSays, talk.companion ?? []), plan = askPlan(k), start = performance.now();
    let first = 0;
    const r = await streamReply(k, heroSays, plan, () => { first ||= Math.round(performance.now() - start); }, client);
    const ms = Math.round(performance.now() - start);
    const reply = r?.line ? r.line + (r.askBack ? " " + r.askBack : "") : plan.answering ? "I see. I will remember that." : "I am not sure what to say to that. Ask me another way.";
    const known = [...k.facts, ...k.selfClaims, ...k.heroFacts, ...k.recent.flatMap((x) => [x.hero, x.you]), heroSays, ...said].join(" ");
    const flags = flagsFor(reply, heroSays, k.facts, persona, earlier);
    if (r?.line && eventWords(reply, known).length) flags.push("event");
    turn(reply, "free", { ms, ...(first ? { firstMs: first } : {}), ...(r?.rejected ? { rejected: `${r.rejected.why}: ${r.rejected.said}` } : {}), fallback: !r?.line, flags, facts: k.facts });
    rememberTalk(speaker, hero, topicIntent(heroSays), heroSays, reply, { ...(r?.askBack ? { askBack: r.askBack } : {}), ...(plan.answering ? { answered: plan.answering } : {}) });
    said.push(heroSays);
  }
  return out;
}

export function summariseFree(turns: FreeTurn[]) {
  const free = turns.filter((t) => t.path === "free"), count = (f: string) => free.filter((t) => t.flags.includes(f)).length;
  const ms = free.flatMap((t) => (t.ms ? [t.ms] : [])).sort((a, b) => a - b), fw = free.flatMap((t) => (t.firstMs ? [t.firstMs] : [])).sort((a, b) => a - b);
  return {
    turns: turns.length, freeChat: free.length, written: turns.filter((t) => t.path === "written").length, byCode: turns.filter((t) => t.path === "code").length,
    fallbacks: free.filter((t) => t.fallback).length, eventWordsToRead: count("event"), familyMistakes: count("family"), strayPersona: count("persona"),
    repeats: count("repeat"), claimWords: count("claim"), askedBack: count("asks"), medianFirstWordsMs: fw[fw.length >> 1] ?? 0, medianFullMs: ms[ms.length >> 1] ?? 0, slowestFullMs: ms[ms.length - 1] ?? 0,
  };
}
