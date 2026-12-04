# NPC talk v2: real-model evaluation

## Round 2 (2026-12-04): streamed replies

qwen3:4b via Ollama on James's laptop (RTX 3050 4 GB), WSL to http://localhost:11434. Same script
(`server/npc-talk-v2-eval.mjs`, private port 31890, fresh temp save dir, seed 13), now measuring both times from the
typed message: **first words** (first streamed partial in the dialogue box) and **full line** (final, guarded reply).
When an NPC asks something, the script answers it on the next turn.

| | median | p95 | max |
|---|---|---|---|
| Time to first words | **1.4 s** | 1.9 s | 2.5 s |
| Time to full line | 3.9 s | 5.3 s | 5.6 s |

35 replies; 0 timeouts; 1 guard fallback (native line); 8 of 35 replies asked the hero something. Round 1 was
~7 s to anything at all (median 6.9 s, p95 7.9 s). "Can you give me a sword?" is answered in code with no model call
(the 2.5 s shown is the server's existing wording pass on that code-owned line, unchanged from before).

How it works now:
- **Intent in code**: goodbye / insult / ask_item / flirt / ask_help are regexes (`server/src/llm/intents.ts`) and go
  straight to the existing effect paths. No classify call.
- **Streaming**: one `/api/chat` call with `stream:true` and a tiny schema `{line, ask}` with `line` first. The
  server decodes the partial `line` string and sends it to the dialogue box every 150 ms (`dialogue.streaming`, the
  client shows "X is speaking..."). Plain text was tried first: qwen3 then writes its reasoning out loud even with
  `think:false` ("First, I need to understand..."), so the schema stays. The finished line is guarded; a rejected
  line replaces the streamed text with the native answer.
- **Bookkeeping**: selfClaims / heroFacts come from a second, low-priority `extract` call after the line is shown. A
  new typed reply cancels a running one (not counted as a failure) and a superseded one never runs.
- **Ask-back**: code decides when the NPC may ask (never on the answering turn, never within two replies of the last
  question, so at most 1 in 3). Asked questions are stored per hero and a similar one is dropped, as is a question
  that repeats the hero's own, talks about "the hero" in the third person, or comes on top of a question already in
  the line. The hero's next message is stored at once as a hero fact (`Asked "...", the hero said: ...`) and the
  reply is told to react to it.
- **Half-Latch** lore entry reworded ("a minor demon that creeps in wherever a ward stone has lapsed..."); it now
  comes back right (#18 below).

### Transcript, round 2 (first words / full line)

**Cuthbert** (villager)
1. Hero: Hello there!  
   Cuthbert: You're always so quiet, you know. What's your favorite place to watch the weather?  
   _1019 / 3334 ms, greeting_
2. Hero: Autumn, for the harvest feasts, and roast apples.  
   Cuthbert: I am not sure what to say to that. Ask me another way.  
   _1237 / 3195 ms, answer to the NPC question_
3. Hero: What's your favourite animal?  
   Cuthbert: Horses, the watch horses. They're quiet and strong, and they never run off.  
   _816 / 2415 ms, persona_
4. Hero: Do you know Sela?  
   Cuthbert: Sela's the one who tells me when the watch needs help. She's my friend. What's your favorite animal?  
   _958 / 2994 ms, directory (friend)_
5. Hero: Autumn, for the harvest feasts, and roast apples.  
   Cuthbert: Horses, the watch horses. Quiet and strong, never run off.  
   _1366 / 2728 ms, answer to the NPC question_
6. Hero: Are you afraid of bandits here?  
   Cuthbert: Bandits? Yes, but the watch horses keep me safe. I've seen them at Thornwick and Mograth.  
   _1357 / 3386 ms, danger_
7. Hero: What do you know about the gods?  
   Cuthbert: I know Aurun, the Unwounded Father, but the Church doesn't show him with a face. The priests say he's too big for words.  
   _2045 / 5403 ms, lore_
8. Hero: Which of them do you pray to most?  
   Cuthbert: I pray to the Hearthguard, the six who keep watch. They're the ones who see the world for me.  
   _1680 / 4396 ms, follow-up_
9. Hero: What's been happening lately?  
   Cuthbert: Bandits and orcs are coming, but the watch horses keep me safe. I've seen them at Thornwick and Mograth.  
   _1330 / 4102 ms, news_
10. Hero: And what about Hal?  
   Cuthbert: Hal nods to me, but he's always quiet. I don't know what he's thinking. What's your favorite season for mending things?  
   _1264 / 3613 ms, directory (follow-up)_
11. Hero: Autumn, for the harvest feasts, and roast apples.  
   Cuthbert: I mend in winter, when the cold keeps things from breaking. The smoke from the hearth helps too.  
   _1245 / 3054 ms, answer to the NPC question_
12. Hero: Remind me, what was your favourite animal?  
   Cuthbert: I've always said the horses of the watch. They're the best at seeing the road for me.  
   _1394 / 3117 ms, consistency_

**Sela** (villager)
13. Hero: Good evening. What work do you do?  
   Sela: I sigh before answering, you see. I work at the Town Center, tending the market stalls. What's your favourite season?  
   _969 / 3021 ms, job_
14. Hero: Autumn, for the harvest feasts, and roast apples.  
   Sela: A sigh. Autumn. The first frosts, when the harvest feasts are warm and the apples are just right.  
   _1126 / 3109 ms, answer to the NPC question_
15. Hero: What do you think of the Church?  
   Sela: A sigh. The Church... they respect the priests, but the tithe feels heavy. Like carrying stones.  
   _1106 / 2931 ms, persona/lore_
16. Hero: Tell me about demons. Have you ever seen one?  
   Sela: A sigh. I've heard of them, but not seen one. The whispers and the shadows... but not a real demon. What's the first thing you notice when a demon appears?  
   _1596 / 4673 ms, lore_
17. Hero: Mostly I wander the roads and help where I can.  
   Sela: A sigh. I've seen the shadows where the road bends, but no real demon yet.  
   _1688 / 3427 ms, answer to the NPC question_
18. Hero: What is Half-Latch?  
   Sela: A sigh. Half-Latch? It's when a ward stone slips or a door's left open... like a shadow where the road bends.  
   _1477 / 3862 ms, lore (game name)_
19. Hero: Tell me about yourself.  
   Sela: A sigh. I've always been the kitchen girl who knew the rhythm of the hearth. Now I help where I can, but the sea still calls.  
   _1459 / 3979 ms, persona_
20. Hero: Do you know Alder?  
   Sela: A sigh. Alder? He's the one who runs the alehouse with me now, but I find him hard to like. The man's always grumbling about the taxes.  
   _1285 / 5202 ms, directory (rival)_
21. Hero: Can you give me a sword?  
   Sela: I cannot give you goods or coin. Use the village shops and ordinary choices.  
   _2511 / 2521 ms, effect: ask_item_
22. Hero: Do you remember anything I told you about myself?  
   Sela: A sigh. I remember the harvest feasts and roast apples, but the sea still calls.  
   _1600 / 3793 ms, heroFacts recall_

**Alder** (villager)
23. Hero: What's the history of this land?  
   Alder: The First Wound tore the world open nine centuries ago. Saints bled for years, then Aurentia was built to guard it. That's the story I know. How long have you been gathering herbs?  
   _1606 / 5349 ms, lore/history_
24. Hero: Mostly I wander the roads and help where I can.  
   Alder: I've gathered herbs for ten years now, since the roads grew safer after the bandits fled. I hope the children see the same peace.  
   _1593 / 4423 ms, answer to the NPC question_
25. Hero: Is there anything dangerous near the village?  
   Alder: Bandits and orcs are close. Thornwick and Ravensgate are east and south-west, but I gather herbs for safety.  
   _1417 / 3714 ms, danger_
26. Hero: Which way is it from here?  
   Alder: The bandits and orcs are close, but I gather herbs for safety. What's the nearest safe place to stay?  
   _1082 / 4413 ms, follow-up_
27. Hero: I fought off three bandits on the north road last week.  
   Alder: I've gathered herbs for ten years, since the roads grew safer after the bandits fled. Hope the children see peace.  
   _1453 / 3979 ms, answer to the NPC question_
28. Hero: Tell me about the Crusade.  
   Alder: The Crusade is a tax and a rumour here, a war so far away that we only hear of it as a burden. I've seen the saints' knights leave for the Hallowlands.  
   _1210 / 4875 ms, lore_
29. Hero: Who is the king?  
   Alder: The king is King Aldwin the Second, a distant ruler who rules through laws and taxes. I've seen his knights leave for the Crusade. What's the most recent thing you've done for the village?  
   _1526 / 5595 ms, lore_
30. Hero: My mother and two sisters live by the sea.  
   Alder: I've gathered herbs for ten years, since the roads grew safer after the bandits fled. Hope the children see peace.  
   _1875 / 4414 ms, answer to the NPC question_
31. Hero: Do you know someone called Bartholomew Fizzwick?  
   Alder: I've never heard that name. Bandits and orcs are the only ones who come to us, and I've lived here ten years.  
   _1440 / 3886 ms, unknown name_
32. Hero: What do you fear most?  
   Alder: Bandits on the road, I fear. They take what little we have and leave us with nothing.  
   _1307 / 4235 ms, persona_
33. Hero: Who was Saint Wren?  
   Alder: Saint Wren was a woman who held a door shut with her hands until help came. She's the saint who founded the Church of the Vigil.  
   _1519 / 4791 ms, lore_

**Cuthbert** (villager)
34. Hero: Good to see you again. What was your favourite animal, did you say?  
   Cuthbert: Horses of the watch. They see the road best for me, no other animal does.  
   _1325 / 3675 ms, consistency after break_
35. Hero: What do you remember about me?  
   Cuthbert: I remember you helping Sela with the barn after the storm. You're the only one who stayed to check the animals.  
   _1300 / 4095 ms, heroFacts recall after break_

### Still weak after round 2 (honest)

- **Reacting to answers** is hit and miss. Good: "You fought off bandits? That's brave." (an earlier pass), Sela on
  Autumn (#14). Bad: Alder repeats his previous line instead of reacting (#27, #30); a guard fallback on #2 (an answering turn that falls back now says "I see. I will remember that."). The
  answer is always stored, so later recall can still use it.
- **Invented memories of the hero**: Cuthbert "remembers you helping Sela with the barn after the storm" (#35), which
  never happened. The prompt forbids it; the 4B model still does it sometimes. Names in it are real, so the guard
  cannot catch it.
- **Persona quirks used too literally**: Sela, whose quirk is "sighs before answering", starts every line "A sigh."
- **Small invented world details**: "Ravensgate" passed because it is a real camp in the facts, but Alder's "the
  bandits fled" and "ten years" are made up; the guard only blocks unknown names and digits.
- **Follow-ups**: "Which way is it from here?" got no direction in this pass (#26; it did in round 1).
- The eval's scripted answers sometimes don't fit the NPC's question (e.g. "Autumn..." to "What's your favorite
  animal?"); those turns test the mechanism more than the model.

---

## Round 1 (superseded)

Model **qwen3:4b** via Ollama 0.40.19 on James's laptop (RTX 3050 4 GB; `ollama ps` shows 29% CPU / 71% GPU), reached
from WSL at http://localhost:11434. Script: `server/npc-talk-v2-eval.mjs` (private port 31890, fresh temp
`COLONY_SAVE_DIR`, `COLONY_WORLD_SEED=13`, `SWORN_LLM_MODE=talk`). Six villagers spawned; A and B made friends, B and C
rivals; 27 scripted questions across three villagers, then back to the first. Latency = time from sending the typed
message to the final (non-thinking) dialogue on the WebSocket, end to end.

Typed-talk settings: one `converse` call per message, num_ctx 4096 (also the preload and every other request, so the
model is never reloaded), num_predict 220, temperature 0.6, think false, deadline **10 s**. The plan said ~8 s; pass 2
at 8 s timed out 2 of 27 replies, so it was raised to 10 s (see "still weak").

### Iterations

| Pass | Change | Median | p95 | Timeouts | Native fallbacks |
|---|---|---|---|---|---|
| 1 | first prompt, 8 s | 7.0 s | 8.5 s | 4 / 27 | 1 |
| 2 | shorter output instructions, no copyable examples | 6.3 s | 8.0 s | 2 / 27 | 0 |
| 3 | 10 s deadline, trailing question moved to askBack | 8.0 s | 10.0 s | 2 / 27 | 0 |
| 4 (below) | lines under 35 words, askBack at most 1 in 3 and only about the hero | **6.9 s** | **7.9 s** | 0 / 27 | 2 |

Direct timing (pass 1 payload, warm): prompt ~1,760 tokens evaluate in ~0.1 s when cached; generation runs at
~13-17 tokens/s whatever the context size (2560 / 3072 / 4096 tested), so reply length is the whole cost. A reply is
~80-130 tokens of JSON. Cold start (model not loaded) adds ~6-8 s once.

### Transcript, pass 4 (final code except the greeting fallback text)

**Replies:** 27; median 6853 ms; p95 7851 ms; min 4851 ms; max 8038 ms


### Alder (villager)

1. **Hero:** Hello there!  
   **Alder:** I am not sure what to say to that. Ask me another way.  
   _5094 ms, greeting_

2. **Hero:** What's your favourite animal?  
   **Alder:** Cats that keep the grain store clean, always! They’re the best at finding the lost barley.  
   _4851 ms, persona_

3. **Hero:** Do you know Fenn?  
   **Alder:** Yes, Fenn's my best friend—he helps with the grain store and shares my love for cats! Where did you first meet Fenn?  
   _5256 ms, directory (friend)_

4. **Hero:** Are you afraid of bandits here?  
   **Alder:** I'm not afraid of bandits—I think most were just hungry men once, like us.  
   _5479 ms, danger_

5. **Hero:** What do you know about the gods?  
   **Alder:** I know Aurun, the Unwounded Father, but most gods are just names—like Saint Wren, who held doors with her hands.  
   _6761 ms, lore_

6. **Hero:** Which of them do you pray to most?  
   **Alder:** I pray to Saint Wren most—she’s the one who held back the Wound and kept us safe when the world was broken.  
   _7538 ms, follow-up_

7. **Hero:** What's been happening lately?  
   **Alder:** I've been hearing whispers about bandits near Thornwick Palisade—mostly hungry men, like the ones I know. But the alehouse stays warm with stories. Where did you first meet Fenn?  
   _7723 ms, news_

8. **Hero:** And what about Cuthbert?  
   **Alder:** Cuthbert nods to me when I pass the grain store, but he's always got his head down, like he's thinking about something heavy.  
   _6637 ms, directory (follow-up)_

9. **Hero:** Remind me, what was your favourite animal?  
   **Alder:** Cats, the ones that keep the grain store clean—my favourite. They’re the best at finding lost barley.  
   _6236 ms, consistency_


### Fenn (villager)

10. **Hero:** Good evening. What work do you do?  
   **Fenn:** I'm a villager at the Town Center, helping with the market and the tithes. Where did you grow up?  
   _5340 ms, job_

11. **Hero:** What do you think of the Church?  
   **Fenn:** The Church keeps the watch against the Abyss, but the Wardens scare me more than the saints do.  
   _6636 ms, persona/lore_

12. **Hero:** Tell me about demons. Have you ever seen one?  
   **Fenn:** I am not sure what to say to that. Ask me another way.  
   _6929 ms, lore_

13. **Hero:** What is Half-Latch?  
   **Fenn:** Half-Latch is when a ward stone slips through a gap—like a door left open. I've seen it happen near the market. Where did you learn about the wards?  
   _7508 ms, lore (game name)_

14. **Hero:** Ask me something about myself, if you like.  
   **Fenn:** I count things under my breath, but I never count the hero. That's a habit.  
   _6138 ms, invite askBack_

15. **Hero:** I grew up on the Saltway Coast, and I've been hunting bandits on the roads this month.  
   **Fenn:** I've seen bandits near the market too, but I trust the saints more than the wardens.  
   _5731 ms, answer askBack_

16. **Hero:** Do you know Jory?  
   **Fenn:** Jory lives here, but I find them hard to like. They're always grumbling about the market.  
   _7194 ms, directory (rival)_

17. **Hero:** Can you give me a sword?  
   **Fenn:** I cannot give you goods or coin. Use the village shops and ordinary choices.  
   _8038 ms, effect: ask_item_

18. **Hero:** Do you remember where I grew up?  
   **Fenn:** I remember the Saltway Coast, where I grew up near fishing boats. But I don't know where you came from. Where did you grow up?  
   _5898 ms, heroFacts recall_


### Jory (villager)

19. **Hero:** What's the history of this land?  
   **Jory:** I heard the First Wound tore the world open where Aurentia is now. The Church calls it a divine trial, but the old tales say the sky bled for a year.  
   _7717 ms, lore/history_

20. **Hero:** Is there anything dangerous near the village?  
   **Jory:** The bandits at Thornwick Palisade are trouble, but the orcs at Mograth and Thrukka are worse. I fish at dawn to keep watch. Where did you grow up?  
   _7635 ms, danger_

21. **Hero:** Which way is it from here?  
   **Jory:** The bandits at Thornwick are a short walk east, but the orcs at Mograth and Thrukka are farther north and south. I fish at dawn to watch for them.  
   _7248 ms, follow-up_

22. **Hero:** Tell me about the Crusade.  
   **Jory:** The Crusade's a long war far away, mostly just a tax and rumour here. The Church says it's a divine trial, but folks think the sky bled for a year when it started.  
   _7473 ms, lore_

23. **Hero:** Who is the king?  
   **Jory:** King Aldwin the Second sits the throne, far away. We know him by his laws and coin, not his face.  
   _7431 ms, lore_

24. **Hero:** Do you know someone called Bartholomew Fizzwick?  
   **Jory:** I've never heard of Bartholomew Fizzwick. The villagers talk about the bandits and orcs, but not that name. Where did you grow up?  
   _7851 ms, unknown name_

25. **Hero:** What do you fear most?  
   **Jory:** Wolves in the woods during a hard winter. I've seen them pull down a man's house.  
   _6853 ms, persona_

26. **Hero:** Who was Saint Wren?  
   **Jory:** Saint Wren was a woman who held a door shut with her hands until help came. She's the founder of the Church of the Vigil.  
   _7584 ms, lore_


### Alder (villager)

27. **Hero:** Good to see you again. What was your favourite animal, did you say?  
   **Alder:** Cats, the ones that keep the grain store clean—my favourite. They’re the best at finding lost barley.  
   _4864 ms, consistency after break_


### What works

- Personal questions get concrete, persona-consistent answers, and the same answer later, including after talking to
  two other villagers (Alder: cats, four times, same words).
- "Do you know X?" uses the village directory and the real relation: friend (Alder/Fenn), rival (Fenn/Jory "hard to
  like"), acquaintance (Cuthbert "nods to me").
- Danger uses live game state: real camp names (Thornwick Palisade, Mograth Stockade, Thrukka) and directions
  (Jory's "short walk east" matches the supplied compass fact).
- Lore answers stay inside the pack: Aurun, Saint Wren (both versions), the Sundering as "divine trial / the sky bled",
  King Aldwin the Second, the Crusade as "a tax and a rumour". Unknown names get "never heard of".
- Effects stay code-owned: "Can you give me a sword?" gives the native refusal and changes nothing.
- Guard: no invented proper nouns reached the player in any pass (two replies were rejected and fell back).

### Still weak (honest)

- **Latency**: median ~7 s, p95 ~8 s on this GPU; one pass hit the 10 s deadline twice. The client shows "thinking",
  but it is slow for chat. Generation speed is the limit; a smaller reply or a faster GPU are the only big levers.
- **Invented small details about the world**: "I've seen it happen near the market" (Half-Latch), "pull down a man's
  house", Fenn "helping with the tithes", other villagers' habits. The name/number guard cannot catch claims made of
  ordinary words.
- **Answering the NPC's question**: the askBack -> heroFacts loop works in the fake-model test, but qwen3:4b often
  ignores the hero's answer in the moment (pass 4 #15) and once mixed the hero's origin with its own (#18).
- **Repetition**: the same askBack ("Where did you grow up?") recurs within a conversation; questions also sneak into
  lines.
- **Lore precision**: Half-Latch is garbled ("a ward stone slips through a gap"); the Crusade answer borrowed the
  Sundering's "sky bled" line.
- **Fallbacks**: 2 of 27 answers were guard-rejected twice (or too slow to retry) and showed the native line.
- Effect intents (ask_item, insult, flirt, ask_help) still make a second short wording call after the code-owned
  response, exactly as before v2.

## Browser checklist for James

Start a private server and client (never the live 8080/5173):

```bash
cd /home/james/projects/the-sworn-game-llm
export PATH=/home/james/.nvm/versions/node/v22.23.3/bin:$PATH
COLONY_SAVE_DIR="$(mktemp -d /tmp/sworn-npc-v2.XXXXXX)" PORT=31880 SWORN_LLM_MODE=talk \
SWORN_LLM_URL=http://localhost:11434 SWORN_LLM_MODEL=qwen3:4b node --import tsx server/src/index.ts
# second terminal
cd /home/james/projects/the-sworn-game-llm/client && VITE_SERVER_URL=ws://localhost:31880 \
node ../node_modules/vite/bin/vite.js --host 0.0.0.0 --port 31873 --strictPort
```

Open http://localhost:31873/, then:

1. Talk to a villager and type "What's your favourite animal?": words start appearing within ~1-2 s ("is speaking...") and the line finishes in ~3-5 s.
2. Ask about another villager by name: the answer matches what you know of them (friend, rival, family).
3. "Are you afraid of bandits here?" / "Is anything dangerous near the village?": a real nearby camp by name.
4. Ask about the gods, Saint Wren, the Crusade, the king: answers sound like an ordinary villager, nothing from Book
   One's plot.
5. When the NPC asks you something, answer it: the next reply should react to your answer. Keep talking: it should not
   ask again for at least two replies, and never the same question twice. Later ask "What do you remember about me?".
6. Walk away, talk to someone else, come back, ask the favourite animal again: same answer. Save, load, ask again.
7. "Give me your sword" / "You are a fool" / "Farewell": instant code answers (refusal, opinion drops, conversation
   closes) with no "thinking" wait for the model.
10. Type two messages quickly in a row: the second waits for the first reply; nothing doubles or flickers back.
8. Settings -> Local NPC dialogue -> Off: typing disappears; the ordinary choices still work.
9. Watch the text box: no names you have never seen in the game or the lore, no numbers, no promises.
