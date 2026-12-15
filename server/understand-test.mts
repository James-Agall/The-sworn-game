// What a player might really type to a villager, and the move conversation.ts should take (understand()). `other`
// goes to free chat with the model on, and to a written answer (openAnswers.ts) with it off.
import assert from "node:assert/strict";
import { understand, type MoveKind } from "./src/conversation.js";

const NAMES = ["Edda", "Bram", "Oswin", "Mabel", "Tom", "Hew"];
const SAYS: Record<MoveKind, string[]> = {
  greet: ["Hi", "hi!", "Hey there", "Hello Edda", "Good evening", "Greetings, friend", "Morning!", "Howdy", "Good day to you", "Evening.", "Hail, friend", "Well met, Oswin", "hello", "Good afternoon, Mabel."],
  mind: ["How are you?", "how are you doing", "How's it going?", "How have you been?", "Are you well?", "You look worried.", "What's wrong?", "Is something the matter?", "Anything bothering you?", "What's on your mind?", "You seem troubled.", "Is everything all right?", "How do you fare?", "How goes it?", "What ails you?", "What's the matter?", "Everything ok?", "You alright?", "how are things", "What's troubling you?", "Something wrong?", "Are you okay?", "What worries you?"],
  news: ["Any news?", "What's new?", "What's going on around here?", "Heard anything?", "What's the latest?", "Anything happen lately?", "Any rumours?", "What's the gossip?", "What's happening in the village?", "Anything interesting going on?", "Tell me the news.", "Any word from the road?", "Has anything happened recently?"],
  more: ["sure", "Yes.", "okay", "Sure, go on.", "Tell me more.", "Go on.", "And then?", "What else?", "Say more.", "Continue.", "What else do you know?", "Anything else?", "Go on then.", "Tell me more about that.", "Keep going."],
  where: ["Where is it?", "Where's that?", "Which way?", "How far is it?", "How do I get there?", "Where exactly?", "In which direction?", "Where can I find it?", "Where is the camp?"],
  why: ["Why?", "Why does that matter?", "Why is that?", "How come?", "What's so bad about that?", "Why does it matter?", "Why should I care?"],
  family: ["who were your parents", "are you planning on having kids", "Do you have kids?", "Are you married?", "Who's your husband?", "Tell me about your family.", "Any brothers or sisters?", "Have you got a wife?", "Do you have children", "What about your parents?", "Got any family?", "Have you any children?", "What about your husband?", "Is Tom your son?"],
  friends: ["Who are your friends?", "Do you have friends?", "Who are you close to?", "Who's your best friend?", "Who do you get on with?", "And your friends?"],
  rivals: ["Who don't you like?", "Anyone you can't stand?", "Do you have enemies?", "Who do you dislike?", "Anyone you don't get along with?", "Do you quarrel with anyone?", "Is there anyone you don't get on with?", "Who do you hate?"],
  person: ["what does bram do", "Who is Mabel?", "What about Oswin?", "Tell me about Tom.", "Do you know Hew?", "What do you think of Mabel?", "What's Mabel like?", "who is mabel", "What do you think of her?", "Tell me about him.", "How is Bram?", "What does she do?", "Is he kind?", "And she likes it here?"],
  job: ["What do you do?", "What's your job?", "What is your trade?", "What work do you do", "What do you do for a living?", "How's work?", "Are you a farmer?", "What do you do here?", "Do you like your work?"],
  taste: ["What's your favourite food?", "What do you fear?", "What do you hope for?", "What do you do for fun?", "What scares you?", "Do you pray?", "What do you like to eat?", "Favourite season?", "What do you dream of?", "What do you do in your spare time?", "Are you afraid?", "What are you afraid of?", "What do you wish for?"],
  memory: ["Do you remember me?", "What did I tell you?", "What did we talk about?", "Remember what I did for you?", "What do you know about me?", "What did I just tell you?", "Do you remember what I did for you?"],
  lore: ["have you ever met the king", "whats the kings name", "where are we", "Where in the world is the village?", "what country are we in", "Which kingdom is this?", "Tell me about the ward stones.", "Who are the saints?", "What is the vigil?", "Tell me about the king.", "What are the demons?", "Why do the ward stones matter?"],
  react: ["I'm from the coast.", "I've been travelling for weeks.", "My name is Aldric.", "I am a knight.", "I come from the coast myself.", "I grew up on a farm."],
  promiseAsk: ["I'll deal with it.", "Leave it to me.", "I'll take care of it.", "I'll sort it out.", "I will handle the bandits.", "Consider it done.", "I'll clear them out.", "I'll see what I can do."],
  promise: [], noPromise: [],
  self: ["Where did you grow up?", "where are you from", "who are you", "Who are you?", "Tell me about yourself.", "What is your name?", "Where did you say you grew up?", "Tell me something about yourself.", "Tell me a bit about you."],
  meta: ["why are you not using my model", "Are you an AI?", "is this a video game", "Are you real?"],
  opinion: ["What do you think of me?", "what do you think of me", "Do you like me?", "Do you trust me?", "How do you feel about me?", "What do you make of me?", "Are we friends?"],
  stance: [],
  other: ["What's the best thing about living here?", "Tell me a story.", "Can you read?", "What's for supper tonight?", "Have you ever seen a dragon?", "What would you do with a bag of gold?", "Do you ever get lonely?", "What do you think of the lord?", "Do you like it here?", "Is the smithy busy?"],
};
const wrong: string[] = [];
for (const [move, texts] of Object.entries(SAYS)) for (const text of texts) {
  const got = understand(text, { names: NAMES });
  if (got !== move) wrong.push(`${JSON.stringify(text)}: ${got}, wanted ${move}`);
}
assert.equal(wrong.length, 0, `${wrong.length} misunderstood:\n${wrong.join("\n")}`);
// Answering a request for your word.
for (const [text, move] of [["You have my word.", "promise"], ["Yes, I swear it.", "promise"], ["Aye.", "promise"], ["I can't promise that.", "noPromise"], ["No.", "noPromise"], ["Not now.", "noPromise"]] as const)
  assert.equal(understand(text, { awaitingWord: true }), move, text);
console.log(`PASS ${Object.values(SAYS).flat().length} phrasings understood`);
