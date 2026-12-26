// Conversations with a shape (PLAN-CONVERSATIONS-2026-12-08.md, QUEUE-ALL C3/C7/C8). Code decides what each reply is
// about (the MOVE), writes the line from true facts, keeps the thread, and offers replies. With the model on it only
// re-voices that line (llm/revoice.ts). Used for the clan's own named villagers.
import { ASKS_LIFE, lifeAnswer, lifeLine, lifeOfVillager, savedBy } from "./lifeEvents.js";
import { gameDay } from "./today.js";
import { LORE, type LoreEntry } from "@colony/shared/lore";
import { firstNameOf } from "@colony/shared/personNames";
import type { Colonist, Player } from "./types.js";
import { colonists } from "./state.js";
import { villagerView, acceptRequest, addOpinion, apologise, comfort, grievance, inMourning, offeredRequest, requestAskText } from "./village.js";
import { creditTalk, jobAsked, jobRefusal, leadFrom, makePeace, personNamed, takeJob } from "./talkDeals.js";
import type { JobPlace } from "./work.js";
import type { Meaning } from "./llm/meaning.js";
import { addTalkFacts, memoryOf } from "./llm/facts.js";
import { sameTopic } from "./llm/speak.js";
import { personaOf } from "./llm/persona.js";
import { heroFact, knownAnswer, openAnswer, toldAs, type Answerer } from "./openAnswers.js";
import { WHY, campLoreFor, canPromise, markTold, newsFor, openPromise, promiseOn, tellingLine, tidingById, tidingPlace, tidingTopic, tidingsKnownBy, type Tiding } from "./tidings.js";

export type MoveKind =
  | "greet" | "mind" | "news" | "more" | "where" | "why" | "family" | "friends" | "rivals" | "person" | "job" | "taste"
  | "memory" | "lore" | "react" | "promiseAsk" | "promise" | "noPromise" | "opinion" | "self" | "meta" | "stance" | "other" | "offer" | "comfort" | "apologise" | "thanks" | "unsure" | "lead" | "jobAsk" | "jobYes" | "peace";
// ask: the suggested replies are buttons the player needs now, also when typing leads.
export interface Reply { move: MoveKind; line: string; suggest: string[]; loreId?: string; tidingId?: number; ask?: boolean; note?: string }
interface Thread { tidingId?: number; person?: string; loreId?: string; told?: string; awaitingWord?: boolean; wordOn?: "request"; job?: JobPlace; mourned?: boolean; savedTold?: boolean; lifeTold?: string[]; turns: number; last?: MoveKind; asked?: MoveKind[]; loreTold?: string[]; remarked?: string[]; offered?: boolean }

const threads = new Map<string, Thread>();
const threadKey = (c: Colonist, p: Player) => `${p.profileKey}:${c.id}`;
export function endThread(c: Colonist, p: Player) { threads.delete(threadKey(c, p)); }
export function resetThreads() { threads.clear(); }
// What a villager has already brought up to the hero of what the hero told them. Not saved: at worst said once more.
const broughtUp = new Set<string>();
export const awaitingWord = (c: Colonist, p: Player) => !!threads.get(threadKey(c, p))?.awaitingWord;

