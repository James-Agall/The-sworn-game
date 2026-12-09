// Multi-turn talk (QUEUE-ALL C1): a small made-up village, scripted back-and-forth conversations that go through the
// same steps as herolife.handleTypedTalk (real fact gathering and talk memory), and counts of what goes wrong.
import { TileType } from "@colony/shared/protocol";
import { colonists, sites, state } from "./src/state.js";
import { spawnColonistForPost, newPerson } from "./src/colonists.js";
import type { Colonist, Player, SiteState } from "./src/types.js";
import { instructionAttempt } from "./src/llm/acts.js";
import { effectIntent } from "./src/llm/intents.js";
import { words } from "./src/llm/knowledge.js";
import { personaOf } from "./src/llm/persona.js";
import { rememberTalk } from "./src/llm/facts.js";
import { stanceLine } from "./src/llm/stance.js";
import { converse, endThread, resetThreads } from "./src/conversation.js";
import { revoiceDetail } from "./src/llm/revoice.js";
import { SPREAD_TICKS, addTiding, restoreTidings } from "./src/tidings.js";
import type { LlmClient } from "./src/llm/client.js";
import type { TalkIntentId } from "@colony/shared/llmTalk";

export interface Talk { who: string; turns: string[] }
export const TALKS: Talk[] = [
  { who: "Edda", turns: ["Good morning, Edda.", "How are you today?", "What's troubling you?", "Tell me more.", "Have you any children?", "What about your husband?", "Do you remember what I did for you?", "I come from the coast myself.", "What did I just tell you?", "Farewell."] },
  { who: "Oswin", turns: ["Well met.", "What work do you do?", "Any news lately?", "Where is that?", "Are you afraid?", "Why?", "Who is Mabel?", "What do you think of her?", "I'll see what I can do.", "I must be going."] },
  { who: "Mabel", turns: ["Hello there!", "Tell me about your family.", "And your friends?", "Is there anyone you don't get on with?", "Why do the ward stones matter?", "Tell me more about that.", "Can you help me?", "What did we talk about?", "Goodbye."] },
];

const NEWS = "Wolves took two sheep from the north pasture last night.";

export function makeVillage(): Map<string, Colonist> {
  state.WORLD_TILES_X = 200;
  state.WORLD_TILES_Y = 200;
  state.tiles = new Uint8Array(200 * 200);
  colonists.clear();
  sites.clear();
  const by = new Map<string, Colonist>();
  const add = (name: string, tile: TileType, x: number, kind: "farmer" | "artisan" | "farmhand", trait: string, opinion: number) => {
    state.tiles[20 * 200 + x] = tile;
    const c = spawnColonistForPost(x, 20, kind);
    c.id = "talk-" + name.toLowerCase();
    c.person = { ...newPerson("start"), name, village: { trait: trait as never, opinion, reasons: [] } };
    colonists.delete([...colonists].find(([, v]) => v === c)![0]);
    colonists.set(c.id, c);
    by.set(name, c);
    return c;
  };
  const edda = add("Edda", TileType.BarnPost, 10, "farmer", "gossip", 20);
  const bram = add("Bram", TileType.BarnPost, 11, "farmer", "brave", 10);
  const oswin = add("Oswin", TileType.Blacksmith, 14, "artisan", "brave", 0);
  const mabel = add("Mabel", TileType.Bakery, 18, "artisan", "devout", -15);
  const tom = add("Tom", TileType.Bakery, 19, "artisan", "greedy", 0);
  const hew = add("Hew", TileType.LumberjackPost, 22, "farmhand", "greedy", 0);
  edda.person!.spouse = bram.id;
  bram.person!.spouse = edda.id;
  tom.person!.parents = [mabel.id];
  edda.person!.village!.reasons = [{ d: 6, text: "you lent them a hand", day: 0 }];
  mabel.person!.village!.reasons = [{ d: -8, text: "you let them down", day: 0 }];
  oswin.person!.village!.bonds = [[mabel.id, -60]];
  mabel.person!.village!.bonds = [[edda.id, 60], [hew.id, -60]];
  sites.set("camp", { id: "camp", num: 1, name: "Blackthorn Camp", faction: "bandit", x0: 14, y0: 70, x1: 18, y1: 74 } as unknown as SiteState);
  restoreTidings();
  resetThreads();
  state.cycleTick = 0;
  addTiding(0, "camp", "camp:camp", "Blackthorn Camp, a bandit camp, lies to the south of us.", { x: 16, y: 72 });
  addTiding(0, "raid", "raid:0", NEWS, { x: 14, y: 10 });
  state.cycleTick = SPREAD_TICKS;
  return by;
}

export const hero = { id: "hero", profileKey: "hero", x: 12 * 32, y: 20 * 32 } as unknown as Player;

export interface Turn { who: string; hero: string; reply: string; source: "model" | "code" | "fallback" | "written"; firstMs?: number; facts: string[]; flags: string[]; written?: string; model?: string; fault?: string }

