> Deployed live: **3a052a6a**, NPC conversation holds and contextual follow-ups. See [RELEASE-NPC-CONVERSATIONS-2026-12-01.md](RELEASE-NPC-CONVERSATIONS-2026-12-01.md). Earlier deployment status and eight-line cutoff notes below are historical. Local dialogue still defaults Off.

# NPC conversations — 1 December 2026

Built on `npc-conversations`, based on play-build `87a761e8`. This branch is isolated from the live checkout. No push or deployment has been performed for this change.

## Behavior

Colony workers, soldiers, town residents, guards and indoor residents stop moving for an active conversation. Their route/job is preserved. Multiple players can hold the same speaker; the last listener releases them. Body separation does not slide a held speaker. Interior holds identify the exact room, floor and resident.

Close/Farewell/Escape, walking away, changing buildings/floors, disconnecting, a new/load world, death, damage, combat targets or town hostility end the hold. Poison still runs. Three real minutes without an accepted question or dialogue choice release an abandoned session, independently of game speed. This is not a way to disable hostile AI.

Typed conversations receive the actual question plus recent question/reply pairs as quoted, untrusted data. A scrollable transcript shows recent turns. NPCs no longer force an exit after eight typed lines. The 120-character cap, one request per three seconds, single pending turn, bounded model queue, deadlines and fallback templates remain. Number keys work inside the text box without selecting dialogue choices; input focus clears held movement keys; Escape explicitly closes the server session.

Talk works with ordinary villagers and adult named indoor residents. Named residents use their authored public biography, while quests, training, trading, rewards and relationship effects continue through existing code. Children retain their authored interactions. Native rumour/court/crier facts and buttons are preserved. Typing after a rumour leaves the framing-only narration path and answers the new question.

## Turn it on and play

Local NPC dialogue remains **Off by default**. With Ollama running and `qwen3:4b` installed, choose **Settings → Display → Local NPC dialogue → Talk**. Walk close to a peaceful person and press **E** (or the existing interior NPC interaction), type into **Talk**, and press Enter. Try “What work do you do?” followed by “Why do you do that work?” Close with Farewell or Escape; they resume their route.

`SWORN_LLM_URL` and `SWORN_LLM_MODEL` remain unchanged. No voice or commander changes were made. The hero remains complete painted sprites; no rig or art replacement was introduced.

## Memory and authority

Native people retain three saved exchanges and two events; each saved question is at most 120 characters, reply 240. Interior-only residents use the hero's bounded memory of up to 32 NPCs, sanitized on load. Active transcript history is at most four prior pairs. Model context uses at most three prior pairs and eight public facts.

The classifier has explicit enum definitions and examples, including ordinary work/motivation questions versus actual requests for goods. The wording prompt answers the exact question, permits a brief follow-up and forbids treating quoted text as instructions or turning general facts into current-event claims. Existing JSON, length, sentence, name/number, action/reward and injection guards remain. Game code owns every effect. Guard rejection, timeout, disabled/offline model or invalid output falls back to native text.

## Validation

- Shared, server and client TypeScript checks passed.
- Eight targeted suites passed: conversation-hold, llm, llm-integration, llm-phase3, forest-column, performance-path, interiors and save-load. Conversation/LLM suites were rerun after the final fixes (all four passed).
- Smoke: 35/35 passed. Client production build passed in a private output folder.
- Lifecycle tests cover native worker/guard movement and resume, crowd separation, multiple listeners, inactivity, damage/poison, hostility, disconnect, replaced entities/world, walking away, furniture switches and interior floor/exit scoping.
- Fake HTTP integration covers multi-turn history past eight lines, injection with no state change, rate/length limits, mode changes, delayed replies, template fallback and saved memory. Phase 3's 25 checks include indoor named residents, authored biography, scoped memory and typing after rumours.
- In a small private fake-model tick sample, average/p95 simulation time was 1.45/2.14 ms before requests and 1.14/1.95 ms during requests delayed 180 ms. This demonstrates nonblocking behavior in that sample, not a speedup or a 100 FPS guarantee. Idle holds are constant-time map lookups; no model calls run inside a tick. Real inference can still compete for GPU resources.
- Final real-model spot check: `qwen3:4b`, two turns, correct `job` then `small_talk` classifications. Total classification+wording: 2675 ms and 2251 ms; wording alone 1700/1550 ms. Both guarded replies were accepted. The first calibration exposed ambiguous classification; definitions/examples fixed it before the final sample. These are a small quality sample, not a guarantee of all model answers.

James's browser checklist is appended to `MANUAL-TESTS.md`. No visual playthrough is claimed. Model wording remains optional and can fall back to brief templates.
