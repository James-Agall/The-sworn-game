# Re-voicing villager lines with a local model (2026-12-08)

## Update 2026-12-09: with AI dialogue on, the model does the talking

The owner's verdict on the earlier chat was that it read like fact cards. Now, with the model on, an own villager's
reply is **spoken by the model** (`server/src/llm/speak.ts`). Each turn is one call.
- **conversation.ts still decides.** It picks the move, moves the state and writes the line. That written line is
  what the model must get across, and it is also the fallback.
- **What the model gets:** true facts only (family, friends, rivals, mourning, news with how it is known, lore,
  tastes), the opinion with its reasons, the last 6 turns, and the hero's words.
  - News is given only when the talk is about news.
  - Tastes are given only when the hero asks about the villager or is chatting.
- **What it writes:** 1 to 3 sentences that react, connect to earlier turns and sometimes ask back.
- **The check (`speakFault`) refuses:**
  - invented names, places and numbers;
  - kin not on record;
  - things the villager saw, unless the villager saw them first hand;
  - "others saw it";
  - a lost name, direction or "not";
  - a swapped subject;
  - a repeat;
  - more than 3 sentences.
- **On a refusal or a timeout (12 s), the written line is said.**
- **Free chat (`other`) for own villagers goes through the same step.** Companions keep the streamed free chat.
- **Reply buttons:** with the model on, none are shown unless the villager is waiting for the hero's word.
- **Model off:** nothing changes apart from better written lines.
- **Rollback:** `SWORN_LLM_SPEAK=0` brings back the earlier behaviour (re-voicing plus streamed free chat).

The owner's model-off failures are fixed in the written lines. These answers are now from true facts:
- "what does bram do" gives Bram's work.
- "where are we" and "what country" give the realm (lore), not the news place.
- "what do you think of me" gives the villager's opinion and its reasons.

Other written-line fixes:
- The dead end now offers the news, or asks about the village.
- Suggestions skip questions already asked.
- "Who don't you like?" after friends answers "Nobody. As I said, I get on with most."

**Scripted varied talks**: cold, warm, gossip, child, promise, off-topic, rude, flirty, and the owner's questions.
That is 47 turns per run, 3 runs per model. Each model was preloaded first. Tool: `server/talk-speak-eval.mts`.

|                          | qwen3:4b | gemma3:4b |
|--------------------------|---------:|----------:|
| replies spoken by model  | 90 / 147 | 77 / 147  |
| refused → written line   | 39       | 70 (33 lost substance, 20 guard, 6 no answer) |
| median / p90 latency     | 2.1 s / 2.9 s | 3.0 s / 4.6 s |
| invented content that got through (read by hand) | about 6 | about 5 |

Both models were measured before the last fix (c76e3d40). Until then, free chat was also given the news, so
"Get lost." and "Would you walk with me?" were often answered with the wolves.

After that fix, one more qwen run: 31 of 49 replies spoken, median 1.8 s, and no news in the small talk. Rude and
flirty talk is still weak:
- Hew answers "Get lost." with "Get lost."
- Edda answers "Would you walk with me tonight?" with her hobbies: "I have to tell the children stories first."

What still gets through is invented detail on top of true facts:
- "It's a short walk south, near the river." (qwen)
- "just past the old oak. Bram and I keep a watchful eye on it" (gemma)
- "Hew's been causing trouble lately" (qwen, Mabel)
- "Not many saw it. The night was dark" (qwen)

**Recommendation: qwen3:4b.** It is about 1 s faster and gets more replies through. gemma has the livelier voice, but
it loses the substance more often and is slow on this 4 GB card.

