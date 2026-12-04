# NPC talk v2: real-model evaluation (2026-12-04)

Model **qwen3:4b** via Ollama 0.40.19 on James's laptop (RTX 3050 4 GB; `ollama ps` shows 29% CPU / 71% GPU), reached
from WSL at http://localhost:11434. Script: `server/npc-talk-v2-eval.mjs` (private port 31890, fresh temp
`COLONY_SAVE_DIR`, `COLONY_WORLD_SEED=13`, `SWORN_LLM_MODE=talk`). Six villagers spawned; A and B made friends, B and C
rivals; 27 scripted questions across three villagers, then back to the first. Latency = time from sending the typed
message to the final (non-thinking) dialogue on the WebSocket, end to end.

Typed-talk settings: one `converse` call per message, num_ctx 4096 (also the preload and every other request, so the
model is never reloaded), num_predict 220, temperature 0.6, think false, deadline **10 s**. The plan said ~8 s; pass 2
at 8 s timed out 2 of 27 replies, so it was raised to 10 s (see "still weak").

## Iterations

| Pass | Change | Median | p95 | Timeouts | Native fallbacks |
|---|---|---|---|---|---|
| 1 | first prompt, 8 s | 7.0 s | 8.5 s | 4 / 27 | 1 |
| 2 | shorter output instructions, no copyable examples | 6.3 s | 8.0 s | 2 / 27 | 0 |
| 3 | 10 s deadline, trailing question moved to askBack | 8.0 s | 10.0 s | 2 / 27 | 0 |
| 4 (below) | lines under 35 words, askBack at most 1 in 3 and only about the hero | **6.9 s** | **7.9 s** | 0 / 27 | 2 |

Direct timing (pass 1 payload, warm): prompt ~1,760 tokens evaluate in ~0.1 s when cached; generation runs at
~13-17 tokens/s whatever the context size (2560 / 3072 / 4096 tested), so reply length is the whole cost. A reply is
~80-130 tokens of JSON. Cold start (model not loaded) adds ~6-8 s once.

## Transcript, pass 4 (final code except the greeting fallback text)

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


## What works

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

## Still weak (honest)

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

1. Talk to a villager and type "What's your favourite animal?": a real answer after "thinking" (expect ~5-8 s).
2. Ask about another villager by name: the answer matches what you know of them (friend, rival, family).
3. "Are you afraid of bandits here?" / "Is anything dangerous near the village?": a real nearby camp by name.
4. Ask about the gods, Saint Wren, the Crusade, the king: answers sound like an ordinary villager, nothing from Book
   One's plot.
5. When the NPC asks you something, answer it; two messages later ask "Do you remember where I'm from?".
6. Walk away, talk to someone else, come back, ask the favourite animal again: same answer. Save, load, ask again.
7. "Give me your sword" / an insult / "farewell": refusal with no item, opinion drops, conversation closes.
8. Settings -> Local NPC dialogue -> Off: typing disappears; the ordinary choices still work.
9. Watch the text box: no names you have never seen in the game or the lore, no numbers, no promises.
