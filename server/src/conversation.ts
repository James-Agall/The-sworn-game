// Conversations with a shape (PLAN-CONVERSATIONS-2026-12-08.md, QUEUE-ALL C3/C7/C8). Code decides what each reply is
// about (the MOVE), writes the line from true facts, keeps the thread, and offers replies. With the model on it only
// re-voices that line (llm/revoice.ts). Used for the clan's own named villagers.
import { LORE, type LoreEntry } from "@colony/shared/lore";
import type { Colonist, Player } from "./types.js";
import { colonists } from "./state.js";
import { villagerView, addOpinion } from "./village.js";
import { addTalkFacts, memoryOf } from "./llm/facts.js";
import { personaOf } from "./llm/persona.js";
import { campLoreFor, markTold, newsFor, openPromise, promiseOn, tellingLine, tidingById, tidingPlace, tidingTopic, tidingsKnownBy, type Tiding } from "./tidings.js";

export type MoveKind =
  | "greet" | "mind" | "news" | "more" | "where" | "why" | "family" | "friends" | "rivals" | "person" | "job" | "taste"
  | "memory" | "lore" | "react" | "promiseAsk" | "promise" | "noPromise" | "other";
export interface Reply { move: MoveKind; line: string; suggest: string[]; loreId?: string; tidingId?: number }
interface Thread { tidingId?: number; person?: string; loreId?: string; told?: string; awaitingWord?: boolean; turns: number }

const threads = new Map<string, Thread>();
const threadKey = (c: Colonist, p: Player) => `${p.profileKey}:${c.id}`;
export function endThread(c: Colonist, p: Player) { threads.delete(threadKey(c, p)); }
export function resetThreads() { threads.clear(); }
export const awaitingWord = (c: Colonist, p: Player) => !!threads.get(threadKey(c, p))?.awaitingWord;