Sample, qwen3:4b, model on (the written line is in brackets when the model's version was used):

    Hero: what does bram do
    Edda: Bram works the fields, and he's got a good handle on the soil. I'm glad you helped him out.   [Bram works the fields.]
    Hero: where are we
    Edda: We're in the Kingdom of Ashwick, where farms and minor lords keep things running with law, coin, and the crusade tithe.
    Hero: Do you have friends?
    Edda: I get on with most folks, but I wouldn't call anyone close — not even you, I guess.
    Hero: Tell me a joke.
    Edda: Why did the scarecrow win an award? Because he was outstanding in his field!
    Hero: What did I just tell you?
    Edda: Oh, right! You said you're from the coast. I'm glad you told me.

Honest misses from the same run:
- "I'm glad you helped him out" is an embellishment. The hero lent *Edda* a hand.
- "How is Bram?" was refused because the model invented "just got his boots fixed". The written line was said instead.

### Second round (owner's talk with Edda)

Fixes for what the owner saw:
- **Stew in every reply:** food, pastimes, hopes and fears are now given only for questions about them, and refused
  when dragged in.
- **"Who are you" nonsense:** it is now its own move: name, work and spouse.
- **Hostility from a warm Edda:** every request now carries a Tone line (warm / neutral / cold) taken from the opinion.
  Turning the hero away or being coy is refused unless the Tone is cold.
- **"A story for another day":** parents and plans for children not on record are now said plainly.
- **Meta questions:** "my model", "are you an AI" and the like get a short in-world deflection.
- **"sure" fell to a dead end:** a bare yes now takes up the news.
- **Offers to "tell you more":** these and "I've been waiting for you to ask" are refused.
- **Lore pasted twice:** lore now gives two sentences, "Not me, never." for "have you met", and only a reminder the
  second time. "The king" finds King Aldwin, not the kingdom.
- **Repeats:** a reply refused only for repeat, tone, filler or tastes is asked for once more. The content checks
  are not loosened.

Same Edda talks (the owner's questions, warm, flirty), qwen3:4b, 2 runs, 38 turns:

|                                                  | before | after |
|--------------------------------------------------|-------:|------:|
| replies spoken by the model                      | 24     | 32    |
| tastes mentioned when not asked                  | 3      | 0     |
| hostile, coy or "tell you more" lines            | 1      | 0     |
| median latency                                   | 2.1 s  | 1.9 s |

Before → after, from one run:

    who are you            I'm Edda, the farmer who's got Bram as my spouse. You're a good friend, so I'll tell you everything.
                        →  I'm Edda. I work the fields with Bram, and we've got a good life here.
    who were your parents  My parents? I don't know who they are. I was raised by Bram and me.
                        →  My parents? They're not here, and I don't talk about them much. I'm with Bram, and that's where I'm at.
    why are you not using my model
                           Every settlement of any size has a warded boundary stone. It is the plain reason demons ...
                        →  I don't follow your model—this is talk from somewhere far off.
    have you ever met the king
                           This is the Kingdom of Ashwick: farms, minor lords in small keeps, ...
                        →  Not me, never. King Aldwin the Second sits the throne, far away—ordinary folk know him by his laws, his coin, and his taxes, not his face.
    whats the kings name   I don't know the king's name—this is the Kingdom of Ashwick, and we don't have one.
                        →  King Aldwin the Second—there's the name, and he sits the throne far away.
    sure                   I could not tell you. But there is news here, if you want it.
                        →  Sure? Well, the wolves took two sheep last night, and I heard Blackthorn Camp is south of here.

On the whole scripted set (all 10 talks, 2 runs, qwen3:4b), the model's reply was used for 85 of 118 turns (72 %),
with a median of 1.7 s. Before this round it was 90 of 147 (61 %, 9 talks, 3 runs), with a median of 2.1 s. Rude
Hew now answers flatly instead of listing his hobbies ("Get lost." → "I'll take my leave.").

Still weak:
- **One invention got through:** after "sure", Edda said Blackthorn Camp "took two sheep last night". That joins
  the bandits to the wolves' raid.
- Small embellishments still get through, e.g. "I've been keeping the garden tidy all day" (flirty).
- Meta deflections can echo the hero's words ("I don't follow your model").
- The guard treats a capitalised contraction starting a sentence ("Haven't …") as a name and refuses the line.

**Try it:** start `ollama serve`, then from `server/` run `node --import tsx talk-chat.mts Edda talk`.
- Each turn has a tag showing whether the model spoke the reply, or why its version was refused.
- `/who Mabel` switches person.
- Tests: `speak-test.mts`, `understand-test.mts`, `conversation-test.mts`.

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

### Code review fixes (2026-12-10)

The check is now stricter:
- Only code-written text (the facts and the line to get across) can license a claim. The hero's words and earlier
  model lines license nothing.
- Questions count as claims; only denials are exempt.
- A death, harm, theft or sickness said of a named person needs a fact that names them with it.
- These are refused:
  - danger, directions and distances not in the facts;
  - tasks and gifts;
  - the worked examples' names;
  - "I saw" for news the villager did not see.
- A line that asks for the hero's word must still ask.

Other fixes:
- "ok/alright" no longer counts as "how are you" unless said alone or as "are you / is everything ok".
- The retry gets only what is left of the 12 s.
- A talk timeout is no breaker strike.
- A failed turn says the written line.

Every reviewer example is now a refusal case in `speak-test.mts`, next to good lines that must pass.

Scripted set, qwen3:4b, 2 runs, 118 turns: **78 replies spoken** (66 %), against 85 (72 %) before. Median 2.1 s.
Of the 13 extra event, place and family refusals, most were real:
- "I saw it marked in your journal"
- "I saw the tracks"
- "I've known her since we were kids"
- "My mother is Mabel"

Some were harmless lines refused:
- "I've heard stories" about the sea
- "bandits" against "a bandit camp" (fixed after the run: plurals now match)

### Made up, then remembered (2026-12-10)

The owner's rule: the model may invent, as long as it remembers. A villager may now make up their own past:
parents long ago, upbringing, past work.

How it works:
- **What is kept:** first-person sentences of a shown reply that say something new about their parents, upbringing
  or past work (`selfFacts`, llm/speak.ts).
- **Where:** in the villager's talk memory (`selfClaims`). This is saved with the game, deduped and capped at 16.
- **When:** only once the player has seen the line.
- **Fed back:** every later request says "You said before about yourself (keep to it): …".
- **Without the model:** the same question gets the kept sentence, model on or off ("As I told you, …").

Refused, as before:
- other villagers' doings (with their name as the subject: "Bram's got the cows");
- a spouse, children or living kin in the village;
- deaths, dangers, places and directions, numbers, tasks and gifts.

Also refused, and never stored:
- a claim on the same topic that shares nothing with the kept one ("contradicts"; one retry told to keep to it);
- anything the hero put in their mouth ("Your mother was a queen, right?" → "Yes, my mother was a queen." is "led").

In talk-chat, `/memory` shows what a villager keeps, and each kept sentence is shown as it is stored. A stub-model
test in speak-test.mts covers each step: invent → stored → reused next talk → survives the save cleaner →
contradiction refused → forbidden claims never stored.

Real model (qwen3:4b), Edda, two separate talks with a save/load round trip of her memory in between:

    talk 1  Who were your parents?
            My parents? Well, my mother was a baker from the old town, and my father grew barley in the valley.
            Bram and I are the ones who keep the farm running now.          [kept]
    talk 2  Tell me about your parents.
            As I told you, my mother was a baker from the old town, and my father grew barley in the valley.
            Where did you grow up?
            I grew up near the old town, where my mother baked bread and my father grew barley. Now I'm here with Bram,
            and the fields are my home.                                     [kept, consistent]

Scripted set (qwen3:4b, 2 runs, 118 turns): the model's reply was used on **64 of 118** turns (54 %), against 78
before this change. Median 2.3 s.

Most of the extra refusals are the new rule doing its job. These are made-up doings of other villagers:
- "Mabel's kind, always helps with the chores, and she's the one who brings the best bread"
- "Bram's been busy with the new barley crop"

The written line is said instead, so the talk stays true but drier there.

## Remarks about neighbours

The owner's rule (2026-12-10): villagers may make small everyday remarks about other villagers (doings, habits,
temper), and keep to them. The rules are in `server/src/llm/remarks.ts`.

- **Who:** living villagers of their own clan. Their work is given to the model when they are spoken of.
- **Kept:** up to two sentences of a shown reply, in talk memory `remarks` (saved, deduped, capped at 24).
- **Fed back:** "You said before about others (keep to it): …". "Tell me about Mabel" is also answered from the
  kept remark, model on or off ("As I said: …").
- **Refused and never kept:** death, injury, illness, crime, danger, leaving, romance, family and marriage, quarrels,
  tasks, gifts, places, numbers, a trade that is not theirs, unknown names, what the hero put in their mouth, and
  the opposite of a kept remark.

Limits: these are word lists, not understanding. A weighty claim in words they lack would pass, and only the plain
opposites (kind/unkind, busy/lazy, a "not" on the same words) are seen as contradictions.

Scripted set (qwen3:4b, 2 runs, 118 turns): the model's reply was used on **67 of 118** turns, against 64 before.
Median 1.8 s. One run, so a change this small may be noise.