const COLD = -10, WARM = 20;
const PROMISE = /\b(i(?:'|’)?ll (?:see|deal|handle|take care|look|sort|put|clear|go|stop|drive)|i will (?:see|deal|handle|take care|clear|sort|stop|drive)|leave it (?:to|with) me|you have my word|i promise|i swear|consider it done)\b/i;
const GREETING = /^(?:hi|hiya|hello|hey|hail|greetings|howdy|good (?:morning|day|evening|afternoon)|morning|evening|well met)\b[\s,!.]*/;
const KIN_WORDS = /\b(?:family|kin|kids?|child(?:ren)?|husband|wife|sons?|daughters?|mother|father|parents?|brothers?|sisters?|siblings?|married)\b/;
const TRADES = "farmer|farmhand|smith|blacksmith|baker|artisan|lumberjack|woodcutter|builder|hunter|forager|miner|potter|craftsman|crafter|carpenter|mason|weaver";
const ABOUT = /\bwho is\b|\bwho's\b|\bthink of\b|\btell me about (?!your)|\bwhat about (?!your)|\bdo you know\b|\bwhat'?s \w+ like\b|\bhow(?:'s| is) \w+\??$/;
// Words that do something, so they must be plain: the hero's own regret, or sympathy with a loss.
const COMFORT = /\bsorry for your loss\b|\bcondolences\b|\bsorry (?:about|to hear (?:about|of)|for) (?:your|the (?:death|loss)|what happened to (?:your|him|her|them))\b|\b(?:he|she|they) (?:is|are|rests?) (?:at peace|in a better place|with the saints)\b/;
const APOLOGY = /^(?:(?:look|listen|please|well|oh|ah|hey|and|truly)[,\s]+)?(?:i(?:'m| am) (?:so |very |truly |really |deeply )?sorry(?![^.!]*\b(?:but|to (?:bother|trouble|interrupt)|for your|to hear|(?:you|he|she|they)(?:'re| are|'s| is) )\b)(?:[.!,]|$| for (?:what|how|my|being|the)\b| that i\b| i (?:was|did|said|spoke)\b| about (?:what i|how i|before|earlier|yesterday|that)\b)|(?:please )?forgive me[.!]*$|i apologi[sz]e\b|my apologies[.!]*$|i was wrong\b|i (?:should not|shouldn't|never should) have\b)/;
const THANKS = /^(?:(?:oh|well|ah)[,\s]+)?(?:thank(?:s| you| ye)|many thanks|my thanks|much obliged)\b/;
const OFFER = /\blet me (?:help|lend)\b|\b(?:can|could|may) i help\b|\bhow can i help\b|\bwhat can i do (?:for|to help)\b|\banything i can do\b|\b(?:need|want) (?:a hand|any help|some help)\b/;
// "Could you work at the bakery?", "I need you in the mine": a change of job, asked for.
const JOB_ASK = /\b(?:could|can|would|will) you (?:please )?(?:go (?:and )?|come (?:and )?|start )?(?:work(?:ing)?|help(?: out)?(?! me| us)|serve|take (?:a |the )?(?:post|place|job|work))\b.{0,12}\b(?:at|in|on|as)\b|\bi (?:need|want) you (?:to work )?(?:at|in|on|as) (?:the|a|an|my|our)\b|\b(?:go|come) (?:and )?work (?:at|in) the\b/;
const JOB_YES = /^(?:yes|aye|please|do)?[\s,]*start there\b/;
const PEACE = /\b(?:make|making) (?:your )?(?:peace|up)\b(?! your mind)|\bbury (?:the|your) (?:hatchet|quarrel)\b|\b(?:settle|end|stop|drop|forget) (?:this|that|the|your|it) ?(?:quarrel\w*|feud|fight\w*|argument)\b|\bforgive (?!me\b)(?:him|her|them|each other|[a-z]+)\b|\bstop (?:quarrel|feud|fight)ing with\b/;
const LEAD = /\b(?:anything|something) (?:useful|worth (?:knowing|a look|seeing|finding))\b|\b(?:any|got a|have a) (?:tips?|leads?|advice)\b|\bwhat should i (?:look (?:out )?for|know)\b|\b(?:know|heard) (?:of )?(?:any|a) (?:ore|iron|gold|treasure|caves?|place worth)\b|\bwhere (?:can|could|might) i find (?:ore|iron|gold|treasure|caves?)\b/;
export const SORRY_LOSS = "I am sorry for your loss.", SORRY_DEED = "I am sorry for what I did.";
// What a typed line asks for. With `names` (the people the speaker knows, peopleNames()), a question is about a person
// only when it names one or says her / him: "what do you think of the lord?" is left to free chat.
export function understand(text: string, thread: { awaitingWord?: boolean; names?: string[] }): MoveKind {
  const full = text.trim().toLowerCase().replace(/’/g, "'");
  if (thread.awaitingWord) {
    if (/\b(my word|i promise|i swear|yes|yeah|aye|i will|of course|on my honou?r)\b/.test(full) && !/\b(not|can'?t|cannot|won'?t|no|nay)\b/.test(full)) return "promise";
    if (/\b(no|not|nay|never|can'?t|cannot|won'?t)\b/.test(full)) return "noPromise";
  }
  if (JOB_YES.test(full)) return "jobYes";
  if (JOB_ASK.test(full)) return "jobAsk";
  if (COMFORT.test(full)) return "comfort";
  if (APOLOGY.test(full)) return "apologise";
  if (PEACE.test(full)) return "peace";
  if (LEAD.test(full)) return "lead";
  if (THANKS.test(full) && !full.includes("?")) return "thanks";
  if (PROMISE.test(full)) return "promiseAsk";
  if (OFFER.test(full)) return "offer";
  if (/^(?:and )?how do you do\b/.test(full)) return "mind";
  // "Hello Edda, how are you?" asks how they are; "Greetings, friend" and "Good morning, Edda." only greet.
  const names = (thread.names ?? []).map((n) => n.toLowerCase());
  let s = full;
  const g = GREETING.exec(s);
  if (g) {
    let rest = s.slice(g[0].length).replace(/^(?:(?:my )?friends?|there|to you|all|sir|madam|neighbou?r)\b[\s,!.]*/, "");
    // The full name before the first name: "hello edda thatcher" loses both words.
    for (const n of [...names].sort((a, b) => b.length - a.length)) if (rest.startsWith(n) && !/^[a-z]/.test(rest.slice(n.length))) { rest = rest.slice(n.length).replace(/^[\s,!.]*/, ""); break; }
    // What follows the greeting is only a way of addressing them ("little one", "old friend"): still a greeting.
    if (!/[a-z]/.test(rest) || (!rest.includes("?") && rest.split(/\s+/).length <= 3 && !/^(?:i|i'm|my|how|what|who|where|why|any|tell)\b/.test(rest))) return "greet";
    s = rest;
  }
  const named = names.some((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(s));
  // Questions about the model, the game or the machine: a short in-world deflection.
  if (/\b(?:ai|a\.i\.|llm|chatbot|chat ?gpt|language model|my model|the model|ollama|qwen|gemma|npc|video ?game|this game|robot|computer|program(?:med)?|are you (?:real|human|a bot))\b/.test(s)) return "meta";
  // "Sure.", "Yes, go on": take up what the villager was telling.
  if (/^(?:sure|yes|yeah|yep|aye|ok(?:ay)?|please|do tell|go ahead|i'?d like that|i would)\b[\s,.!]*(?:go on|tell me|please)?[.!]*$/.test(s)) return "more";
  if (/\bwhere (?:did you (?:say you )?grow up|did you say you (?:grew up|were born|were raised|are from|came from)|were you (?:born|raised)|are you from|do you come from)\b|\bwhat was your childhood\b|\bwho are you[?!.]*$|\btell me (?:(?:something|a bit|a little|more) )?about (?:yourself|you)\b|\bwhat(?:'s| is) your name\b|\bintroduce yourself\b/.test(s)) return "self";
  if (/\bthink (?:of|about) me\b|\bmake of me\b|\bfeel about me\b|\bdo you (?:like|trust|hate|mind) me\b|\bwhat am i to you\b|\bare we friends\b|\bhow do (?:we|i) stand\b/.test(s)) return "opinion";
  if (WORLD.test(s)) return "lore";
  if (/\b(remember|what did (?:i|we)|did i (?:just )?(?:tell|say)|talk(?:ed)? about|what do you know (?:about|of) me|do you know me)\b/.test(s)) return "memory";
  if (/^(tell me more|go on|keep going|continue|and( then)?\??$|say more|what else|anything else|what happened|more\??$)/.test(s) || /\bmore about\b/.test(s)) return "more";
  if (/^where\b|\bwhich (?:way|direction)\b|\bwhere (?:is|are|was|can)\b|\bhow far\b|\bhow (?:do|can|would) i (?:get|find)\b/.test(s)) return "where";
  if (/\bward ?stones?\b|\bsaints?\b|\bgods?\b|\bdemons?\b|\bcrusade\b|\bchurch\b|\bvigil\b|\bkings?\b|\bwardens?\b|\babbey\b/.test(s)) return "lore";
  if (/^why\b|\bwhy (?:is|are|do|does|would|should)\b|^how come\b|\bwhat'?s so (?:bad|wrong|important|special)\b/.test(s)) return "why";
  if (/\bfavou?rite\b|\bafraid\b|\bfears?\b|\bscares?\b|\bhope\b|\bwish\b|\bdream\b|\bwork is done\b|\bspare time\b|\bfor fun\b|\bpray\b|\blike to eat\b/.test(s)) return "taste";
  if (KIN_WORDS.test(s)) return "family";
  // "What does she do?", "Is he kind?": a question about the one just spoken of.
  if (thread.names ? named || ((ABOUT.test(s) || /^(?:what|how|is|does|did|was|where)\b.*\b(?:she|he|her|him)\b.*\?\s*$|^(?:and )?(?:she|he)\b.*\?\s*$/.test(s)) && /\b(her|him|them|she|he|they)\b/.test(s)) : ABOUT.test(s)) return "person";
  if (/\b(?:don'?t|do not|can'?t|cannot)\b.*\b(?:get on|get along|like|stand|trust)\b|\b(?:rivals?|quarrel\w*|dislike|hate|enem(?:y|ies))\b/.test(s)) return "rivals";
  if (/\bfriends?\b|\bclose to\b|\bget (?:on|along) with\b/.test(s)) return "friends";
  if (/\bnews\b|\bhappen|\bheard\b|\brumou?r|\bgossip\b|\blately\b|\bwhat'?s new\b|\bwhat'?s going on\b|\bthe latest\b|\bword (?:from|of)\b|\banything (?:interesting|new)\b/.test(s)) return "news";
  if (/\bhow are (?:you|things)\b|\bhow have you been\b|\bhow (?:do you )?fare|\bfaring\b|\btroubl|\bon your mind\b|\bworr|^(?:are you |you )?(?:ok(?:ay)?|all ?right|alright)[?!.]*$|\bare you (?:ok(?:ay)?|all ?right|alright)\b|\beverything (?:ok(?:ay)?|all ?right|alright)\b|\bare you well\b|\bwhat'?s (?:wrong|the matter)\b|\bsomething (?:wrong|the matter)\b|\bbother|\bails? you\b|\bhow goes it\b|\bhow(?:'s| is) (?:it|life)\b/.test(s)) return "mind";
  if (/\bwork\b|\btrade\b|\bjob\b|\bdo you do\b|\bfor a living\b/.test(s) || new RegExp(`^are you an? (?:${TRADES})\\b`).test(s)) return "job";
  if (/^(i|i'm|im|i've|i'd|my)\b/.test(s)) return "react";
  if (/^(?:what|who) (?:is|are|was|were) (?!you\b|your\b|that\b|this\b|it\b|there\b)|^(?:tell me|what do you know) about (?!you\b|your\b)|^explain\b/.test(s)) return "lore";
  return "other";
}
// Worth asking the model about: nothing found, or only a word in passing ("That means a lot to me, friend.") in a line
// that asks nothing.
const PASSING = new Set<MoveKind>(["job", "friends", "rivals", "news", "family", "taste", "mind"]);
export const unclear = (said: string, move: MoveKind) => move === "other" || move === "react"
  || (PASSING.has(move) && !said.includes("?") && !/^(?:and |so |now |well,? |please,? )*(?:tell|say|speak|talk|any|what|who|where|when|why|how|do|does|did|is|are|can|could|would|will|have|has|got)\b/i.test(said.trim()));
// The people a villager could be asked about: everyone of their clan, by full name and by first name ("How is Bram?").
const neighbours = (c: Colonist) => [...colonists.values()].filter((o) => o.person && o !== c && (o.clan ?? 0) === (c.clan ?? 0));
export const peopleNames = (c: Colonist) => [...new Set(neighbours(c).flatMap((o) => [o.person!.name, firstNameOf(o.person!.name)]))];
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The neighbour a line names: the full name first, else a first name only one neighbour has. `which`: a first name
// several share, said without the family name.
function personIn(c: Colonist, said: string): { who?: Colonist; which?: string } {
  const near = neighbours(c), says = (n: string) => new RegExp(`\\b${escapeRe(n)}\\b`, "i").test(said);
  const full = near.find((o) => says(o.person!.name));
  if (full) return { who: full };
  let which: string | undefined;
  for (const o of near) {
    const first = firstNameOf(o.person!.name);
    if (!says(first)) continue;
    if (near.filter((x) => firstNameOf(x.person!.name) === first).length === 1) return { who: o };
    which ??= first;
  }
  return { which };
}

const list = (names: string[]) => names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
const KIN: Record<string, string> = { spouse: "I am married to", partner: "My partner is", child: "My child is", parent: "My parent is", sibling: "My sibling is" };
const WORK: Record<string, string> = { farmer: "I work the fields", farmhand: "I do the heavy work about the place", artisan: "I work at my craft", lumberjack: "I fell timber", builder: "I build", hunter: "I hunt", forager: "I gather what grows wild" };
// The same, said of someone else: "works the fields", "does the heavy work".
const theirWork = (kind: string) => (WORK[kind] ?? "I do what needs doing").replace(/^I (\w+)/, (_, v: string) => (v === "do" ? "does" : v + "s")).replace(/\bmy\b/g, "their");

// Opinion reasons are written about the villager ("you lent them a hand"); say them as the villager would.
const SAID: Record<string, string> = { "a friendly conversation": "we talked as friends", "an unkind word": "you spoke unkindly to me", "married you": "we married" };
export const recall = (reason: string) => SAID[reason] ?? reason.replace(/\bthem\b/g, "me").replace(/\btheir\b/g, "my").replace(/\bthey\b/g, "I");
// The latest thing that moved them enough to bring up.
const lastDeed = (c: Colonist) => (c.person?.village?.reasons ?? []).find((r) => !r.text.startsWith("heard") && Math.abs(r.d) >= 4);

const INSULT = /\b(?:you(?:['’]re| are)?|you old|what an?)\b[^.!?]{0,20}\b(?:idiot|fool|stupid|dumb|ugly|miserable|pig|cow|hag|liar|useless|lazy|worthless|coward|rat|wretch|smell\w*|stink\w*)\b|\bshut up\b|\bgo away\b|\bnobody (?:likes|cares about) you\b/i;
// A line with no word anyone would use in talk ("purple monkey dishwasher", "asdfgh").
const PLAIN = /\b(?:i|me|my|you|your|we|it|is|are|was|the|a|an|to|of|and|in|on|that|this|not|no|yes|ok|okay|so|well|oh|ah|hm+|thanks?|sorry|bye|nice|good|fine|great|lovely|weather|day|morning|night|evening|sure|right|whatever|really|indeed|maybe|cold|warm|hot|rain|wow|ha|cool)\b/i;
const nonsense = (t: string) => !PLAIN.test(t) && !GREETING.test(t.toLowerCase());
// "Where are we?", "What country is this?": the realm (lore 'ashwick'), not the news.
const WORLD = /\bwhere (?:are we|am i|is (?:this|here|the village|this village))\b|\bwhere in the world\b|\b(?:what|which) (?:country|kingdom|realm|land)\b|\bwhat (?:is )?this place\b|\bwhere do you live\b/;
// The news this person knows that the question is about ("where are the bandits": the camp, not the wolves).
const SUBJECT: [RegExp, string][] = [[/\b(?:bandits?|camps?|outlaws?)\b/, "camp"], [/\b(?:wolves|wolf|pack)\b/, "wolves"], [/\b(?:raid\w*|orcs?|attack\w*)\b/, "raid"], [/\b(?:food|hung\w*|stores?|starv\w*|eat)\b/, "food"], [/\b(?:cold|fuel|firewood|fires?|hearths?|freez\w*)\b/, "cold"], [/\b(?:homes?|houses?|homeless|roofs?)\b/, "homes"], [/\b(?:quarrel\w*|feud|speaking terms)\b/, "quarrel"], [/\b(?:wedding|wed|married)\b/, "wedding"], [/\b(?:festival|feast|contest)\b/, "festival"], [/\b(?:dead|died|death|killed|murder\w*|funeral)\b/, "death"]];
const GENERIC = new Set(["where", "there", "here", "about", "around", "which", "their", "these", "those", "north", "south", "east", "west", "from", "that", "this", "what", "have", "does", "with", "near", "close"]);
function aboutTiding(c: Colonist, said: string): Tiding | undefined {
  const known = tidingsKnownBy(c), s = said.toLowerCase();
  const kind = SUBJECT.find(([re]) => re.test(s))?.[1];
  const byKind = kind ? known.find((t) => t.kind === kind) : undefined;
  if (byKind) return byKind;
  const q = (s.match(/[a-z]{4,}/g) ?? []).filter((w) => !GENERIC.has(w)).map((w) => w.replace(/s$/, ""));
  return known.find((t) => q.some((w) => t.what.toLowerCase().includes(w)));
}
// A piece of lore this person would know, matched to what was asked.
// `told`: lore already given in this talk is not given again (asked "more", then "why", it was said twice).
function loreFor(c: Colonist, ids: string[], question = "", told?: string): LoreEntry | undefined {
  const devout = c.person?.village?.trait === "devout";
  const knows = (l: LoreEntry) => l.knownBy === "all" || (l.knownBy === "devout" && devout);
  for (const id of ids) { const l = LORE.find((x) => x.id === id); if (l && knows(l) && l.id !== told) return l; }
  if (ids.length) return undefined;
  const q = new Set(question.toLowerCase().match(/[a-z]+/g) ?? []);
  let best: LoreEntry | undefined, score = 0;
  for (const l of LORE) {
    if (!knows(l)) continue;
    const n = l.keywords.filter((k) => q.has(k) || q.has(k + "s")).length;
    // On a tie the narrower entry wins: "the king" is lore 'king', not the whole kingdom.
    if (n > score || (n && n === score && best && l.keywords.length < best.keywords.length)) { best = l; score = n; }
  }
  return best;
}

function suggestions(c: Colonist, p: Player, th: Thread, move: MoveKind): string[] {
  const t = th.tidingId ? tidingById(th.tidingId) : undefined;
  if (th.awaitingWord) return ["You have my word.", "I can't promise that."];
  if (th.job) return ["Yes, start there.", "Never mind."];
  if (move === "mind" && th.mourned && inMourning(c) && !c.person?.village?.comfortedBy?.includes(p.profileKey)) return [SORRY_LOSS];
  const out: string[] = [];
  if (t && !t.ended && ["mind", "news", "more", "where", "why", "greet"].includes(move)) {
    if (canPromise(t)) out.push("I'll deal with it.");
    if (move !== "where" && ["camp", "raid", "wolves", "news"].includes(t.kind)) out.push("Where is that?");
    if (move !== "why") out.push("Why does it matter?");
  } else if (move === "family") out.push("And your friends?");
  else if (move === "friends") out.push("Is there anyone you don't get on with?");
  else out.push("What's on your mind?");
  if (offeredRequest(c) && ["mind", "offer"].includes(move) && !(t && canPromise(t))) out.unshift("I'll see to it.");
  if (out.length < 3 && newsFor(c, p.profileKey)) out.push("Any news?");
  if (out.length < 3 && (c.person?.village?.opinion ?? 0) >= WARM && move !== "lead") out.push("Know anything worth a look?");
  if (out.length < 2) out.push("Tell me about your family.");
  // Not a question already asked in this talk.
  return [...new Set(out)].filter((x) => !th.asked?.includes(understand(x, {}))).slice(0, 3);
}

// One exchange. `known` lets tests and the game share it: it only reads and updates the world's talk records.
// `meant`: what the model took a line for that the patterns do not know (llm/meaning.ts).
export function converse(c: Colonist, p: Player, said: string, meant?: Meaning | null): Reply {
  const key = threadKey(c, p);
  const th: Thread = threads.get(key) ?? { turns: 0 };
  threads.set(key, th);
  const v = villagerView(c), opinion = v?.opinion ?? 0, hero = p.profileKey;
  const persona = personaOf(c.id, c.person, v?.trait === "devout");
  let move = understand(said, { awaitingWord: th.awaitingWord, names: peopleNames(c) });
  // "Ok." / "Alright." after talk about themselves only takes it in: it does not ask for the news or the lore.
  if (move === "more" && /^(?:ok(?:ay)?|alright|all right|right|i see|fair enough|hm+)[.!]*$/i.test(said.trim()) && th.last && !["greet", "mind", "news", "more", "where", "why", "lore"].includes(th.last)) move = "other";
  const guessed = !!meant && unclear(said, move);
  if (guessed) {
    if (meant === "promise") { if (canPromise(tidingById(th.tidingId ?? 0)) || offeredRequest(c)) move = "promiseAsk"; }
    else if (meant === "comfort" || meant === "apologise" || meant === "threat") move = "unsure";
    else if (meant !== "chat" && meant !== "bye") move = meant;
  }
  const wordOn = th.wordOn, job = th.job;
  th.awaitingWord = false; th.wordOn = undefined; th.job = undefined;
  let note = "";
  const credit = (worth: number, reason: string) => { note ||= creditTalk(c, worth, reason); };
  th.turns++;
  const last = th.last, told = (th.loreTold ??= []);
  th.asked = [...(th.asked ?? []), move].slice(-20);
  // Anything lasting the hero says about themselves is kept, whatever else the line was ("Hello! I'm from the coast.").
  const before = (memoryOf(c)?.heroFacts ?? []).filter((x) => x.hero === hero).map((x) => toldAs(x.text)).filter((x): x is string => !!x);
  const about = move === "react" ? undefined : heroFact(said);
  if (about && opinion > COLD) credit(1, "you told them about yourself");
  if (about && c.person) addTalkFacts(c, p, { selfClaims: [], heroFacts: [`The hero said: ${about}`] });
  const topic = () => (th.tidingId ? tidingById(th.tidingId) : undefined);
  const done = (line: string, more: Partial<Reply> = {}): Reply => (th.last = move, { move, line, suggest: suggestions(c, p, th, move), ...(th.tidingId ? { tidingId: th.tidingId } : {}), ...(note ? { note } : {}), ...more });
  const tell = (t: Tiding) => { th.tidingId = t.id; if (!t.told.includes(hero) && (move === "mind" || move === "news")) credit(1, "you listened to what worried them"); markTold(t, hero); return tellingLine(t, c); };
  // Lore as an answer: its first two sentences, with "Met the king? Never" for a question about the villager, and only
  // a reminder when it was told already in this talk. The model gets the whole entry as background.
  const loreReply = (l: LoreEntry) => {
    const parts = l.text.match(/[^.!?]+[.!?]+/g) ?? [l.text], again = told.includes(l.id);
    const personal = /\b(?:have|did) you (?:ever )?(?:met|seen|been|visited|fought|gone)\b/i.test(said) ? "Not me, never. " : "";
    th.loreId = l.id; told.push(l.id); if (told.length > 20) told.shift();
    return done(personal + (again ? `As I said: ${parts[0].trim()}` : parts.slice(0, 2).join("").trim()), { loreId: l.id });
  };

  // Q7.14: the big things in their life. Asked outright, the one that weighs most; a rescue of the last day comes up unasked.
  if (ASKS_LIFE.test(said) && opinion > COLD && !["promise", "comfort", "apologise", "meta"].includes(move)) {
    move = "memory";
    const e = lifeAnswer(c, said, p);
    if (e) credit(1, "you asked about their life");
    const line = e && lifeLine(e, hero), again = !!line && !!th.lifeTold?.includes(line);
    if (line) th.lifeTold = [...(th.lifeTold ?? []), line].slice(-8);
    return done(line ? (again ? "As I said: " : "") + line : "Nothing to make a tale of. Quiet years, thank the Saint.");
  }
  if (/\b(?:(?:were|are|did) you (?:get )?(?:badly )?(?:hurt|harmed|wounded|injured|all ?right|frightened|scared)|did it (?:hurt|bite))\b/i.test(said)) {
    const e = savedBy(c, hero);
    if (e && gameDay() - e.day < 7) return done("More frightened than hurt. It would have been worse without you.");
  }
  if (move === "promise") {
    const req = wordOn === "request" ? offeredRequest(c) : undefined;
    if (req) { acceptRequest(req, true); credit(1, "you gave them your word"); return done("Then I will hold you to it. It is in your journal."); }
    const t = topic();
    if (t && promiseOn(t, hero, c.id)) { credit(1, "you gave them your word"); return done("Then I will hold you to it. Saint Perren hear you."); }
    return done("That matter is already settled.");
  }
  if (move === "noPromise") return done("Better an honest no than a word you cannot keep.");
  if (move === "promiseAsk") {
    // Their own favour when that was the last thing spoken of, else the trouble just told, else the one the line names.
    const open = topic(), named = aboutTiding(c, said), t = canPromise(named) ? named : canPromise(open) ? open : undefined;
    if (offeredRequest(c) && (wordOn === "request" || !t)) { th.awaitingWord = true; th.wordOn = "request"; return done("You mean it? Then do I have your word?"); }
    if (t) { th.tidingId = t.id; markTold(t, hero); th.awaitingWord = true; return done("You mean it? Then do I have your word?"); }
    return done("It is good of you to say so.");
  }
  if (move === "unsure") {
    // Only a guess: they ask, and the button says it plainly.
    if (meant === "comfort" && inMourning(c) && !c.person?.village?.comfortedBy?.includes(hero)) return { ...done("Do you mean the one I lost?"), suggest: [SORRY_LOSS], ask: true };
    if (meant === "apologise" && grievance(c)) return { ...done("Are you telling me you are sorry?"), suggest: [SORRY_DEED], ask: true };
    if (meant === "threat") return done("Is that a threat?");
    return done(opinion <= COLD ? "Hm." : "It is good of you to say so.");
  }
  if (move === "comfort") {
    const mourning = inMourning(c);
    if (comfort(c, hero)) return done("Thank you. It helps to hear it said.");
    return done(mourning ? "You told me so before, and I was glad of it." : "It is kind of you, but I am not grieving.");
  }
  if (move === "apologise") {
    const g = grievance(c);
    if (g) { apologise(c); return done(opinion <= COLD ? `You mean this: ${recall(g.text)}. Words come easily, but I heard you.` : `You mean this: ${recall(g.text)}. Then let us put it behind us.`); }
    return done(c.person?.village?.reasons.some((r) => r.sorry) ? "You have said so. Let me see it in what you do." : "There is nothing to forgive.");
  }
  if (move === "thanks") { if (opinion > COLD) credit(1, "you thanked them"); return done(opinion <= COLD ? "Hm." : "You are welcome."); }
  if (move === "lead") {
    if (opinion < WARM) return done(opinion <= COLD ? "If I did, I would not tell you." : "If I knew you better, I might have something for you.");
    const lead = leadFrom(c, p);
    return done(lead ? `${lead} It is marked in your journal.` : "Nothing more that I know of. Ask me again another day.");
  }
  if (move === "jobAsk") {
    const j = jobAsked(c, said);
    if (!j) return done("I know of no place there that needs me.");
    const no = jobRefusal(c, j);
    if (no) return done(no);
    th.job = j;
    return { ...done(`${j.name}? ${j.love > 0 ? "I would like that." : "I could do that."} Shall I start?`), suggest: ["Yes, start there.", "Never mind."], ask: true };
  }
  if (move === "jobYes") {
    if (!job) return done("Start where?");
    const why = takeJob(c, job);
    return done(why ? `It cannot be done: ${why}.` : `Then I will go there now. ${job.name} it is.`);
  }
  if (move === "peace") {
    const r = makePeace(c, p, personNamed(c, said));
    if (r.result === "none") return done("I have no quarrel with anyone.");
    if (r.result === "again") return done("I have given you my answer for today.");
    return done(r.result === "yes" ? `You are right. I will go to ${r.with} and shake hands on it.` : `With ${r.with}? Not yet. I would have to think more of you before I did that for you.`);
  }
  if (move === "offer") {
    if (opinion > COLD) credit(1, "you offered your help");
    const req = offeredRequest(c);
    if (req) { th.wordOn = "request"; return { ...done(`There is something. ${requestAskText(req).split("\n")[0].replace(/^"|"$/g, "")}`), suggest: ["I'll see to it."], ask: true }; }
    if (v?.request) return done(`There is something. ${v.request.replace(/^(Asking|Your errand): /, "I could use a hand: ")}.`);
    const t = tidingsKnownBy(c).find((x) => canPromise(x));
    if (t && opinion > COLD) { th.tidingId = t.id; markTold(t, hero); return { ...done(`There is one thing. ${t.what} I would sleep better with it settled.`), suggest: ["I'll deal with it."], ask: true }; }
    return done(opinion <= COLD ? "I want nothing from you." : "It is good of you to ask. I have all I need today.");
  }
  if (move === "greet") {
    const owed = openPromise(hero, c.id);
    if (owed) { th.tidingId = owed.id; return done(`You gave me your word about this: ${owed.what} I have not forgotten.`); }
    if (opinion <= COLD) return done("What do you want?");
    const recent = lastDeed(c);
    // Something the hero told them in an earlier talk comes up again, once.
    const back = before.filter((x) => !broughtUp.has(`${key}:${x}`)).at(-1);
    if (th.turns === 1 && back && !(recent && Math.abs(recent.d) >= 10)) {
      broughtUp.add(`${key}:${back}`);
      return done(`${opinion >= WARM ? "It is good to see you." : "Good day to you."} I remember you told me ${back}.`);
    }
    const warm = th.turns === 1 && recent ? (recent.d > 0 ? ` I have not forgotten: ${recall(recent.text)}.` : ` I am still sore: ${recall(recent.text)}.`) : "";
    return done((opinion >= WARM ? "It is good to see you." : "Good day to you.") + warm);
  }
  if (move === "mind") {
    // Grief comes before the village's news, once.
    if (v?.mourning && !th.mourned) { th.mourned = true; const r = done("I am still mourning. Some days are easier than others."); return r.suggest[0] === SORRY_LOSS ? { ...r, ask: true } : r; }
    const saved = savedBy(c, hero);
    if (saved && gameDay() - saved.day <= 1 && !th.savedTold) { th.savedTold = true; th.lifeTold = [lifeLine(saved, hero)]; return done(lifeLine(saved, hero)); }
    const known = tidingsKnownBy(c), t = known.find((x) => !x.told.includes(hero)) ?? known[0];
    if (t) return done(th.tidingId === t.id ? "It is that same business that troubles me." : tell(t));
    if (v?.request) return done(`There is something. ${v.request.replace(/^(Asking|Your errand): /, "I could use a hand: ")}.`);
    if (v?.mourning) return done("Only the grief. It will pass, they tell me.");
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
    if (cur) { const l = loreFor(c, campLoreFor(cur), "", th.loreId); if (l) return loreReply(l); return done("That is all I know of it."); }
    const fresh = newsFor(c, hero);
    if (fresh) return done(tell(fresh));
    return done("There is not much more to tell.");
  }
  if (move === "where") {
    const t = aboutTiding(c, said) ?? topic() ?? tidingsKnownBy(c)[0];
    if (!t) return done("Where is what? Ask me what is on my mind first.");
    th.tidingId = t.id; markTold(t, hero);
    return done(`${tidingPlace(t, c)} It is marked in your journal.`);
  }
  if (move === "why") {
    // "Why are you so cold with me?" is about the hero, not the world.
    if (/\b(?:me|us)\b/i.test(said) && /\b(?:cold|cross|angry|upset|unkind|rude|unfriendly|sore|short|hate|dislike|don'?t like|so sharp)\b/i.test(said)) {
      const hurt = (c.person?.village?.reasons ?? []).find((r) => !r.text.startsWith("heard") && r.d < 0);
      return done(hurt ? `You know why: ${recall(hurt.text)}.` : opinion <= COLD ? "You have done nothing yet to earn better." : "I bear you no ill will.");
    }
    // "Why not?" / "Why don't you like him?" after talk of a neighbour: their own reasons, free talk with the model on,
    // not the news still open from before.
    if ((last === "person" || last === "rivals" || last === "friends") && !/\b(?:matter|news|bandits?|camp|wol(?:f|ves)|raid\w*|sheep|danger\w*)\b/i.test(said)) { move = "other"; return done(last === "friends" ? "We just get on, that is all." : "Some people rub each other the wrong way. That is all."); }
    const t = topic();
    // Why a bandit camp matters is plain to anyone, before any lore: "the Crusade" is no answer to that.
    if (t && WHY[t.kind]) return done(t.ended ? "It is over now, so it hardly matters." : WHY[t.kind]!);
    if (t && t.kind === "camp" && !t.ended && !told.includes("camp-why")) { told.push("camp-why"); return done("Bandits that close rob whoever is on the road, and they could come for our stores."); }
    const l = t ? loreFor(c, campLoreFor(t), "", th.loreId) : th.loreId ? undefined : loreFor(c, [], said);
    if (l) return loreReply(l);
    if (t && th.loreId) return done("I have told you all I know of why it matters.");
    if (last === "taste") return done("I could not say why. I just like it.");
    return done(/\b(?:care|bother)\b/i.test(said) ? openAnswer(said, { persona, trait: v?.trait, opinion, kind: String(c.kind), child: c.person?.child, turn: th.turns }) : "Why? That is how things are. I never found the reason for it.");
  }
  if (move === "lore") {
    const l = WORLD.test(said.toLowerCase()) ? LORE.find((x) => x.id === "ashwick") : loreFor(c, [], said);
    return l ? loreReply(l) : done("That is a question for a priest, not for me.");
  }
  // What they once made up about their own past (llm/speak.ts) is their answer from then on, model on or off.
  const kept = ["family", "self", "taste", "job", "other"].includes(move) ? memoryOf(c)?.selfClaims?.find((x) => sameTopic(x, said)) : undefined;
  if (kept) return done(`As I told you, ${kept.replace(/^(?!I\b)./, (x) => x.toLowerCase())}`);
  if (move === "family") {
    const kin = v?.family ?? [];
    if (opinion <= COLD) return done("My family is my own business.");
    credit(1, "you asked after their family");
    if (!kin.length && /\b(?:parents?|mother|father|mum|mom|dad)\b/i.test(said)) return done("My parents are long gone. I do not talk of them much.");
    const gone = lifeOfVillager(c).filter((e) => e.kind === "lost").at(-1);
    if (!kin.length && gone) return done(lifeLine(gone));
    if (!kin.length) return done(v?.sweetheart ? `No family to speak of yet, but there is ${v.sweetheart.name}.` : "I have no family here.");
    const lost = lifeOfVillager(c).filter((e) => e.kind === "lost").at(-1);
    const known = kin.slice(0, lost ? 3 : 4).map((k) => `${KIN[k.rel ?? ""] ?? "There is also"} ${k.name}.`).join(" ") + (lost ? ` ${lifeLine(lost)}` : "");
    const askedChild = /child|son|daughter|kids?\b/i.test(said) && !kin.some((k) => k.rel === "child");
    const plans = askedChild && /\b(?:plan\w*|want\w*|hop\w*|think\w*|ever|one day|someday)\b/i.test(said);
    const askedParent = /\b(?:parents?|mother|father|mum|mom|dad)\b/i.test(said) && !kin.some((k) => k.rel === "parent");
    return done((plans ? "No children yet. I have not thought that far ahead. " : askedChild ? "I have no children. " : askedParent ? "My parents are not here; I do not talk of them much. " : "") + known);
  }
  if (move === "friends" || move === "rivals") {
    if (opinion <= COLD) return done(move === "friends" ? "Why would I tell you that?" : "That is between me and them.");
    const people = (move === "friends" ? v?.friends : v?.rivals) ?? [];
    if (!people.length) return done(move === "friends" ? "I get on with most, but I would not call anyone close." : last === "friends" ? "Nobody. As I said, I get on with most." : "I have no quarrel with anyone.");
    th.person = people[0].name;
    return done(move === "friends" ? `${list(people.map((x) => x.name))}. Good company.` : `${list(people.map((x) => x.name))}. We do not see eye to eye.`);
  }
  if (move === "person") {
    const { who: named, which } = personIn(c, said);
    if (which) return done(`Which ${which}? There is more than one.`);
    // "Was he strict?" right after talk of their father is not about the neighbour spoken of three turns back.
    const name = named?.person!.name ?? (/\b(her|him|them|she|he|they)\b/i.test(said) && ["person", "friends", "rivals"].includes(last ?? "") ? th.person : undefined);
    // "What does she do?" with nobody spoken of yet: free chat, not a puzzled "by that name".
    if (!name && !named && (!/\bwho is\b|\btell me about\b|\bdo you know\b/i.test(said) || th.person)) move = "other";
    else if (!name) return done("I do not know anyone by that name.");
    else {
    const again = th.person === name && /think of/i.test(said);
    th.person = name;
    // What they once remarked about this neighbour (llm/remarks.ts) comes up again, model on or off.
    // Not for someone who has since died or left ("her" can still mean them).
    const remark = [...colonists.values()].some((o) => o !== c && (o.clan ?? 0) === (c.clan ?? 0) && o.person?.name === name) && opinion > COLD && !/\b(?:well|how|all right|alright|work|job|trade|living)\b/i.test(said) ? memoryOf(c)?.remarks?.filter((x) => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(x)).at(-1) : undefined;
    // Said once in a talk, not tacked on to every answer about them.
    const aside = remark && !th.remarked?.includes(remark) ? ` As I said: ${remark}` : "";
    if (aside) (th.remarked ??= []).push(remark!);
    if (again) {
      if (remark) return done(`As I said: ${remark}`);
      if (v?.rivals?.some((x) => x.name === name)) return done("Not much, if I am honest. I keep out of the way.");
      if (v?.friends?.some((x) => x.name === name) || v?.family?.some((x) => x.name === name)) return done("The world is better with them in it.");
      return done("I have no strong feeling either way.");
    }
    // "What does Bram do?" / "What does she do?": their work, as this villager would put it.
    const them = named ?? [...colonists.values()].find((o) => o !== c && (o.clan ?? 0) === (c.clan ?? 0) && o.person?.name === name);
    if (them && /\bwhat (?:does|do) \w+ do\b|\b(?:work|job|trade)\b|\bfor a living\b/i.test(said))
      return done(them.person!.child ? `${name} is too young for proper work.` : `${name} ${theirWork(them.kind)}.`);
    const kin = v?.family?.find((x) => x.name === name);
    // "Is Bram well?" / "How is Bram?": the answer says how they are, as far as this villager can tell.
    const how = /\b(?:well|how is|how's|all right|alright)\b/i.test(said) ? ` ${name} is ${(named?.hp ?? 1) < (named?.maxHp ?? 1) * 0.5 ? "badly hurt, I fear" : "well enough, as far as I know"}.` : "";
    if (kin) return done((kin.rel === "spouse" ? `${name} and I are married.` : `${name} is my ${kin.rel ?? "kin"}.`) + how + aside);
    if (v?.friends?.some((x) => x.name === name)) return done(`${name} is a good friend to me.` + how + aside);
    if (v?.rivals?.some((x) => x.name === name)) return done(opinion <= COLD ? `${name}? Ask someone else.` : `${name} and I do not get on.`);
    // "Is he a hard worker?": nothing on record, so free talk about them with the model on.
    if (!named && !how && !aside) { move = "other"; return done(`${name}? I could not say, I hardly know them.`); }
    return done(`${name}? ${["We nod in passing; I hardly know them.", "Only to say good day to.", "Not closely. Our paths seldom cross."][th.turns % 3]}` + how + aside);
    }
  }
  if (move === "job" && c.person?.child) return done("I am too young for proper work. I help where I am let.");
  // Asked again in the same talk: said as said before, not as news.
  if (move === "job") return done(`${th.asked.slice(0, -1).includes("job") ? "As I said, I" : "I"}${(WORK[c.kind] ?? "I do what needs doing").slice(1)}. ${v?.trait === "greedy" ? "It would pay better if I had my way." : "It keeps me fed."}`);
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
    const owed = openPromise(hero, c.id);
    if (owed && /\b(?:promise|word|swore|swear)\b/i.test(said)) return done(`You gave me your word about this: ${owed.what}`);
    const deeds = /for you|i done|did i do/i.test(said);
    if (th.told && !deeds) bits.push(`You told me: "${th.told}"`);
    const t = topic(); if (t && !th.told) bits.push(`We spoke of ${tidingTopic(t)}.`); else if (t && /talk/i.test(said)) bits.push(`And we spoke of ${tidingTopic(t)}.`);
    const heard = memoryOf(c)?.heroFacts?.filter((x) => x.hero === hero).at(-1)?.text;
    if (!bits.length && before.length) bits.push(`You told me ${before.slice(-2).join(", and ")}.`);
    else if (!bits.length && heard) bits.push(heard.replace(/^The hero/, "You"));
    const saved = savedBy(c, hero);
    if (saved && (deeds || !bits.length)) return done(`${lifeLine(saved, hero)}${bits.length ? ` ${bits[0]}` : ""}`);
    const reason = lastDeed(c);
    if (reason && /for you|i done|did i do/i.test(said)) bits.unshift(`I remember: ${recall(reason.text)}.`);
    return done(bits.join(" ") || "We have not spoken of much yet.");
  }
  if (move === "self") {
    // "Where did you grow up?" with nothing made up yet: no answer is a name and a trade.
    if (/\b(?:grow up|grew up|born|raised|from|childhood)\b/i.test(said)) return done("Oh, here and there. It was a long time ago.");
    const work = c.person?.child ? "I am too young for proper work" : WORK[c.kind] ?? "I do what needs doing";
    const spouse = v?.family?.find((k) => k.rel === "spouse");
    return done(`I am ${c.person?.name ?? "nobody much"}. ${work}${spouse ? `, and ${spouse.name} and I are married` : ""}.`);
  }
  if (move === "meta") return done("I do not follow you. That is talk from somewhere far off.");
  if (move === "opinion") {
    const r = (c.person?.village?.reasons ?? []).filter((x) => !x.text.startsWith("heard"));
    const good = r.find((x) => x.d > 0), bad = r.find((x) => x.d < 0), cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
    if (opinion <= COLD) return done(bad ? `Not much. ${cap(recall(bad.text))}, and I have not forgotten.` : "Not much, so far. You will have to earn better.");
    const saved = savedBy(c, hero);
    if (saved && opinion > COLD) return done(`${opinion >= WARM ? "I think well of you." : "Better than of most."} ${lifeLine(saved, hero)}`);
    if (opinion >= WARM) return done(good ? `I think well of you. ${cap(recall(good.text))}.` : "I think well of you.");
    return done(good ? `Well enough. ${cap(recall(good.text))}, and that counts for something.` : "I hardly know you yet. Give it time.");
  }
  if (move === "react") {
    th.told = said.trim().slice(0, 100);
    // Passing remarks ("I'm off to the mill") are remembered for this talk only.
    const lasting = heroFact(said);
    if (c.person && lasting) addTalkFacts(c, p, { selfClaims: [], heroFacts: [`The hero said: ${lasting}`] });
    return done(opinion >= WARM ? "Is that so? I am glad you told me." : "Is that so.");
  }
  move = "other";
  const me: Answerer = { persona, trait: v?.trait, opinion, kind: String(c.kind), child: c.person?.child, turn: th.turns };
  // In character, and offering something true rather than a dead end.
  // Something said rather than asked ("Nice weather today.") is taken in; "Tell me a joke." asks.
  if (!/\?\s*$/.test(said.trim()) && !/^(?:tell|sing|show|give|say|let|teach|what|who|where|when|why|how|do|does|did|is|are|can|could|would|will|have|has)\b/i.test(said.trim())) {
    // An insult is not agreed with ("Hm. Maybe so." to "You smell like a pig"), and nonsense is not understood.
    if (INSULT.test(said)) return done(opinion <= COLD ? "Mind your tongue." : opinion >= WARM ? "That was unkind." : "That is uncalled for.");
    if (nonsense(said)) return done("I do not follow you.");
    return done(opinion <= COLD ? "Hm." : opinion >= WARM ? ["Is that so? Well, well.", "Hm, I suppose so.", "Well, there it is."][th.turns % 3] : "Hm. Maybe so.");
  }
  // A question about the news just talked about ("Is it dangerous?"): no more than was told.
  if (topic() && !topic()!.ended && !knownAnswer(said, me) && (["mind", "news", "more", "where", "promise", "promiseAsk", "noPromise"].includes(last ?? "") || /\b(?:it|that|they|them|there|bandits?|wolf|wolves|camp|raid\w*|danger\w*)\b/i.test(said))) return done("That is all I know of it. If I hear more, I will tell you.");
  // An open question: an answer of their own (openAnswers.ts), and the news offered once in a talk if there is any.
  const answer = openAnswer(said, me);
  const offer = !th.offered && opinion > COLD && !!newsFor(c, hero);
  if (offer) th.offered = true;
  return done(answer + (offer ? " There is news here, though, if you want it." : ""));
}

// Promises come due at dawn (tidings.ts calls this): keeping or breaking your word moves the one you gave it to.
export function settlePromise(t: Tiding, kept: boolean) {
  const by = t.promise && colonists.get(t.promise.by);
  if (by) addOpinion(by, kept ? 10 : -10, kept ? "you kept your word to them" : "you broke your word to them");
  return by?.person?.name;
}
