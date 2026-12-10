// Longer, varied conversations (cold, warm, a child, a gossip, a promise, mourning) on the made-up village of
// talk-multi-lib, run through the same routing as the game (talk-free-lib.runFree): with the model off every line is
// written by code, with it on `other` goes to free chat and the rest is re-voiced.
import type { Colonist } from "./src/types.js";
import { makeVillage } from "./talk-multi-lib.mjs";
import type { FreeTalk } from "./talk-free-lib.mjs";

export const LONG_TALKS: FreeTalk[] = [
  // Cold: Mabel thinks little of the hero.
  { who: "Mabel", turns: ["Good morning, Mabel.", "How are you?", "What's wrong?", "Tell me about your family.", "Who is Tom?", "Do you have friends?", "Who don't you like?", "Why are you so cold with me?", "What do you think of Hew?", "Any news?", "Where is that?", "I'll deal with it.", "You have my word.", "What did I just promise?", "Good day."] },
  // Warm gossip: Edda.
  { who: "Edda", turns: ["Hello Edda, how are you?", "What's on your mind?", "Tell me more.", "Where is that?", "Why does it matter?", "Anything else?", "What's the gossip?", "Who is Mabel?", "What's she like?", "Is Bram well?", "Have you any children?", "I'm from the coast, you know.", "What did I just tell you?", "What do you hope for?", "Do you remember what I did for you?", "Farewell."] },
  // A child.
  { who: "Tom", turns: ["Hello there, little one.", "How old are you?", "Who is your mother?", "What do you do all day?", "Are you afraid of the wolves?", "What's your favourite food?", "Do you have friends?", "Any news?", "Bye."] },
  // Mourning, and a promise refused.
  { who: "Oswin", turns: ["Well met, Oswin.", "You seem troubled.", "Tell me more.", "I can't promise anything.", "What do you do here?", "What's the matter?", "Who's your best friend?", "Who is Mabel?", "What do you think of her?", "Who do you hate?", "Do you pray?", "Farewell."] },
];

// The long talks' village: the multi-turn one, with Tom a child and Oswin mourning.
export function makeLongVillage(): Map<string, Colonist> {
  const v = makeVillage();
  const tom = v.get("Tom")!, oswin = v.get("Oswin")!;
  tom.person!.child = true;
  oswin.person!.village!.mourningUntil = 5;
  return v;
}
