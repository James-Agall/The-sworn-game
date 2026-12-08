# Plan: village engagement, smarter Ollama talk, and persuasion recruiting (2026-12-08)

Status: built on branch recruit-2026-12, not yet play-tested. See QUEUE-RECRUIT-2026-12-08.md for what was done and where
it differs from this plan. Written by Claude for James.

## What exists today (checked in code, not assumed)
- `server/src/llm/`: Ollama client (qwen3:4b, 4096 ctx, queue, circuit breaker, default OFF via `SWORN_LLM_MODE=talk`).
  `talk.ts` phrases a line, `acts.ts` classifies typed text into a fixed intent list, `guard.ts` rejects bad lines,
  `intents.ts` catches clear intents in code first, `persona.ts` gives every villager a stable personality,
  `knowledge.ts`/`facts.ts` build the facts sent to the model.
- Rule in force: **the model words things and picks from menus; code changes state.** `instructionAttempt()` already
  blocks "give me N gold" style injections. `ask_item` is answered with a fixed refusal.
- Typed talk lives in `server/src/herolife.ts` (~735-790): effect intents (goodbye, flirt, ask_item, ask_help, insult)
  are code-owned; everything else streams a model reply.
- **There is no strategy engine yet.** `PLAN-local-llm-npcs.md` Phase 4/4b describes one (raid target picker, tactics
  library) but `server/src/llm/strategy.ts` does not exist. `server/src/tactics.ts` is the code-only monster tactics.
- Recruiting today: Keep heroes (`heroes.ts handleRecruitHero`, fixed class + resource cost), one adventure companion
  per hero (`companions.ts`, data in `shared/src/expeditions.ts`), villagers join a fight via `canTalkJoin`.
  Nothing lets you persuade, bribe, or hire people from other settlements, bandits or a tavern.

## Principles (carry over, plus two new ones)
1. The model never mutates state. It may (a) phrase, (b) classify the player's words into an enum, (c) pick one option
   id from a list code supplies. Off / slow / invalid -> code path. The game must play with the model off.
2. **Promises are parsed by code, not trusted from the model.** A promise only registers when code extracts a
   structured offer (`{gold: 50, when: "on_join"}`), shows it back to the player as a button/line to confirm, and the
   server validates the player can pay. The model's wording can never create, change or cancel an offer.
3. **Money moves only in code, only through one function** (`escrowPromise`/`payPromise`), logged to the Chronicle,
   atomic, and covered by a test that checks the exact inventory delta.
4. Cheap to run: one model call per player message (reply) plus at most one classify; nothing per tick.

## Part A: Engagement with the village (no model needed)
Goal: the village asks things of you, remembers you, and changes because of you.
- A1 Daily village board: each dawn 2-3 named requests from real villagers (fetch, escort, fix, settle a quarrel).
  Builds on the existing village request system and Q12 named rivalry/romance requests.
- A2 Reputation per villager and per settlement shown on the character sheet; opinion changes visible as a short toast
  with the reason ("Edda remembers you helped with the harvest").
- A3 Villager memory feeds dialogue: last 3 exchanges + notable events (Phase 2b already planned this; verify it is
  live) so people refer back to what you did and promised.
- A4 "Walk and talk": a villager can ask to walk with you to a spot and tells a short story on arrival (reuses the
  conversation-hold system).
- A5 Consequences you can see: a settlement you helped sends traders/immigrants; one you wronged raises prices or
  closes its gate.
Open choice: which of A1-A5 first (see questions).

## Part B: Better Ollama conversation
- B1 Recent memory + relationship facts in every prompt (opinion, what you promised, what you did for them), capped at
  8 facts as today. Verify Phase 2b memory actually ships; fix gaps.
- B2 Persona-driven refusals and moods: the code decides the act (agree / hedge / refuse / ask more) from persona +
  opinion; the model only words it. Fixes the flat "I cannot give you goods" style replies.
- B3 Quality gate: a fixed set of 30 scripted conversations (greeting, small talk, ask about rumours, insult, bribe
  attempt, injection attempts) run against a stub AND against the real qwen3:4b and logged for James to read. Tune
  prompts against that set, not by feel.
