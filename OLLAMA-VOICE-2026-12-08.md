# Re-voicing villager lines with a local model (2026-12-08)

Branch `ollama-voice-2026-12`. Laptop RTX 3050 with 4 GB, Ollama 0.40.19, models `qwen3:4b` and `gemma3:4b` (nothing new pulled).

## In short

- **Before:** the model added nothing. With the old prompt qwen3:4b handed back 27 of 34 lines word for word and pasted
  the speech-style words into the rest ("I fear the quick and gossipy dark under the trees"). 0 of 50 replies were
  re-voiced. gemma3:4b did the same (2 of 25 used, and both were junk: "say: Mabel and I do not get on.").
- **Now:** with worked examples and plain directions for each voice, **qwen3:4b re-voices 30 of 75 replies (59 % of
  the 51 it is asked about)** and **gemma3:4b 34 of 75 (67 %)**. Same 3 scripted talks, 3 runs each, model warmed up
  first. No invented event, family member or place got through in either model's 6 runs (all lines read by hand).
- **Not perfect:** about 1 accepted line in 8 drifts in meaning a little (examples below). Most re-voicing is light:
  contractions, "Truth is,", "you see", "mark you".
- **The earlier gemma3:4b run was not a fair test:** it was a cold load. The first chat calls after loading take
  20 s and more. With the 4000 ms timeout, three timeouts trip the client's breaker, so every timed call was refused.
  The eval now warms the model with a long timeout before it starts timing.
- **gemma3:4b cannot answer in JSON reliably.** Under a JSON schema it often closes the line with a curly quote `”`.
  The JSON string never ends, so it runs to the token limit (about 9 to 12 s) and the reply is invalid: 11 to 17 of 28
  calls, depending on the prompt. In plain text it works, so re-voicing now asks gemma for plain text.
- **Recommendation:** keep **qwen3:4b** and **leave re-voicing on** with the new prompt (reasons at the end).

## What was changed

| File | Change |
|---|---|
| `server/src/llm/revoice.ts` | New prompt. 5 worked examples sent as earlier chat turns; each passes the check, and a test makes sure. Each of the 10 persona speech styles gets plain directions written in code (`VOICE`), and the model sees those directions, never the persona's own words. The hero's words are no longer sent (the model echoed them). Plain-text answers for gemma, JSON for qwen (`revoiceAsText`; `SWORN_LLM_REVOICE_TEXT=1/0` overrides). Two new checks: `negation` (a "not" gained or lost) and `swapped` (a person turned round next to a verb, e.g. "you lent me a hand" becoming "lent you a hand"). `revoiceDetail()` returns what the model said and why it was not used. `revoice()` is unchanged for the game. |
| `server/src/llm/client.ts` | `chat(messages, {format?, stop?})`: a low-priority `talk` job that takes a whole message list and returns the reply text (JSON or plain). Nothing else changed. |
| `server/talk-multi-lib.mts`, `server/talk-multi-eval.mts` | The transcript shows the model's own answer under each line it was not used for, and the reason (`unchanged`, `style`, `guard`, `family`, `event`, `question`, `negation`, `swapped`, `lost`, `added`, `timed out`, `invalid`, `breaker`). Fault counts are added to the summary. Untimed warm-up with a 60 s timeout; the run stops if the warm-up gets no answer. |
| `server/conversation-test.mts` | Tests for `negation`, `swapped`, an `event` case ("had it from others" turned into "heard it from others"), the examples passing the check, and every speech style having directions. The existing checks are untouched and still pass. |
| `server/llm-regression.mts` | `chat()` sends the stop words and no schema, and returns the text. |

The rule still holds: code decides the move and writes the line, the model only rewords it, and with the model off
nothing changes (`talk-multi-test.mts` with the model off: 0 re-voiced, same lines). No check was loosened.

## Numbers

Multi-turn eval (`server/talk-multi-eval.mts`): Edda, Oswin and Mabel, 29 turns per run. Lines decided in code
(goodbyes, requests) and the exact ones (lore, "where", promises, lines under 5 words, quoted words) are never sent
to the model.

| | qwen3:4b, old prompt | gemma3:4b, old prompt | **qwen3:4b, new** | **gemma3:4b, new** |
|---|---|---|---|---|
| runs | 2 | 1 | 3 | 3 |
| replies | 50 | 25 | 75 | 75 |
| sent to the model | 34 | 17 | 51 | 51 |
| **re-voiced line used** | **0** | 2 (both junk) | **30** | **34** |
| model returned the line unchanged | 27 | 14 | 5 | 3 |
| rejected by the check | 7 (6 style, 1 guard) | 1 | 16 | 13 |
| ...of which | | | negation 7, question 5, family 2, guard 2 | question 6, style 3, event 2, added 1, negation 1 |
| timed out | 0 | 0 | 0 | 1 |
| median / slowest call | 1235 / 2967 ms | 1779 / 3461 ms | **1578 / 2470 ms** | **2011 / 4024 ms** |
| accepted lines with meaning drift (read by hand) | – | – | 4 of 30 | 3 of 34 |
| invented events, family or places accepted | – | – | 0 | 0 |

Prompt-shape trial: 14 written lines × 2 voices = 28 calls per variant, check applied, timed after warm-up.

