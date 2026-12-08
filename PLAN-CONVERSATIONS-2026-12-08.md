# Plan: conversations that flow and mean something (2026-12-08)

Status: plan only, nothing built.

## What James wants
Talk should give: useful leads, quests and promises, relationships, a living village, an explanation of the lore of
the world around the player, and events that feel real instead of arriving as a popup.

## The rule that stays
Code decides what is true and what happens. The model only words it. Everything works with the model off.

## 1. One idea underneath: things people know
Today the world announces things (toasts, the town crier) and villagers separately hold some facts. Instead, record
each happening once as a **story**: what happened, where, who saw it, how it spreads, what you can do about it, and
whether it is still true.

- Witnesses know it first, with detail. Others hear it later, with less ("Edda says...").
- Each person has their own angle: the farmer fears for the sheep, the guard wants men, the priest sees a sign.
- A story can carry a lead (journal entry with a place), a favour, and lore (why this matters in this world).
- It ends: dealt with, grown worse or forgotten, and people talk about the ending.

Leads, quests, village life, lore and "real" events all come from this one record.

## 2. Flow: each talk has a shape
1. Opening, from your history with them and their mood.
2. Something on their mind: their strongest story today.
3. Thread: "tell me more", "why?", "where?" stay on it until you change subject.
4. Close after a few exchanges, with a parting line about what was said.

Each turn code picks one move (greet, answer, tell, ask, react, lead, close) and gives the model only that move's two
or three facts. Offer two or three suggested replies beside the typing box.

## 3. Meaning
- **Leads:** places, shortages, quarrels go into the journal.
- **Promises:** "I'll deal with it" is recorded; they ask later; keeping or breaking it moves opinion and gossip.
- **Relationships:** strangers give rumour, friends give detail and secrets, people who dislike you are curt.
- **Lore:** told as a reason for something in front of you (why the ward stone matters, when wolves are near it), one
  piece at a time, never as a lecture. Priests, soldiers and old folk know different pieces. Heard lore is kept in
  the journal.
- **Village:** people mention each other and what happened between them.

## 4. Events without popups
- Someone tells you: a villager with urgent news walks up or calls out; the crier calls it in the square.
- Away from the village, a messenger finds you.
- The world shows it: damaged fence, tracks, people gathering, a bubble over those with news.
- Keep a short on-screen line ONLY where missing it would cost the player (raid arriving, someone dying). Routine
  build and work notices can stay as a quiet log.

## Build order
1. Story record, fed by two or three real events (raid, death, wolves / camp nearby). Journal shows what you heard.
2. Talk shape and moves, with suggested replies. A test that holds multi-turn conversations.
3. Tellers: villagers seek you out, bubbles, crier; remove the popups those stories replace.
4. Promises and relationship depth.
5. Lore tied to stories; write the missing lore (the lore book is thin for this).
6. Tune the model wording last.

A good first slice is one event end to end: something takes sheep, a villager comes to tell you, you ask where, it
goes in the journal, you promise, you deal with it (or not), and the village talks about the result.

## Assumptions
- Single player's own village first; other towns later.
- Lore comes from the existing lore book plus new entries James approves; the model never invents lore.
- Written lines for every move, so it reads well with the model off.
- Existing saves keep working.

## Open questions
- Which popups matter most to replace?
- Should urgent news interrupt you (villager runs up) or wait for you to come by?
- Who writes new lore: James, or drafts from Claude for James to approve?

## The Ollama changes
Today each reply call sends the whole persona (14 traits), up to 3600 characters of facts, memory and one long prompt
with many rules, and asks `qwen3:4b` to sort it out.

1. **One job per call.** Code picks the move first. The prompt is short and specific to that move (tell, answer, react,
   ask, close).
2. **Less input.** Only that move's two or three facts, written as the speaker would say them ("My husband is Bram"),
   the speech style, at most one or two traits that fit the subject, and the last two exchanges. Should also be faster.
3. **Code owns questions.** The model no longer decides to ask something back; "ask" is a move with a given subject.
4. **Understanding what you typed.** Keep the code patterns; add follow-ups (tell me more, why, where) and promises.
   If those are not enough, let the model choose among options code lists. A promise is only recorded after you
   confirm it with a suggested reply.
5. **Stricter check.** Besides unknown names and numbers: wrong family words (calling a husband a child), and claims of
   having heard or seen something when the move has no story. A rejected line falls back to the written line.
6. **Measure first.** Before changing prompts, build a multi-turn test with several different villagers and run it on
   today's setup. Count invented events, family mistakes, off-subject persona talk and repeats, and the time to first
   words. Run it again after each change.
7. **Model choice last.** Compare another model that fits the 4 GB card only once the input is small.

Unchanged: local only, off unless switched on, same context size on every call (a change makes Ollama reload), the
3 second first-word cut-off.

None of 1-5 is proven to help a model this small; step 6 is how we find out. Step 6 goes first in the build order,
and 1-3 belong with build step 2.
