// The model's one job in a villager conversation: say the line code wrote, in this person's voice (QUEUE-ALL C4/C5).
// Anything that adds to the facts is rejected and the written line is used instead.
import type { Colonist } from "../types.js";
import { llm, type LlmClient } from "./client.js";
import { exactObject } from "./guard.js";
import { guardSpeech } from "./converse.js";
import { words } from "./knowledge.js";
import { personaOf } from "./persona.js";

// A small model told only "say this in your voice" hands the line back unchanged or pastes the manner into it
// (OLLAMA-VOICE-2026-12-08.md). What works: worked examples as earlier turns of the chat, and the manner put as plain
// directions written here for each of the persona's speech styles, not the persona's own words.
export const REVOICE_PROMPT = `You reword one line of a villager's speech in a medieval village so it sounds like that person. Change the wording and rhythm to fit the voice, but the meaning stays the same: keep every name, place, direction, number and fact, and who did what. Do not add new facts, people, family, places, events or offers. Do not turn a statement into a question. Every "I" stays the speaker. Say every sentence. Do not describe the voice, and do not tack "you see" or "you know" on the end. About the same length.`;
const AS_JSON = ` Return JSON: {"line": "..."}.`, AS_TEXT = " Answer with the reworded line only, on one line, nothing else.";
// Directions for each speech style in persona.ts (an unknown one is passed as it is).
export const VOICE: Record<string, string> = {
  "plain and blunt, few words": "Short and flat. Drop soft words. No flourishes.",
  "warm and chatty, wanders off topic": "Friendly and easy, a warm word or two, like talking to a neighbour.",
  "dry and wry": "Understated and a little ironic.",
  "nervous, apologises a lot": "Hesitant. May start with \"Oh\" or \"Well,\" or say sorry once.",
  "proud, a little boastful": "Confident, chin up, sure of yourself.",
  "gentle and slow": "Soft and unhurried, kind words.",
  "gruff but kind underneath": "Curt and rough, few words.",
  "quick and gossipy": "Eager and quick, leaning in to share.",
  "solemn, speaks like a sermon": "Grave and formal, old-fashioned words.",
  "cheerful, jokes often": "Bright and light-hearted.",
};
// Worked examples (each passes revoiceFault; names and places that are not in the game).
export const REVOICE_EXAMPLES: [voice: string, line: string, said: string][] = [
  ["Short and flat. Drop soft words. No flourishes.", "I am afraid I cannot help you with that, I have too much work at the mill.", "Can't help. Too much work at the mill."],
  ["Soft and unhurried, kind words.", "Bandits were seen on the east road. Keep away from it.", "Ah, there were bandits seen on the east road, love. You keep away from it, now."],
  ["Curt and rough, few words.", "If you want the truth, I fear deep water.", "Truth is, I fear deep water."],
  ["Hesitant. May start with \"Oh\" or \"Well,\" or say sorry once.", "Is that so? I had not heard that.", "Oh, is that so? Sorry, I had not heard that."],
  ["Grave and formal, old-fashioned words.", "My brother Aldo keeps the bees. He is a good man.", "My brother Aldo tends the bees, and a good man he is, truly."],
];
// gemma3 under a JSON schema writes a curly closing quote, never closes the string and runs to the token limit
// (about 9 s), so it answers in plain text; qwen3 in plain text writes its reasoning out loud, so it answers in JSON.
export const revoiceAsText = (model: string) => process.env.SWORN_LLM_REVOICE_TEXT ? process.env.SWORN_LLM_REVOICE_TEXT === "1" : /^gemma/i.test(model);
const ask = (voice: string, line: string) => `Voice: ${voice}\nLine: ${line}`;
// The model's wording of `source` in this speech style, unchecked; null when there is no usable answer.
export async function askRevoice(client: LlmClient, speech: string, source: string, timeoutMs = 4000): Promise<string | null> {
  const text = revoiceAsText(client.model);
  const said = (s: string) => (text ? s : JSON.stringify({ line: s }));
  const raw = await client.chat([
    { role: "system", content: REVOICE_PROMPT + (text ? AS_TEXT : AS_JSON) },
    ...REVOICE_EXAMPLES.flatMap(([voice, line, out]) => [{ role: "user" as const, content: ask(voice, line) }, { role: "assistant" as const, content: said(out) }]),
    { role: "user", content: ask(VOICE[speech] ?? speech, source) },
  ], { ...(text ? { stop: ["\n"] } : { format: schema }), timeoutMs, numPredict: 100, temperature: 0.5 });
  if (!raw) return null;
  let line = raw;
  if (!text) { try { const v: unknown = JSON.parse(raw); if (!valid(v)) return null; line = v.line; } catch { return null; } }
  return line.trim().replace(/^line:\s*/i, "").replace(/^["“]+|["”]+$/g, "").trim() || null;
}
const FAMILY = /\b(husband|wife|son|daughter|child|children|mother|father|brother|sister|married|widow)\b/gi;
const WITNESS = /\b(heard|saw|seen|stole|stolen|killed|died|attacked|yesterday|last night|last week|rumou?r)\b/gi;
const NEGATION = /\b(?:not|no|never|nothing|none|nobody|nor|cannot)\b|n['’]t\b/i;
const hits = (s: string, re: RegExp) => new Set((s.match(re) ?? []).map((x) => x.toLowerCase()));

// Who did what to whom turned round: "you lent me a hand" said back as "lent you a hand". A word kept from the line
// with a different person just before it (I, you, we...) or just after it (me, you, us...) than in the line.
const SUBJECT = new Set(["i", "you", "we", "they", "he", "she"]), OBJECT = new Set(["me", "you", "us", "them", "him", "her"]);
// The subject is found looking back past "should", "do", "still"...: "I fear" must not become "you should fear".
const LEADS = new Set(["should", "would", "will", "shall", "must", "can", "could", "may", "might", "do", "did", "does", "still", "really", "always", "truly", "only", "just", "also", "ll", "d", "ve", "m"]);
const subjectOf = (xs: string[], i: number) => { for (let j = i - 1; j >= Math.max(0, i - 4); j--) if (!LEADS.has(xs[j])) return SUBJECT.has(xs[j]) ? xs[j] : undefined; return undefined; };
export function swapped(source: string, out: string): boolean {
  const a = source.toLowerCase().match(/[a-z]+/g) ?? [], b = out.toLowerCase().match(/[a-z]+/g) ?? [];
  for (const [i, w] of a.entries()) {
    if (w.length < 3 || SUBJECT.has(w) || OBJECT.has(w) || LEADS.has(w)) continue;
    const before = subjectOf(a, i), after = OBJECT.has(a[i + 1]) ? a[i + 1] : undefined;
    if (!before && !after) continue;
    for (const [j, x] of b.entries()) {
      if (x !== w) continue;
      const p = subjectOf(b, j), n = b[j + 1];
      if ((before && p && p !== before) || (after && OBJECT.has(n) && n !== after)) return true;
    }
  }
  return false;
}
// A whole sentence of the line left out ("I saw it myself." gone from the wolves news).
function dropped(source: string, out: string): boolean {
  const to = new Set(words(out));
  return source.split(/(?<=[.!?])\s+/).some((s) => { const w = words(s); return w.length >= 2 && !w.some((x) => to.has(x)); });
}
// "I fear for the fields" said as "I fear the fields": a verb of feeling kept without the word that went with it.
const LINKED = /\b(fear|fears|feared|care|cares|hope|hopes|wait|waits|look|looks|ask|asks|speak|spoke|think|thinks|worry|worries|pray|prays|mourn|mourns)\s+(for|of|to|from|with|about|at|on|after)\b/gi;
function unlinked(source: string, out: string): boolean {
  const o = out.toLowerCase();
  for (const [, verb, prep] of source.toLowerCase().matchAll(LINKED)) {
    const stem = verb.replace(/(?:ies|s|ed)$/, "");
    if (new RegExp(`\\b${stem}\\w*\\b`).test(o) && !new RegExp(`\\b${stem}\\w*\\s+${prep}\\b`).test(o)) return true;
  }
  return false;
}

// Why a re-voiced line is not acceptable, or null.
export function revoiceFault(source: string, out: string, known = "", style = ""): string | null {
  // The manner is an instruction, not something to say.
  const said = new Set(words(source));
  if (words(style).some((w) => !said.has(w) && words(out).includes(w))) return "style";
  if (!guardSpeech(out, `${source} ${known}`, { maxWords: 60, maxChars: 360, maxSentences: 5 })) return "guard";
  for (const [name, re] of [["family", FAMILY], ["event", WITNESS]] as const) {
    const have = hits(source, re);
    if ([...hits(out, re)].some((w) => !have.has(w))) return name;
  }
  if (out.includes("?") && !source.includes("?")) return "question";
  // "I fear the dark" must not come back as "I do not fear the dark", nor the other way round.
  if (NEGATION.test(source) !== NEGATION.test(out)) return "negation";
  if (swapped(source, out)) return "swapped";
  if (dropped(source, out)) return "dropped";
  if (unlinked(source, out)) return "changed";
  const from = new Set(words(source)), to = new Set(words(out));
  const kept = [...from].filter((w) => to.has(w)).length, added = [...to].filter((w) => !from.has(w)).length;
  if (from.size >= 3 && kept / from.size < 0.5) return "lost";
  if (added > Math.max(4, Math.round(from.size * 0.6))) return "added";
  return null;
}

// Lines that must be exact (a lore text, a request for your word, a very short answer) are not re-voiced.
const EXACT = new Set(["lore", "why", "where", "promiseAsk", "promise", "other"]);
const schema = { type: "object", properties: { line: { type: "string" } }, required: ["line"], additionalProperties: false };
const valid = (v: unknown): v is { line: string } => exactObject(v, ["line"]) && typeof v.line === "string";

export async function revoice(c: Colonist, heroSaid: string, source: string, move: string, client: LlmClient = llm, exact = false): Promise<string> {
  return (await revoiceDetail(c, heroSaid, source, move, client, exact)).line;
}

// The same, with what the model returned and why it was not used (for the eval transcript).
export interface Revoiced { line: string; asked: boolean; model?: string; fault?: string }
// heroSaid is not sent: the model echoed it into the line.
export async function revoiceDetail(c: Colonist, _heroSaid: string, source: string, move: string, client: LlmClient = llm, exact = false): Promise<Revoiced> {
  // Quoted words must stay as they were said.
  if (client.getMode() === "off" || exact || EXACT.has(move) || source.includes('"') || source.split(/\s+/).length < 5) return { line: source, asked: false };
  const persona = personaOf(c.id, c.person, c.person?.village?.trait === "devout");
  const line = await askRevoice(client, persona.speech, source);
  if (!line || client.getMode() === "off") return { line: source, asked: true, fault: "no answer" };
  if (line === source) return { line: source, asked: true, model: line, fault: "unchanged" };
  const fault = revoiceFault(source, line, c.person?.name, persona.speech);
  if (fault) { client.rejectGuard(); return { line: source, asked: true, model: line, fault }; }
  return { line, asked: true, model: line };
}