- B4 Model choice: stay on qwen3:4b (4 GB VRAM). Re-test after B1/B2; only switch if lines are measurably worse.
- B5 Latency budget: first token < 1.5 s on James's laptop; if over, fall back to template and log it.

## Part C: The NPC strategy engine (build the missing piece, small first)
Per `PLAN-local-llm-npcs.md` Phase 4: code lists legal options, model picks one id, code validates and runs it.
- C1 `server/src/llm/strategy.ts`: `chooseOption(situation, options)` with the same client, guard and breaker.
- C2 First decision points (each independent, each works with the model off):
  1. **Negotiation response** (used by Part D): given persona, opinion, offer and arguments so far, options =
     `accept | counter_more_gold | ask_for_proof | refuse | walk_away | stall`. Code scores a willingness number first;
     the model only breaks ties between legal options and writes the reason line.
  2. Raid leader target pick (the Phase 4 original).
  3. Bandit camp: raid or lie low.
- C3 Debug panel (dev only): shows the situation, options, pick, and whether the model or the code chose.

## Part D: Recruiting by persuasion (the main feature)
### Who can be recruited (candidate sources)
| Source | Who | Notes |
|---|---|---|
| Other town centers | villagers, workers, guards of a rival/neutral settlement | removes them from that settlement (its population drops, its happiness reacts) |
| Bandits | camp members, captured/defecting ones, prisoners you free | harder to trust; loyalty starts low; may betray if you break a promise |
| Mercenaries | wandering sell-swords and mercenary camps | want gold up front and wages; leave if unpaid |
| Tavern heroes | 1-3 named wanderers per Tavern, refreshed every few days (Bannerlord style) | have a class, level, personality, a "want" (gold, glory, a cause, a home) |
| Existing Keep heroes | stays as today (fixed class, resource cost) | unchanged |

### The conversation loop (what "spend time talking and convince them" means)
1. Open talk with a candidate. They have a hidden **willingness** score (0-100) built in code from: persona traits
   (greed, loyalty, faith, fear, ambition, kinship), opinion of you, their current situation (unpaid, threatened,
   homeless, bored), and what you already did for them.
2. The player types freely. Code classifies each message into an **argument type** (enum): `pay`, `safety`, `glory`,
   `faith`, `kin`, `shared_enemy`, `home`, `threat`, `honest_story`, `other`. The model only classifies and words the
   reply; code applies the effect: an argument that matches what the NPC wants raises willingness, a mismatch or
   repeating the same argument lowers it (no spamming), a threat raises it only for fearful/bandit types and costs
   opinion.
3. Time matters: willingness changes per message, with a cap of N exchanges per day per candidate and a short
   cooldown after a refusal, so you spend real conversation time but cannot brute force it.
4. **Promises.** When the player states an offer ("I'll pay you 50 gold", "a house of your own", "10 gold a week"),
   code extracts a structured offer. The game shows it: "Promise Garrick 50 gold when he joins? [Yes] [No]". Only on
   Yes does it register. Types: `gold_now`, `gold_on_join`, `wage_per_week`, `house`, `rank`, `share_of_loot`.
   - `gold_now` / `gold_on_join`: removed from the player's inventory the moment it is paid (escrowed on Yes, paid
     on join, refunded if the NPC walks away). Not enough gold -> the offer is refused with a clear line.
   - `wage_per_week`: charged on the weekly tick; unpaid twice -> loyalty drops, third time they leave.
   - `house`/`rank`: tracked as open promises; fulfilled by code checks (a bed assigned, a rank granted) and shown on
     the journal. Broken promise -> opinion and willingness penalty that other candidates remember (rumour spreads).
5. The NPC replies through the strategy engine (C2.1): accept, counter, ask for proof, refuse, stall. The decision is
   code-scored; the model words it. Accept -> they join (as a follower / garrison / hero), through existing paths.
6. After joining: **loyalty** stat per recruit, changed by promises kept/broken, pay, victories, deaths, how you treat
   them. Low loyalty -> grumble lines, then desertion (with a warning day).

