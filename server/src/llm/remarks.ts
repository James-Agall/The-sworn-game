// Small everyday remarks about other villagers (OLLAMA-VOICE-2026-12-08.md, "Remarks about neighbours"): doings,
// habits, temper. Words only. Weighty matters stay the game's, and a remark once shown is kept to.
import { words } from "./knowledge.js";
import { KIN } from "./converse.js";
import { ordinary } from "./guard.js";

export interface Neighbour { name: string; work: string }   // work: "farmer Barn", or "child"
export interface RemarkInput { name: string; facts: string[]; family: string; substance?: string; heroSaid: string; talk: { hero: string }[]; people?: Neighbour[]; remarks?: string[] }

// Never said of another villager unless code-written text says it of them, and never kept.
const FORBIDDEN: RegExp[] = [
  /\b(?:die[sd]?|dying|dead|death|kill\w*|murder\w*|slain|drown\w*|buried|grave(?:s|yard)?|funeral|passed (?:away|on)|mourn\w*)\b/gi,
  /\b(?:hurt\w*|wound\w*|injur\w*|bleed\w*|bled|blood\w*|bruis\w*|bit(?:es?|ten)|attack\w*|beaten|limp\w*|broken?)\b/gi,
  /\b(?:sick\w*|ill|illness|unwell|poorly|ail\w*|fever\w*|plague|pox|cough\w*|abed|healer)\b|\ba cold\b|(?:\bnot|n['’]t)(?: \w+)? (?:well|himself|herself)\b|(?<=(?:['’]s|\bis|\bbe|\bbeen|\bkeeps?)(?: \w+)? )well\b/gi,
  /\b(?:stol\w*|steal\w*|thie\w*|theft|rob(?:s|bed|ber\w*)?|poach\w*|cheat\w*|swindl\w*|smuggl\w*|crime\w*|arrest\w*|jail\w*)\b/gi,
  /\b(?:danger\w*|trouble\w*|problem\w*|fire|flood\w*|wol(?:f|ves)|bandits?|raid\w*|demons?|bears?|outlaws?|monsters?|soldiers?|army)\b/gi,
  /\b(?:left|leaves?|leaving|gone|goes off|went|away|missing|vanish\w*|disappear\w*|r[au]n off|moved|moving|travel\w*)\b|(?:\bnot|n['’]t) been (?:seen|about|around)\b|\bstill (?:here|around|about|alive)\b/gi,
  /\b(?:sweetheart\w*|court(?:s|ing|ed)?|kiss\w*|affairs?|romance|fanc(?:y|ies|ied)|sweet on|lovers?|flirt\w*|in love|secret\w*|heart set on|bed)\b/gi,
  KIN,
  /\b(?:pregnan\w*|expecting|bab(?:y|ies)|twins|wedding|marr\w+|betroth\w*|famil(?:y|ies)|kin|spouse|bride|groom|widow\w*)\b/gi,
  /\b(?:quarrel\w*|argu\w*|fight\w*|fought|feud\w*|shout\w*|yell\w*|liar|lies|lied|lying|blam\w*|accus\w*|hate[sd]?|trust\w*|drunk\w*|spiteful|cruel|nasty)\b/gi,
  /\b(?:task\w*|errands?|favou?r|needs? (?:your |a |some )?(?:help|hand)|asked me to|wants you|you should)\b/gi,
  /\b(?:gifts?|gave|give[sn]?|presents?|owe[sd]?|lent|borrow\w*|paid|pays?)\b/gi,
  /\b(?:north|south|east|west|lives|living (?:in|at|by|near)|road|bridge|river|camps?|caves?|ruins?|forest|woods|hills?|valley|town|city|coast|nearby|close by|next door|far off|down by|over by|out past)\b/gi,
  /\b(?:\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|twenty|hundred|thousand|twice|thrice)\b/gi,
];
// A trade said of someone must be theirs.
const TRADES: [RegExp, RegExp][] = [
  [/\b(?:baker|bakery)\b/i, /bak/i], [/\b(?:black)?smith(?:y)?\b|\b(?:forge|anvil)\b/i, /smith|forge/i], [/\bmill(?:er)?\b/i, /mill/i],
  [/\b(?:weaver|loom)\b/i, /weav/i], [/\bfarm(?:er|hand)\b/i, /farm|barn/i], [/\b(?:lumberjack|woodcutter|fells)\b/i, /lumber/i],
  [/\b(?:hunter|hunts)\b/i, /hunt/i], [/\b(?:builder|mason|carpenter)\b/i, /build|mason|carpent/i], [/\b(?:priest|monk|nun)\b/i, /priest|church|monk/i],
  [/\b(?:innkeeper|tavern|brewer)\b/i, /inn|tavern|brew/i], [/\b(?:merchant|trader)\b/i, /merchant|trad|market/i],
  [/\b(?:soldier|guard|watchman|archer)\b/i, /soldier|guard|militia|barrack|archer/i], [/\bpotter\b/i, /potter/i], [/\btanner\b/i, /tann/i],
  [/\bbutcher\b/i, /butcher/i], [/\bfisher(?:man)?\b/i, /fish/i], [/\bshepherd\b/i, /shepherd|pasture/i], [/\bscribe\b/i, /scri/i],
];
// Tempers that cannot both be true of one person.
const OPPOSITES: [RegExp, RegExp][] = [
  [/\b(?:kind\w*|gentle|generous|sweet)\b/i, /\b(?:unkind|mean|stingy|selfish)\b/i],
  [/\b(?:cheerful|cheery|merry|jolly|happy)\b/i, /\b(?:glum|grumpy|sour|gloomy|miserable)\b/i],
  [/\b(?:quiet|shy)\b/i, /\b(?:loud|chatty|talkative|noisy)\b/i],
  [/\b(?:busy|hard-?working|diligent)\b/i, /\b(?:lazy|idle|slacks?)\b/i],
  [/\bearly\b/i, /\blate\b/i],
  [/\b(?:patient|calm)\b/i, /\b(?:impatient|short-tempered|hasty)\b/i],
  [/\b(?:tidy|neat|careful)\b/i, /\b(?:messy|careless|clumsy)\b/i],
];
const NOT = /\b(?:not|never|no|nothing|dislikes?)\b|n['’]t\b/i;
// What the hero puts in a villager's mouth that it may not simply agree to: rank, magic, the uncanny, a name or a place.
// Everyday words ("Is he a hard worker?" "Aye, Hew's a hard worker") may be taken up and kept like any small remark.
const LOADED = /^(?:witch\w*|queen|king|prince\w*|lord|lady|noble\w*|knight|duke|baron|earl|royal\w*|wizard|mage|sorcer\w*|magic\w*|spell|curse\w*|cursed|possess\w*|heretic\w*|spy|spie|traitor|outlaw|criminal|pirate|rich|wealthy|gold|treasure|saint|demon|devil|monster|dragon|elf|elve|dwarf|giant|ghost|vampire|werewol\w*|orc|goblin|undead)$/;
export const loaded = (w: string, heroSaid: string) => LOADED.test(w) || new RegExp(`(?<![.!?]\\s*|^)\\b${w.replace(/^./, (x) => x.toUpperCase())}\\b`).test(heroSaid.trim());
const SMALL_WORDS = new Set(["doing", "fine", "good", "well", "just", "know", "think", "much", "very", "really", "always", "alway", "never", "enough", "glad", "sure", "though", "these", "days", "with", "them", "they", "their", "that", "this", "there", "then", "lately", "been", "folk", "sort", "one"]);
const PRONOUN = /\b(?:he|she|him|her|his|hers)\b/i, THEY = /\b(?:they|them|their)\b/i;

export const sentencesOf = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean);
export const has = (t: string, name: string) => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t);
export const namedIn = (t: string, people: Neighbour[]) => people.filter((p) => has(t, p.name));
// Each sentence with the neighbours it is about: named in it, or "she" after one was named or asked about.
function about(out: string, i: RemarkInput): { t: string; who: Neighbour[] }[] {
  const people = i.people ?? [];
  let last = namedIn(`${i.heroSaid} ${i.substance ?? ""}`, people);
  if (!last.length) last = namedIn(i.talk.at(-1)?.hero ?? "", people);
  let spoken = false;   // a neighbour named in this reply, so "they" means them
  return sentencesOf(out).map((t) => {
    let who = namedIn(t, people);
    if (who.length) { last = who; spoken = true; }
    else if (PRONOUN.test(t) && !/\bmy\b/i.test(t)) who = last;
    else if (spoken && THEY.test(t)) who = last;
    return { t, who };
  });
}
const topical = (t: string, i: RemarkInput) => words(t).filter((w) => w.length >= 4 && !SMALL_WORDS.has(w) && !(i.people ?? []).some((p) => p.name.toLowerCase() === w));
function contradicts(t: string, before: string, i: RemarkInput): boolean {
  const side = (s: string, [a, b]: [RegExp, RegExp]) => (a.test(s) ? 1 : b.test(s) ? -1 : 0) * (NOT.test(s) ? -1 : 1);
  if (OPPOSITES.some((p) => side(t, p) * side(before, p) < 0)) return true;
  const was = topical(before, i), plain = (s: string) => s.replace(/\b(?:do|does|did)(?: not|n['’]t) (?:get on|get along|see eye to eye)\b/gi, "");
  return NOT.test(plain(t)) !== NOT.test(plain(before)) && topical(t, i).some((w) => was.includes(w));
}

// Why what a reply says of other villagers cannot be used, or null.
export function remarkFault(out: string, i: RemarkInput): "other" | "led" | "contradicts" | null {
  const people = i.people ?? [], evidence = [i.name, ...i.facts, i.substance ?? ""].join(" ");
  // Someone the hero named who is not a neighbour of theirs: nothing is said of them.
  for (const m of out.matchAll(/\b([A-Z][a-z]+)(?=['’]s\b|\s+(?:is|was|has|had|does|did|keeps|works|likes|loves|always|never|can|will|would)\b)/g))
    if (!ordinary.has(m[1].toLowerCase()) && !has(evidence, m[1]) && !people.some((p) => p.name === m[1]) && has(i.heroSaid, m[1])) return "other";
  const heroWords = new Set(words([i.heroSaid, ...i.talk.map((x) => x.hero)].join(" "))), known = new Set(words(evidence));
  const proofs = sentencesOf([...i.facts.filter((f) => !f.startsWith("You said before")), i.substance ?? ""].join(" "));
  for (const { t, who } of about(out, i)) {
    if (!who.length) continue;
    // What code wrote of this person (or the line to get across) may be said again.
    const proof = [i.substance ?? "", ...proofs.filter((f) => who.some((p) => has(f, p.name))), who.some((p) => has(i.family, p.name)) ? i.family : ""].join(" ");
    for (const re of FORBIDDEN) if ((t.match(re) ?? []).some((w) => !has(proof, w))) return "other";
    if (TRADES.some(([said, job]) => said.test(t) && !said.test(proof) && !/\bmy\b/i.test(t) && !who.some((p) => job.test(p.work)))) return "other";
    if (topical(t, i).some((w) => !known.has(w) && heroWords.has(w) && loaded(w, i.heroSaid))) return "led";
    if ((i.remarks ?? []).some((x) => who.some((p) => has(x, p.name)) && contradicts(t, x, i))) return "contradicts";
  }
  return null;
}
// The sentences of an accepted reply that say something new about a neighbour: what gets remembered.
export function remarksOf(out: string, i: RemarkInput): string[] {
  const known = new Set(words([...i.facts, i.substance ?? "", ...(i.remarks ?? [])].join(" ")));
  // Only what is said OF them, as its own clause: "I've been at the forge, but Mabel's been grumpy" keeps "Mabel's been
  // grumpy."; "I'd rather be with Bram than a pig" and "As I said, he mends fences" are not remarks about Bram or Hew.
  return about(out, i).flatMap(({ t, who }) => {
    if (who.length !== 1 || /\?\s*$/.test(t)) return [];
    const name = who[0].name, re = new RegExp(`^(?:${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}|he|she)\\b`, "i");
    const clause = t.split(/,\s*(?:but|and|though|while|so)\s+|;\s*|\s*[—–]\s*|\s+-\s+/).map((x) => x.replace(LEAD, "").trim()).find((x) => re.test(x));
    if (!clause) return [];
    // Kept with the name in it: "She hums" is no use later.
    const bare = clause.replace(/^(?:he|she)\b/i, name).replace(/[\s,.!]*$/, ".").replace(/^./, (x) => x.toUpperCase());
    return !FORBIDDEN.some((re) => bare.search(re) >= 0) && topical(bare, i).some((w) => !known.has(w)) && bare.length <= 100 ? [bare] : [];
  }).slice(0, 2);
}
const LEAD = /^(?:(?:well|oh|ah|aye|yes|hm+|but|and|so|still|though|mind you),?\s+)+/i;
