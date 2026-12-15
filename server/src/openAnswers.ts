// Written answers to open questions ("Do you like living here?", "Can you dance?"): what a villager says when nothing on
// record answers the hero. With the model off, or its reply refused, this is the whole reply, so it must not be a dead
// end. Code-owned lines from the villager's own persona, trait, trade and what they think of the hero; they claim
// nothing about the world, other people or events.
import type { Persona } from "@colony/shared/llmTalk";

export interface Answerer { persona: Persona; trait?: string; opinion: number; kind: string; child?: boolean; turn: number }

const COLD = -10, WARM = 20;
const TRADE_HOW: Record<string, string> = {
  farmer: "Early mornings and a strong back. The ground does not wait for anyone.",
  farmhand: "You lift with your legs and you do not stop to think about it.",
  artisan: "Slowly at first, and you spoil a good deal before you make anything worth keeping.",
  lumberjack: "Watch which way it leans, and never stand where it wants to fall.",
  builder: "Measure it twice. What goes up crooked stays crooked.",
  hunter: "Quiet feet, and more patience than most people have.",
  forager: "You learn what not to pick first. The rest comes after.",
};
// By trait: how this person meets a question they have no answer for.
const SHRUG: Record<string, string[]> = {
  brave: ["I never asked myself that. I would sooner find out by doing.", "No idea. It does not frighten me, though."],
  greedy: ["I never thought about it. There was no coin in it.", "If I knew that, I would have sold it to someone."],
  devout: ["That is for the saints to know. I only try to do right.", "I have prayed over less. I do not know."],
  gossip: ["Now that one I have not heard, and I hear most things.", "I do not know, and it pains me to say so."],
};
const PLAIN = ["I never gave it much thought. What made you ask?", "Nobody has asked me that before. I do not know.", "I do not know, and I will not make something up."];

const pick = (xs: string[], a: Answerer) => xs[a.turn % xs.length];

// What each kind of question gets. `s` is lower case. First match wins.
const ANSWERS: [RegExp, (a: Answerer, s: string) => string][] = [
  [/\bwhy should i care\b|\bwho cares\b/, () => "You need not. But you did stop to talk to me."],
  [/\b(?:joke|riddle|funny|make me laugh)\b/, (a) => pick(["Why did the hen cross the yard? Because the cook came out. That is the only one I know.", "I tell them badly. My whole life has been practice for the wrong end of them."], a)],
  [/\b(?:song|sing|dance|music)\b/, (a) => /singing|pipe/.test(a.persona.pastime) ? `Music? I like ${a.persona.pastime}, whether others like it or not.` : "I like a tune when someone else is making it. I have two left feet and no voice."],
  [/\b(?:the sea|the ocean|the coast)\b/, (a) => /Saltway Coast/.test(a.persona.hope) ? `Not once. I hope ${a.persona.hope}.` : /Saltway Coast/.test(a.persona.origin) ? "I know the sea well enough. You do not forget the smell." : "Never. I hear it is all water and no shade."],
  [/\b(?:dragons?|ghosts?|witch\w*|monsters?|magic)\b/, (a) => a.child ? "Not a real one. I look, though." : "Only in stories. I have enough to worry about that is real."],
  [/\b(?:live|living|life|being|happy|like it) (?:here|in this (?:village|place|town))\b|\bare you (?:happy|content)\b|\bhappy here\b/, (a) => a.opinion >= WARM ? "I do. There is work, and there are faces I know. It is more than many have." : "It is home. Some days that is praise and some days it is not."],
  [/\b(?:leave|move away|live (?:somewhere|anywhere) else|travel)\b/, (a) => a.trait === "brave" ? "I think of the road sometimes. Then I think of my own bed." : "And go where? My work is here."],
  [/\b(?:tired|sleep|slept|rest|weary)\b/, () => "Tired enough to sleep well. I would not ask for more than that."],
  [/\bhow old\b|\byour age\b|\bold are you\b/, (a) => a.child ? "Old enough to help, they say, and too young to be asked." : "Old enough to feel the cold, young enough to work in it."],
  [/\b(?:weather|rain\w*|snow\w*|sun|season|winter|summer|spring|autumn)\b/, (a) => `I take it as it comes. What I like is ${a.persona.season}.`],
  [/\b(?:lord|king|taxes|dues|rulers?)\b/, (a) => /grumbles/.test(a.persona.lord) ? "I pay what I owe, and I say what I think of it at home." : /all the same/.test(a.persona.lord) ? "One lord is much like another from down here." : "That is above my head. I keep to my work."],
  [/\b(?:should i|what would you do|advice|advise|what (?:do|should) (?:i|we) (?:do|build|need))\b/, (a) => a.trait === "greedy" ? "Keep the stores full and count them yourself. That is what I would do." : "Keep people fed, keep a sound roof over them, and the rest follows. That is what I would do."],
  [/\bhow (?:do|did|does|can) (?:you|one|someone|i)\b.*\b(?:make|do|learn|work|grow|bake|build|hunt|cut|farm|fell)\b|\bis it hard\b|\bhard work\b/, (a) => a.child ? "I only carry things. Ask someone bigger." : TRADE_HOW[a.kind] ?? "You do it badly until you do it well. There is no other way that I know."],
  [/\b(?:animals?|dogs?|cats?|horses?|pets?)\b/, (a) => `I am fond of ${a.persona.animal}.`],
  [/\b(?:read|write|letters|books?)\b/, (a) => /letters/.test(a.persona.hope) ? `Not yet. I hope ${a.persona.hope}.` : "I can make my mark. I never needed more than that."],
  [/\b(?:fight|sword|weapon|soldier|battle|war)\b/, (a) => a.trait === "brave" ? "I would stand my ground if it came to that." : "Not if I can help it. I leave that to people with the arm for it."],
  [/\b(?:change (?:your|her|his) mind|make it right|make up for|earn (?:your|my)|forgive)\b/, (a) => a.opinion <= COLD ? "Deeds. I have had words enough." : "You have nothing to make up for with me."],
  [/\b(?:think about me|miss me|dream of me)\b/, (a) => a.opinion >= WARM ? "Now and then, and kindly." : "No more than I think of anyone who passes by."],
  [/\bcan you\b/, (a) => a.opinion <= COLD ? "What is it to you?" : "Not so well that I would boast of it."],
  [/\b(?:could you|would you|will you)\b/, (a) => a.opinion <= COLD ? "No." : "Not today. My own work will not wait for me."],
];