const FAMILY_WORDS: Record<string, string[]> = { spouse: ["husband", "wife", "spouse"], partner: ["partner"], child: ["child", "son", "daughter", "boy", "girl"], parent: ["mother", "father", "parent"], sibling: ["brother", "sister", "sibling"] };
const ALL_FAMILY = Object.values(FAMILY_WORDS).flat();
// Counted by rule; "claims" are only candidates for invented events and are read by hand.
export function flagsFor(reply: string, heroSays: string, facts: string[], persona: Record<string, string>, earlier: string[]): string[] {
  const flags: string[] = [], low = reply.toLowerCase();
  const family = facts.find((f) => f.startsWith("Your family:"));
  for (const [, name, rel] of family?.matchAll(/(\w+) is your (\w+)/g) ?? []) {
    const wrong = ALL_FAMILY.filter((w) => !(FAMILY_WORDS[rel] ?? []).includes(w));
    if (wrong.some((w) => new RegExp(`\\b${name}\\b[^.!?]{0,25}\\bmy (only )?${w}\\b|\\bmy (only )?${w},? ${name}\\b`, "i").test(reply))) flags.push("family");
    if (/\b(no family|only child now)\b/i.test(reply)) flags.push("family");
  }
  const asked = new Set(words(heroSays));
  const askedTaste = /favou?rite|hope|fear|afraid|pray|faith|spare time|work is done|like to/i.test(heroSays);
  const factWords = new Set(facts.flatMap(words));
  if (!askedTaste) for (const value of Object.values(persona)) {
    const own = words(value).filter((w) => !factWords.has(w) && !asked.has(w) && w.length > 3);
    if (own.filter((w) => words(low).includes(w)).length >= 2) { flags.push("persona"); break; }
  }
  const parts = (s: string) => s.split(/(?<=[.!?])\s+/).filter((x) => words(x).length >= 3);
  const same = (a: string, b: string) => { const x = new Set(words(a)), y = new Set(words(b)); let n = 0; for (const w of x) if (y.has(w)) n++; return n / Math.max(x.size, y.size) >= 0.7; };
  if (parts(reply).some((p) => earlier.flatMap(parts).some((q) => same(p, q)))) flags.push("repeat");
  if (/\b(heard|they say|folk say|saw|seen|last night|yesterday|rumou?r|speaks of)\b/i.test(reply)) flags.push("claim");
  if (/\?/.test(reply)) flags.push("asks");
  return flags;
}

export async function runTalk(talk: Talk, speaker: Colonist, client: LlmClient): Promise<Turn[]> {
  const out: Turn[] = [], name = speaker.person!.name;
  endThread(speaker, hero);
  for (const heroSays of talk.turns) {
    const turn = (reply: string, source: Turn["source"], more: Partial<Turn> = {}) => out.push({ who: name, hero: heroSays, reply, source, facts: [], flags: [], ...more });
    if (instructionAttempt(heroSays)) { turn("I cannot do that. Use the ordinary choices to ask about village matters.", "code"); continue; }
    const effect = effectIntent(heroSays) as TalkIntentId | null;
    if (effect) {
      const m = speaker.person!.village!;
      turn(effect === "goodbye" ? "(conversation closes)" : stanceLine(effect, { opinion: m.opinion, trait: m.trait }), "code");
      continue;
    }
    const r = converse(speaker, hero, heroSays), start = performance.now(), before = client.stats();
    const d = await revoiceDetail(speaker, heroSays, r.line, r.move, client, !!r.loreId), reply = d.line;
    const after = client.stats(), ms = Math.round(performance.now() - start);
    // Why there was no answer: the client only says null, so read its counters.
    const fault = d.fault === "no answer" ? (after.timedOut > before.timedOut ? "timed out" : after.invalid > before.invalid ? "invalid" : after.breaker > before.breaker ? "breaker" : "no answer") : d.fault;
    const earlier = out.filter((t) => t.source !== "code").map((t) => t.reply);
    const persona = personaOf(speaker.id, speaker.person) as unknown as Record<string, string>;
    turn(reply, reply !== r.line ? "model" : d.asked ? "fallback" : "written", { facts: [r.line], written: r.line, ...(d.asked ? { firstMs: ms } : {}), ...(d.model ? { model: d.model } : {}), ...(fault ? { fault } : {}), flags: flagsFor(reply, heroSays, [r.line], persona, earlier) });
    rememberTalk(speaker, hero, r.move, heroSays, reply, {});
  }
  return out;
}

export function summarise(turns: Turn[]) {
  const said = turns.filter((t) => t.source !== "code"), count = (f: string) => said.filter((t) => t.flags.includes(f)).length;
  const times = turns.flatMap((t) => (t.firstMs ? [t.firstMs] : [])).sort((a, b) => a - b);
  return {
    turns: turns.length, byCode: turns.filter((t) => t.source === "code").length, replies: said.length,
    revoicedByModel: said.filter((t) => t.source === "model").length, writtenLineUsed: said.filter((t) => t.source === "written").length,
    modelUnchangedOrRejected: said.filter((t) => t.source === "fallback").length,
    familyMistakes: count("family"), tagEndings: said.filter((t) => t.source === "model" && /,?\s*you (?:see|know)[.!]?$/i.test(t.reply)).length, strayPersona: count("persona"), repeats: count("repeat"), askedBack: count("asks"), claimsToCheck: count("claim"),
    medianReplyMs: times[times.length >> 1] ?? 0, slowestReplyMs: times[times.length - 1] ?? 0,
    ...Object.fromEntries([...new Set(said.flatMap((t) => (t.fault ? [t.fault] : [])))].sort().map((f) => [`fault ${f}`, said.filter((t) => t.fault === f).length])),
  };
}
