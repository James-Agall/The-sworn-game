# Queue: persuasion recruiting, engagement, strategy engine (2026-12-08)

Branch `recruit-2026-12` (worktree `../tsg-recruit`). Worked by Claude, one item at a time, one commit per item, tests per item.
Rules: the model only words things / picks from menus; code moves gold and state. Every feature works with Ollama OFF.
Do not push, touch the live game (ports 5173/8080) or saves. Status is updated in the table as items finish.

| # | Item | Status |
|---|---|---|
| R1 | Typed persuasion in tavern talk (offers + arguments read by code; Ollama only rewords replies) | done |
| R2 | Strategy engine core (`llm/strategy.ts`): pick-from-menu, validation, fallback; used by negotiation tie-breaks | done |
| R3 | Mercenaries and bandit defectors/prisoners as recruit sources (loyalty stat, desertion on broken wage) | done |
| R4 | Poach villagers from other town centers (weekly cap, victim reacts, rumour) | done |
| R5 | Village engagement: daily board, reputation view with reasons, consequences | done (scoped) |
| R6 | Walk-and-talk and hands-on village chores (gardens, crafted requests, shared meals) | done (not played) |
| R7 | Raid leader target pick + bandit camp decision via strategy engine | done (raid edge) |
| R8 | Q9/Q10/Q11 on by default (flags become opt-out) and fix tests that assumed off | done |
| R9 | Tidy: stale water comment (`shared/src/progression.ts`), full test-suite run, review notes | done |
| R10 | Loyalty per recruit; house and rank promises; dead recruits stop drawing wages | done |
| R11 | Negotiation card, model picks the manner of a reply, strategy debug panel | done |
| R12 | Village consequences (traders, settlers, shut gates) and fort reinforcements | done |
| R13 | Talk quality: 30-message set, persona refusals, memory facts, first-word cut-off | done |

## Item notes
- R1: in a recruit conversation (Talk.recruitId) the typing box goes to `classifyArgument` + `parseOffer`; offers still need the
  Confirm button. `instructionAttempt` blocks injections. If Ollama is on, the reply is reworded by `phraseLine` (guarded); off = fixed lines.
- R2: `chooseOption(situation, options)` returns an option id or null; code validates and falls back to the code-scored choice.
- R3: new candidate sources reuse negotiate/promises; bandits start with low loyalty and may betray if wages go unpaid.
- R4: candidates come from rival settlements' real villagers; hiring removes the villager and lowers that town's opinion of you.
- R5: village board uses the existing village request system; reputation toasts always name the reason.
- R6: chores optional; neglect only lowers output, never punishes.
- R7: Phase 4 of PLAN-local-llm-npcs.md, legal options only, easy difficulty uses random 30% of the time.
- R8: `SWORN_DAWN_DRAFT`, `SWORN_HOME_LOTS`, `SWORN_BLOOD_NIGHT` become `=== "0"` to disable.

## Log
- R1 done: typed offers/arguments read by code (Confirm still required), injection ignored, reply quote rewordable by Ollama when on (guarded), typing box allowed in recruit talk even with Ollama off. Tests: recruit-flow (seeded), llm and talk suites pass.
- R2 done: llm/strategy.ts chooseOption (legal ids only, validation, code fallback, easy-difficulty random share). Negotiation stays code-decided on purpose (fair, sync); engine is used by R7.
- R3 done: sellswords (2 per tavern, greedy, quit after 2 unpaid weeks) and former bandits (only after a camp is broken, cheap, quit after 1 unpaid week) join the tavern list. Deal.missLimit saved.
- R4 done: leaders/captains of standing towns (not hostile/wary) offer 2 restless residents per week; each hire costs 6 relation and a toast, cap 2 per town and 3 total per week, saved. Talk-only (no real villager entity removed; the town is not depopulated).
- R5 done (scoped): the village already had daily requests (max 3, with journal entries and map markers), per-villager reasons and gossip. Added the missing piece: journal entry 'How the village sees you' (opinion bands and the top recent reasons). Consequences: kept to existing relation/price effects; no new balance changes made without play-testing.
- R6 deferred: gardens (hoe, watering can, frost) and crafted fetch requests already exist; a genuinely new walk-and-talk needs a new request kind through ~10 switch sites in village.ts plus villager movement orders, which cannot be validated without playing. Proposal for James: add kind 'walk' (villager asks you to come to a marked spot; arrival + talk completes it; reward = opinion + a story line) in a play-tested pass.
- R7 done (raid edge only): at each dawn, if Ollama is on, the model picks which edge tonight's raid approaches from (options: 4 edges with wall/tower/gate counts per side; fallback = least defended; easy difficulty 30% random). Model OFF = random edge exactly as before. Bandit-camp lie-low and fort reinforcements not done. Tests: recruit-raidedge, raid-cap, raid-march.
- R8 done: dawn council, home lots and Blood Night are on by default (=0 turns each off). run-tests.mjs sets all three to 0 for every suite so existing suites keep their assumptions; tests for the features set them on. Smoke 35/35. Found: homestead-watch-test fails ('Prey replenished near a staffed hut') on clay-pit-anywhere too, not caused by this branch.
- R6 done 2026-12-08: walk-and-talk favour (village.ts walkStep); "Share a meal" and "Lend a hand" talk choices (once a day each, no penalty for skipping). Tests: village-walk, village-chores. Not played.
- R4 follow-up 2026-12-08: a poached resident now really leaves their town; the place is refilled after 28 days (recruit/departed.ts). Test: recruit-departed (not checked in a live town).
- R9 2026-12-08: full run on Windows 137/169. Of the 32 failures, 29 also fail on clay-pit-anywhere and 3 are flaky.
- R10: loyalty from pay, promises, victories and losses; warning dawn before desertion. A house needs a spare bed, a rank a Keep or level 2 Town Center, both within 7 days. Test: recruit-loyalty.
- R11: model may swap between replies that differ only in manner; never accept / walk away. Debug panel: server SWORN_STRATEGY_DEBUG=1, client ?strategyDebug=1. Test: recruit-panel.
- R12: friendly towns within 150 tiles send a trader every 5 days and a settler every 14; a town shuts its gate only when every clan is hostile to it; one thinned hostile fort a day draws 2 fighters from a neighbour (also with the model off). No new price rise: wary towns already refuse trade. Test: recruit-consequence.
- R13: first words over 1.5 s are logged; the template is used only after 3 s (measured median was 1.4 s). Test: talk-quality; real model: npx tsx server/talk-quality-eval.mts.
- Still not built: raid leader picking targets other than the approach edge, battle tactics (Phase 4b), A4 stories beyond the walk favour.