// The answer to a kind of question known above, if it is one.
export function knownAnswer(said: string, a: Answerer): string | undefined {
  const s = said.toLowerCase().replace(/’/g, "'");
  return ANSWERS.find(([re]) => re.test(s))?.[1](a, s);
}
export function openAnswer(said: string, a: Answerer): string {
  const known = knownAnswer(said, a), s = said.toLowerCase();
  if (known) return known;
  if (a.opinion <= COLD) return pick(["Ask someone else.", "I have nothing to say to that."], a);
  if (a.child) return pick(["I do not know. Grown folk never tell me.", "I do not know. Do you?"], a);
  if (/\bdo you (?:want|wish|hope)\b|\bwhat do you want\b/.test(s)) return `What I want is ${a.persona.hope}. It is not so much to ask.`;
  return pick([...(SHRUG[a.trait ?? ""] ?? []), ...PLAIN], a);
}

// ---- what the hero says about themselves ----
// Kept only when it is lasting ("I'm from the coast", "My mother was a weaver"), not passing ("I'm going to the mill").
const LASTING = /\b(?:i(?:'m| am) (?:(?:originally )?from|an? |the (?:son|daughter|child|eldest|youngest)|afraid of|married|not from|new (?:here|to))|i (?:come|came) from|i (?:grew up|was (?:born|raised|once|a |an )|used to|lost (?:my|a)|have (?:a |an |two |three |four |five |no |never )|had (?:a |an )|never (?:had|knew|learned|met)|like |love |hate |fear |dream of|hope to|want to (?:be|see|find|become))|i've (?:never|always|lost|been)|my (?:name is|mother|father|parents?|brothers?|sisters?|wife|husband|sons?|daughters?|children|family|home|village|grand\w+|uncle|aunt|favou?rite|dream|real name))\b/i;
const PASSING = /\b(?:you|your|today|tomorrow|tonight|now|just|here to|sorry|glad|thinking of|about to|going|this)\b/i;
export function heroFact(said: string): string | undefined {
  for (const raw of said.replace(/’/g, "'").match(/[^.!?;]+[.!?;]*/g) ?? []) {
    if (/\?\s*$/.test(raw)) continue;
    let t = raw.trim().replace(/[.!;]+$/, "").replace(/,?\s*\b(?:you know|you see|actually|really|by the way|friend|my friend)$/i, "").trim();
    const at = LASTING.exec(t);
    if (!at) continue;
    t = t.slice(at.index).trim();
    if (t.length < 8 || t.length > 90 || PASSING.test(t)) continue;
    return t.replace(/^i\b/, "I").replace(/^my\b/, "My");
  }
  return undefined;
}
const TO_YOU: Record<string, string> = { "i'm": "you are", "i am": "you are", "i was": "you were", "i've": "you have", "i'd": "you would", "i'll": "you will", i: "you", my: "your", me: "you", mine: "yours", myself: "yourself" };
// "The hero said: I'm from the coast" -> "you are from the coast"; undefined for a fact kept in another form.
export function toldAs(stored: string): string | undefined {
  const t = /^The hero said: (.+)$/.exec(stored)?.[1].replace(/[.!]+$/, "");
  return t && heroFact(t) ? heroFact(t)!.replace(/\b(?:i am|i was|i'm|i've|i'd|i'll|i|my|me|mine|myself)\b/gi, (w) => TO_YOU[w.toLowerCase()]) : undefined;
}