| Variant | qwen3:4b used | gemma3:4b used |
|---|---|---|
| v0 old prompt (JSON input, persona words) | 0 / 28 (21 unchanged) | 3 / 28 (23 unchanged) |
| v2 new instructions + voice directions, no examples | 13 / 28 (9 "lost") | 5 / 28 |
| v3 examples, persona's own words as the voice | 14 / 28 | 8 / 28 (17 invalid JSON) |
| v1 examples + directions, JSON | 20 / 28 | 13 / 28 (11 invalid JSON) |
| **v4 v1 + 2 more examples ("who did what", "no new questions"), JSON** | **22 / 28**, median 1256 ms | 12 / 28, median **9481 ms** (14 invalid) |
| **v5 v4 with plain-text answers** | 0 / 28 (writes its reasoning: "Okay, the user wants me to...") | **23 / 28**, median 1668 ms |

The examples do most of the work. Without them the model either copies the line or rewrites too much.

Speed: both models only partly fit on the GPU here. Ollama put 26 of 37 qwen3 layers and 14 of 35 gemma3 layers on
the GPU, with about 3.2 GB free; Steam also holds GPU memory. The longer prompt with examples costs qwen about
0.3 s per call (1.24 s before, 1.58 s now, median), and Ollama reuses the cached shared start of the prompt. gemma's
slowest call is right at the 4000 ms timeout.

## Sample lines (written → used), including bad ones

Full transcripts: `docs/llm/voice-2026-12-08/` (`before-*`, `after-*`, `prompts-*`).

qwen3:4b, good:
- "If you want the truth, I fear the dark under the trees." → "Truth is, I fear the dark under the trees."
- "I have no children. I am married to Bram." → "I've got no kids, but I'm married to Bram!"
- "I work at my craft. It keeps me fed." → "I work at my craft—keeps me fed, you see."
- "Mabel and I do not get on." → "Mabel and I don't get along, you see."
- "Not much, if I am honest. I keep out of the way." → "Not much, honest. I keep out of the way."

qwen3:4b, accepted but wrong or weak:
- "...I fear for the fields and the beasts." → "...Fears for the fields and beasts." (no subject) and "...but I fear the fields
  and beasts." ("fear for" became "fear").
- "Nothing you have not already heard from me." → "Nothing you've not heard from me yet." (slightly off).
- "Is that so? I am glad you told me." → "Ah, glad you told me! That's sweet." (the "Is that so?" is dropped and
  "That's sweet" added; harmless, but not the line).

qwen3:4b, rightly rejected:
- "Good to see you! I haven't forgotten—lent you a hand, remember?" (who helped whom turned round; rejected as `question`.
  In an earlier run it came without the question mark and was accepted, which is why `swapped` was added.)
- "Good to see you! Lend me a hand, and I'll never forget it." (now a request; rejected)
- "Bram's my husband, you know." (true, but "husband" is not in the written line, so `family`: the check stays strict)

gemma3:4b, good:
- "My family is my own business." → "My family is my own business, mark you."
- "It is good to see you. I have not forgotten: you lent me a hand." → rejected in these runs (it asked "isn't it?"), but in
  an earlier full run: "It's good to see you, it is! And I haven't forgotten – you lent me a hand, you did."
- "Mabel and I do not get on." → "Mabel and I, we don't get on at all, you see."
- "There is not much more to tell." → "There isn't much more to tell, you see."
- "I remember: you lent me a hand. We spoke of the camp that threatens us." → "I do recall: you lent me a hand. We spoke
  of that camp that threatens us, you know."

gemma3:4b, accepted but wrong or weak:
- "If you want the truth, I fear the dark under the trees." → "If you want the truth, you should fear the dark under the
  trees, you know!" (meaning changed)
- "Wolves took two sheep... I saw it myself. We were lucky it was not the fields." → "Well, wolves took two sheep from
  the north pasture last night, you see! We were lucky it wasn't the fields, bless us." ("I saw it myself" dropped)
- "Nothing you have not already heard from me." → "...from me, straight away." (odd)
- A strong tic: "you see" or "you know" ends most lines, whatever the voice.

gemma3:4b, rightly rejected: "I only had it from others" → "I only heard it from others" (`event`. It is close in
meaning, but "heard" is a witness word and the check stays strict). "...it keeps me fed, quick as you like!" (`style`:
"quick" comes from the persona "quick and gossipy").

## Recommendation

1. **Model: keep qwen3:4b.** gemma3:4b gives a slightly better voice: more lines used (34 against 30) and a more
   period-sounding style ("mark you", "bless us"). But:
   - it is slower: median 2.0 s against 1.6 s, and its slowest call (4.0 s) reaches the timeout;
   - only 14 of 35 layers fit on this GPU;
   - it cannot answer reliably under a JSON schema. The game's other model features (typed replies, fact extraction,
     classify, raid targets) all ask for JSON. I did not test those with gemma, but they would very likely hit the same
     runaway curly quote.
   Two models do not fit in 4 GB together, so gemma for re-voicing only would mean reloading models all the time.
2. **Re-voicing: leave it on** with the new prompt. It now does something: about 40 % of replies come out reworded,
   and none invented a fact in 150 replies. The cost is about 1 accepted line in 8 drifting slightly in meaning. If even
   small drift is unacceptable, turn it off. Nothing else depends on it, and the written lines stand as they are.
3. If gemma is ever wanted for everything, the JSON calls need a plain-text path like the one re-voicing now has. That
   should be measured first.

## How to repeat

```
# from server/, with Ollama running
SWORN_LLM_MODEL=qwen3:4b  node --import tsx talk-multi-eval.mts out-qwen.md 3
SWORN_LLM_MODEL=gemma3:4b node --import tsx talk-multi-eval.mts out-gemma.md 3
node --import tsx conversation-test.mts && node --import tsx talk-multi-test.mts && node --import tsx llm-regression.mts
npx tsc --noEmit -p .
```

The eval loads, warms up and then times. If one model is already loaded, Ollama unloads it to load the other (4 GB).