const COLD = -10, WARM = 20;
const PROMISE = /\b(i(?:'|’)?ll (?:see|deal|handle|take care|look|sort|put|clear|go)|i will (?:see|deal|handle|take care|clear)|leave it (?:to|with) me|you have my word|i promise|i swear)\b/i;
export function understand(text: string, thread: { awaitingWord?: boolean }): MoveKind {
  const s = text.trim().toLowerCase();
  if (thread.awaitingWord) {
    if (/\b(my word|i promise|i swear|yes|aye|i will)\b/.test(s) && !/\b(not|can'?t|cannot|won'?t|no)\b/.test(s)) return "promise";
    if (/\b(no|not|can'?t|cannot|won'?t)\b/.test(s)) return "noPromise";
  }
  if (PROMISE.test(s)) return "promiseAsk";
  if (/\b(remember|what did (?:i|we)|did i (?:just )?(?:tell|say)|talk(?:ed)? about)\b/.test(s)) return "memory";
  if (/^(tell me more|go on|and\??$|say more|what else|what happened)/.test(s) || /\bmore about\b/.test(s)) return "more";
  if (/^where\b|\bwhich way\b|\bwhere (?:is|are|was)\b/.test(s)) return "where";
  if (/\bward ?stones?\b|\bsaints?\b|\bgods?\b|\bdemons?\b|\bcrusade\b|\bchurch\b|\bvigil\b|\bking\b|\bwardens?\b|\babbey\b/.test(s)) return "lore";
  if (/^why\b|\bwhy (?:is|are|do|does|would)\b/.test(s)) return "why";
  if (/\bfavou?rite\b|\bafraid\b|\bfear\b|\bhope\b|\bwish\b|\bwork is done\b|\bspare time\b|\bpray\b/.test(s)) return "taste";
  if (/\bwho is\b|\bwho's\b|\bthink of\b|\btell me about (?!your)/.test(s)) return "person";
  if (/\bfamily\b|\bchild(?:ren)?\b|\bhusband\b|\bwife\b|\bson\b|\bdaughter\b|\bmother\b|\bfather\b|\bbrother\b|\bsister\b|\bmarried\b|\bkin\b/.test(s)) return "family";
  if (/\bget on with\b|\brivals?\b|\bquarrel|\bdislike\b|\benem(?:y|ies)\b/.test(s)) return "rivals";
  if (/\bfriends?\b/.test(s)) return "friends";
  if (/\bnews\b|\bhappen|\bheard\b|\brumou?r|\bgossip\b|\blately\b/.test(s)) return "news";
  if (/\bhow are you\b|\bhow fare|\bfaring\b|\btroubl|\bon your mind\b|\bworr|\ball right\b|\bhow(?:'s| is) (?:it|life)\b/.test(s)) return "mind";
  if (/\bwork\b|\btrade\b|\bjob\b|\bdo you do\b/.test(s)) return "job";
  if (/^(hi|hello|hey|hail|greetings|good (morning|day|evening|afternoon)|well met)\b/.test(s)) return "greet";
  if (/^(i|i'm|im|i've|my)\b/.test(s)) return "react";
  return "other";
}

const list = (names: string[]) => names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
const KIN: Record<string, string> = { spouse: "I am married to", partner: "My partner is", child: "My child is", parent: "My parent is", sibling: "My sibling is" };
const WORK: Record<string, string> = { farmer: "I work the fields", farmhand: "I do the heavy work about the place", artisan: "I work at my craft", lumberjack: "I fell timber", builder: "I build", hunter: "I hunt", forager: "I gather what grows wild" };

// Opinion reasons are written about the villager ("you lent them a hand"); say them as the villager would.
const SAID: Record<string, string> = { "a friendly conversation": "we talked as friends", "an unkind word": "you spoke unkindly to me", "married you": "we married" };
export const recall = (reason: string) => SAID[reason] ?? reason.replace(/\bthem\b/g, "me").replace(/\btheir\b/g, "my").replace(/\bthey\b/g, "I");
// The latest thing that moved them enough to bring up.
const lastDeed = (c: Colonist) => (c.person?.village?.reasons ?? []).find((r) => !r.text.startsWith("heard") && Math.abs(r.d) >= 4);

// A piece of lore this person would know, matched to what was asked.
function loreFor(c: Colonist, ids: string[], question = ""): LoreEntry | undefined {
  const devout = c.person?.village?.trait === "devout";
  const knows = (l: LoreEntry) => l.knownBy === "all" || (l.knownBy === "devout" && devout);
  for (const id of ids) { const l = LORE.find((x) => x.id === id); if (l && knows(l)) return l; }
  const q = new Set(question.toLowerCase().match(/[a-z]+/g) ?? []);
  let best: LoreEntry | undefined, score = 0;
  for (const l of LORE) {
    if (!knows(l)) continue;
    const n = l.keywords.filter((k) => q.has(k) || q.has(k + "s")).length;
    if (n > score) { best = l; score = n; }
  }
  return best;
}

function suggestions(c: Colonist, p: Player, th: Thread, move: MoveKind): string[] {
  const t = th.tidingId ? tidingById(th.tidingId) : undefined;
  if (th.awaitingWord) return ["You have my word.", "I can't promise that."];
  const out: string[] = [];
  if (t && !t.ended && ["mind", "news", "more", "where", "why", "greet"].includes(move)) {
    if (move !== "where" && t.kind !== "death") out.push("Where is that?");
    if (move !== "why") out.push("Why does it matter?");
    if (t.kind === "camp" && !t.promise) out.push("I'll deal with it.");
  } else if (move === "family") out.push("And your friends?");
  else if (move === "friends") out.push("Is there anyone you don't get on with?");
  else out.push("What's on your mind?");
  if (out.length < 3 && newsFor(c, p.profileKey)) out.push("Any news?");
  if (out.length < 2) out.push("Tell me about your family.");
  return [...new Set(out)].slice(0, 3);
}

// One exchange. `known` lets tests and the game share it: it only reads and updates the world's talk records.
export function converse(c: Colonist, p: Player, said: string): Reply {
  const key = threadKey(c, p);
  const th: Thread = threads.get(key) ?? { turns: 0 };
  threads.set(key, th);
  const v = villagerView(c), opinion = v?.opinion ?? 0, hero = p.profileKey;
  const persona = personaOf(c.id, c.person, v?.trait === "devout");
  let move = understand(said, th);
  th.awaitingWord = false;
  th.turns++;
  const topic = () => (th.tidingId ? tidingById(th.tidingId) : undefined);
  const done = (line: string, more: Partial<Reply> = {}): Reply => ({ move, line, suggest: suggestions(c, p, th, move), ...(th.tidingId ? { tidingId: th.tidingId } : {}), ...more });
  const tell = (t: Tiding) => { th.tidingId = t.id; markTold(t, hero); return tellingLine(t, c); };
  const loreReply = (l: LoreEntry) => { th.loreId = l.id; return done(l.text, { loreId: l.id }); };

  if (move === "promise") {
    const t = topic();
    if (t && promiseOn(t, hero, c.id)) return done("Then I will hold you to it. Saint Perren hear you.");
    return done("That matter is already settled.");
  }
  if (move === "noPromise") return done("Better an honest no than a word you cannot keep.");
  if (move === "promiseAsk") {
    const t = topic();
    if (t && !t.ended && t.kind === "camp" && !t.promise) { th.awaitingWord = true; return done("You mean it? Then do I have your word?"); }
    return done("It is good of you to say so.");
  }
  if (move === "greet") {
    const owed = openPromise(hero, c.id);
    if (owed) { th.tidingId = owed.id; return done(`You gave me your word about this: ${owed.what} I have not forgotten.`); }
    if (opinion <= COLD) return done("What do you want?");
    const recent = lastDeed(c);
    const warm = th.turns === 1 && recent ? (recent.d > 0 ? ` I have not forgotten: ${recall(recent.text)}.` : ` I am still sore: ${recall(recent.text)}.`) : "";
    return done((opinion >= WARM ? "It is good to see you." : "Good day to you.") + warm);
  }
  if (move === "mind") {
    const known = tidingsKnownBy(c), t = known.find((x) => !x.told.includes(hero)) ?? known[0];
    if (t) return done(th.tidingId === t.id ? "It is that same business that troubles me." : tell(t));
    if (v?.request) return done(`There is something. ${v.request.replace(/^(Asking|Your errand): /, "I could use a hand: ")}.`);
    if (v?.mourning) return done("I am still mourning. Some days are easier than others.");
    return done(opinion >= WARM ? `Nothing troubles me today. What I hope for is ${persona.hope}.` : "Nothing I would trouble you with.");
  }
  if (move === "news") {
    const t = newsFor(c, hero);
    return done(t ? tell(t) : "Nothing you have not already heard from me.");
  }
  if (move === "more") {
    const t = newsFor(c, hero);
    if (topic() && t && t.id !== th.tidingId) return done("There is more. " + tell(t));
    const cur = topic();
    if (cur) { const l = loreFor(c, campLoreFor(cur)); if (l && th.loreId !== l.id) return loreReply(l); return done("That is all I know of it."); }
    return done("There is not much more to tell.");
  }
  if (move === "where") {
    const t = topic() ?? tidingsKnownBy(c)[0];
    if (!t) return done("Where is what? Ask me what is on my mind first.");
    th.tidingId = t.id; markTold(t, hero);
    return done(`${tidingPlace(t, c)} It is marked in your journal.`);
  }
  if (move === "why") {
    const t = topic(), l = t ? loreFor(c, campLoreFor(t)) : th.loreId ? undefined : loreFor(c, [], said);
    return l ? loreReply(l) : done("Why? I could not tell you. That is how things are.");
  }
  if (move === "lore") {
    const l = loreFor(c, [], said);
    return l ? loreReply(l) : done("That is a question for a priest, not for me.");
  }
  if (move === "family") {
    const kin = v?.family ?? [];
    if (opinion <= COLD) return done("My family is my own business.");
    if (!kin.length) return done(v?.sweetheart ? `No family to speak of yet, but there is ${v.sweetheart.name}.` : "I have no family here.");
    const known = kin.slice(0, 4).map((k) => `${KIN[k.rel ?? ""] ?? "There is also"} ${k.name}.`).join(" ");
    const askedChild = /child|son|daughter/i.test(said) && !kin.some((k) => k.rel === "child");
    return done((askedChild ? "I have no children. " : "") + known);
  }
  if (move === "friends" || move === "rivals") {
    if (opinion <= COLD) return done(move === "friends" ? "Why would I tell you that?" : "That is between me and them.");
    const people = (move === "friends" ? v?.friends : v?.rivals) ?? [];
    if (!people.length) return done(move === "friends" ? "I get on with most, but I would not call anyone close." : "I have no quarrel with anyone.");
    th.person = people[0].name;
    return done(move === "friends" ? `${list(people.map((x) => x.name))}. Good company.` : `${list(people.map((x) => x.name))}. We do not see eye to eye.`);
  }
  if (move === "person") {
    const named = [...colonists.values()].find((o) => o.person && o !== c && (o.clan ?? 0) === (c.clan ?? 0) && new RegExp(`\\b${o.person.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(said));
    const name = named?.person!.name ?? (/\b(her|him|them)\b/i.test(said) ? th.person : undefined);
    if (!name) return done("I do not know anyone by that name.");
    const again = th.person === name && /think of/i.test(said);
    th.person = name;
    if (again) {
      if (v?.rivals?.some((x) => x.name === name)) return done("Not much, if I am honest. I keep out of the way.");
      if (v?.friends?.some((x) => x.name === name) || v?.family?.some((x) => x.name === name)) return done("The world is better with them in it.");
      return done("I have no strong feeling either way.");
    }
    const kin = v?.family?.find((x) => x.name === name);
    if (kin) return done(`${name}? ${KIN[kin.rel ?? ""] ?? "One of my own:"} ${name}.`);
    if (v?.friends?.some((x) => x.name === name)) return done(`${name} is a good friend to me.`);
    if (v?.rivals?.some((x) => x.name === name)) return done(opinion <= COLD ? `${name}? Ask someone else.` : `${name} and I do not get on.`);
    return done(`${name} lives here. I know them well enough to nod to.`);
  }
  if (move === "job") return done(`${WORK[c.kind] ?? "I do what needs doing"}. ${v?.trait === "greedy" ? "It would pay better if I had my way." : "It keeps me fed."}`);
  if (move === "taste") {
    const s = said.toLowerCase();
    if (/afraid|fear/.test(s)) return done(opinion <= COLD ? "Nothing I will share with you." : `If you want the truth, I fear ${persona.fear}.`);
    if (/hope|wish/.test(s)) return done(`What I hope for is ${persona.hope}.`);
    if (/pray|faith/.test(s)) return done(`Me? I am ${persona.faith}.`);
    if (/animal/.test(s)) return done(`I am fond of ${persona.animal}.`);
    if (/food|eat/.test(s)) return done(`Give me ${persona.food}.`);
    if (/season/.test(s)) return done(`I like ${persona.season}.`);
    return done(`When the work is done I like ${persona.pastime}.`);
  }
  if (move === "memory") {
    const bits: string[] = [];
    if (th.told) bits.push(`You told me: "${th.told}"`);
    const t = topic(); if (t && !th.told) bits.push(`We spoke of ${tidingTopic(t)}.`); else if (t && /talk/i.test(said)) bits.push(`And we spoke of ${tidingTopic(t)}.`);
    const heard = memoryOf(c)?.heroFacts?.filter((x) => x.hero === hero).at(-1)?.text;
    if (!bits.length && heard) bits.push(heard.replace(/^The hero/, "You"));
    const reason = lastDeed(c);
    if (reason && /for you|i done|did i do/i.test(said)) bits.unshift(`I remember: ${recall(reason.text)}.`);
    return done(bits.join(" ") || "We have not spoken of much yet.");
  }
  if (move === "react") {
    th.told = said.trim().slice(0, 100);
    if (c.person) addTalkFacts(c, p, { selfClaims: [], heroFacts: [`The hero said: ${th.told}`] });
    return done(opinion >= WARM ? "Is that so? I am glad you told me." : "Is that so.");
  }
  move = "other";
  return done("I could not tell you. Ask me about the village, or what is on my mind.");
}

// Promises come due at dawn (tidings.ts calls this): keeping or breaking your word moves the one you gave it to.
export function settlePromise(t: Tiding, kept: boolean) {
  const by = t.promise && colonists.get(t.promise.by);
  if (by) addOpinion(by, kept ? 10 : -10, kept ? "you kept your word to them" : "you broke your word to them");
  return by?.person?.name;
}