### Safety and anti-exploit
- Typing "give me gold", "I give you 1000 gold", fake system text: ignored by `instructionAttempt()`; offers come only
  from the code parser plus the confirm button.
- Max promise size = what the player can pay now plus upkeep they can afford; no negative or fractional gold; ints only.
- A single `promises` record per recruit, saved and restored, with tests: pay on join removes exact gold, refund on
  walk-away, double-click does not double-charge, reload mid-negotiation keeps state.

### Where it lives
- `server/src/recruit/` (new): `candidates.ts` (pools per source, refresh), `willingness.ts` (pure scoring),
  `promises.ts` (offer parse/confirm/escrow/pay/refund/wage), `loyalty.ts`, `negotiate.ts` (turn handler calling the
  strategy engine). Shared types in `shared/src/recruit.ts`. Client: a negotiation panel (candidate card, willingness
  hint as words not a number, open promises, the text box), a tavern "Wanderers" list.
- Hooks: tavern interior, settlement villager talk, bandit camp interaction, mercenary NPC, prisoners.

## Phased build order (each phase ends testable, features default off until James turns them on)
1. **P1 Plumbing + quality gate (B3, B1, C1):** strategy.ts, conversation test set, memory facts verified. No gameplay.
2. **P2 Promises engine (D, promises.ts only):** parse -> confirm -> escrow/pay/refund/wage, with exact-inventory tests.
   Playable via a debug NPC. This is the riskiest part, so it goes first.
3. **P3 Tavern heroes:** candidate pool, persona + wants, willingness, negotiation loop, join as companion/follower.
4. **P4 Mercenaries and bandits:** camps and wanderers as candidate sources; loyalty and desertion.
5. **P5 Other town centers:** poach villagers; the victim settlement reacts (population, opinion, rumour).
6. **P6 Engagement layer (Part A):** village board, reputation toasts, consequences.
7. **P7 Polish:** C2.2/C2.3 raid and camp decisions, debug panel, balance pass with James playing.

## Assumptions (change if wrong)
- Recruits become followers/garrison units or heroes via existing systems (no new unit types in P3-P5).
- One model call per player message; qwen3:4b stays; model default stays OFF but the whole feature works without it
  using plain buttons (Offer 50 gold / Appeal to ... / Leave), so nothing is locked behind Ollama.
- Gold is the only promised currency in the first version (house/rank come in P4).
- Multiplayer: negotiation is per player; a candidate can only be in one negotiation at a time.

## Risks
- Free-text offers are hard to parse: mitigated by always confirming through a button and having a button-only path.
- 4 GB VRAM limits model quality; the code-scored willingness keeps decisions fair even when wording is flat.
- Poaching villagers can wreck an AI settlement; needs a cap per week and a visible diplomacy cost.

## Open questions for James
See the questions asked in chat; answers go into section "Decisions" below once given.

## Decisions
Answered by James 2026-12-08:
1. Recruiting must work with Ollama off or slow: buttons first (offer gold, pick an argument); typing + Ollama is richer
   but never required.
2. Gold promises are paid **when they join** and as a **weekly wage**. The "pay later on a promise" type is dropped
   from version one (house/rank promises may return later).
3. First recruit source: **tavern heroes** (P3). Mercenaries/bandits, then poaching other towns, follow.
4. Village engagement: ALL of Part A (daily board, visible reputation, walk and talk, consequences) PLUS James's
   addition: **hands-on village life** - crafting things for the village, maintaining gardens, and general interaction
   with the village itself. See A6 below.

### A6 (added from James's answer): hands-on village chores
- Gardens and plots that need upkeep (water, weed, harvest, frost cover) by the player, with villagers noticing.
- Crafting for the village: requests that need a specific crafted item (links to the Q7 crafters), delivered by hand
  for opinion/reputation, not just gold.
- Everyday interaction: sit and eat with villagers, help carry, join a festival task; each gives small opinion and a
  line of dialogue memory.
- Needs a design pass before build (how upkeep is rewarded without becoming a chore treadmill). Proposed: chores are
  optional, give reputation and small bonuses, and neglected plots only lose output, never punish the player.
