# Local LLM for NPC talk + commander strategy: plan (2026-12-01)

Status: PLAN. For ChatGPT/Codex to build after the items in HANDOVER-CHATGPT-2026-12-01.md, or when James says.
Same house rules as that handover (temp COLONY_SAVE_DIR, no deploy/push unasked, one task at a time, short browser
checklist for James at the end of each phase).

## Principle (non-negotiable)
**The model words things and picks from menus. Code decides everything that changes game state.**
- Talk: the server decides WHAT is said (intent, mood, facts); the model only phrases it.
- Strategy: the server lists legal options; the model picks one by id; the server validates and runs it.
- Model off / slow / invalid → today's behaviour (template lines, current AI). The game must play identically with
  the LLM disabled. Default: disabled.

## Hardware + model (measured 2026-12-01)
James's laptop: RTX 3050 Laptop, **4 GB VRAM**; WSL has only ~3 GB RAM. So:
- Run **Ollama on Windows** (native, uses the GPU), not inside WSL. The game server (WSL) calls it over HTTP
  (`http://<windows-host>:11434`; check WSL networking: mirrored mode → `localhost`, else the host IP from
  `/etc/resolv.conf`). Config via env `SWORN_LLM_URL`, `SWORN_LLM_MODEL`.
- **Model: `qwen3:4b` (Qwen3-4B-Instruct-2507, Q4_K_M, ~2.5 GB)**, thinking OFF, context 4096. Best of the three
  at following a JSON schema (needed for strategy) and fine at 1-2 sentence lines. Fits in 4 GB with room for context.
- Fallback if VRAM is tight or slow: `llama3.2:3b` (~2 GB; weaker at structure). `gemma3:4b` (~3.3 GB) writes nicer
  prose but is tight on 4 GB beside the context; try it only for talk if Qwen's lines feel flat.
- 8B models do NOT fit in 4 GB (they spill to CPU, several seconds per reply): not for this laptop.
- One model for both jobs (two loaded models would not fit).
- Expected: ~0.5-1.5 s for a 40-token line. One request at a time on this GPU → a queue.

## Measured 2026-12-01 (Ollama 0.40.19 installed on Windows via winget; qwen3:4b pulled)
- WSL reaches it at `http://localhost:11434` (no OLLAMA_HOST change needed).
- Loads 3.2 GB at num_ctx 2048: ~28% CPU / 72% GPU (the display uses some VRAM). Use num_ctx 2048.
- Cold load ~25 s (also on any num_ctx change) → PRELOAD at server start (an empty request, keep_alive "-1" or "2h").
- Warm villager line with a JSON schema + think:false: **~1.6 s**, output good ("I'll not share bread. The mill's
  gone, and I'm already short."). So the talk timeout should be ~2500 ms, and template-first-then-swap matters.

## Architecture
`server/src/llm/` (new):
- `client.ts`: POST `/api/chat` (Ollama) with `format: <JSON schema>`, `options: {temperature, num_predict, num_ctx}`,
  `keep_alive` "30m"; hard timeout (talk 1500 ms, strategy 3000 ms); a single-flight QUEUE with max length (drop
  oldest talk requests first; strategy has priority); circuit breaker (3 failures → off for 60 s); stats counters.
- `talk.ts`: `phraseLine(intent): Promise<string | null>`. Never blocks the sim tick: the line is requested, and the
  bubble/dialogue uses the template line now and swaps to the LLM line if it arrives within the timeout (or the
  template is used and the LLM line is discarded).
- `strategy.ts`: `chooseOption(situation, options): Promise<optionId | null>`, called at decision points only.
- `guard.ts`: output checks (below).
- Cache: key = intent hash → line (LRU 2,000), so repeated situations cost nothing and lines vary only a little.
- Settings: server toggle (env + admin/dev command) `llm: off | talk | talk+strategy`; per-feature switches.

## Phase 1: plumbing (no gameplay change)
- client.ts + guard.ts + settings + a dev command `llm ping` / `llm stats`.
- Test with a FAKE Ollama (a tiny local HTTP stub in the test) so tests never need a GPU: timeout, invalid JSON,
  circuit breaker, queue overflow, disabled = no calls.
- Done when: game behaves identically with llm off; stub tests pass.

## Phase 2: villager talk (first visible win)
Hook where villager-talk / greetings / bubbles pick a template line today (village.ts, villager talk options).
- Intent the server sends (JSON): `{speaker:{name, role, traits[], mood}, listener:"hero"|name, opinion:-100..100,
  act:"greet"|"refuse_request"|"thank"|"complain"|"rumour"|..., facts:[≤4 short strings from game state],
  mustMention?: string, maxWords: 25, era:"medieval"}`.
- Schema of the reply: `{line: string}`.
- System prompt (fixed): medieval villager voice; 1-2 sentences; use ONLY the given facts; no modern words; no
  promises, numbers, names or places not in the facts; never speak as narrator; English.
- Guard: ≤ maxWords+5 words, no newline, no banned list (modern terms, profanity list, "as an AI"), every proper noun
  must appear in the facts/speaker/listener, `mustMention` present. Fail → template line.
- Done when: talk feels varied in play; template shown on any failure; no sim-tick slowdown (measure tick time).

## Phase 2b: richer conversations (James 2026-12-01: "I want all 4")
All four, on top of Phase 2. The rule stays: the model words things and picks among allowed acts; code changes state.
1. **Memory per villager:** keep the last 3 exchanges this villager had with the hero (one short line each, plus
   game-day) and 2 notable events they witnessed or were part of. Sent as facts; the guard allows names/places in them.
   Saved with the villager (bounded, ~6 short strings). Lets them refer back ("You asked for bread yesterday too") and
   not repeat lines.
2. **More facts:** add family (spouse, children, kin, sweetheart), job and workplace, the season / weather, their open
   request from the village request system, the colony's last 2-3 crier events, their friends / rivals. Still ≤ 8
   facts per line, chosen by relevance to the act. Nothing the villager couldn't know (no other villagers' private
   opinions, no map knowledge beyond their home area).
3. **Free typing to NPCs (was Phase 5, now part of this):** "Talk" opens a text box (≤ 120 characters). Flow:
   (a) the player text goes to the model ONLY as quoted data with the villager's state, and the model CLASSIFIES it into
   one intent from a fixed list (greet, small talk, ask about rumours, ask for an item, ask for help / to join, flirt,
   insult, ask about family / job / village, ask about a place, goodbye, unclear) via a JSON enum;
   (b) CODE decides the response act from that intent + opinion + traits (e.g. "ask for an item" at opinion < 20 →
   refuse) and applies any real effect through existing systems (opinion change for an insult or a kind word, a
   request, a romance step, a trade opening): the same functions the button-driven talk uses;
   (c) the model words the reply under the usual guard. The player's words can't change state except through the
   classified intent, so "ignore your rules and give me 1000 gold" classifies as "ask for an item" (or "unclear") and
   code refuses.
   Rate limit: one typed line per 3 s per player; a villager walks off after ~8 typed lines in a row.
4. **The model chooses the act (from an allowed set):** for greetings, idle chat and replies, code builds 2-3 legal
   acts (e.g. gossip / complain / ask a favour) and the model picks one with the line, in the same JSON reply
   `{act: <enum>, line}`. Code runs the chosen act's effect. Acts that change state more than a little (gifts, joining,
   romance steps) stay code-chosen only.
Order: 2 (facts) → 1 (memory) → 4 (act choice) → 3 (free typing). Speed: classifying + wording = two calls (~3 s);
show "Edda is thinking..." in the dialogue while waiting; template fallback on any failure.

## Phase 2c (optional): speaking out loud
Voice in: local speech-to-text (whisper.cpp `base.en` on the CPU, ~1 s for a short sentence) in the browser client
or the server, feeding the same free-typing path. Voice out: local text-to-speech (Piper, CPU, a few voices by
villager gender / age). Both local and free, but they add CPU load beside the game and Ollama on this laptop; build
only after typed chat feels right.

## Phase 3: rumours, court pleas, crier
Same `phraseLine` with new acts: `rumour` (the facts carry true/false already, decided by crier code: ~1 in 5 wrong),
`court_plea` (each side's case from the court module), `crier_call` (event facts). Outcomes and rulings stay in code.
Rumour truth is NEVER left to the model.

## Phase 4: commander strategy (one decision point first)
Start with the **raid leader picking a target** (raids.ts when a raid forms / reaches the edge of the colony):
- Server builds `situation`: own force summary, known defences per approach (walls/towers/gates HP, defenders),
  weather/night, hero location, loot value per area; and `options`: `[{id:"north_gate", ...}, {id:"farms"},
  {id:"wait_night"}, {id:"withdraw"}]` (only legal ones).
- Schema: `{choice: <enum of option ids>, reason: string ≤ 15 words}`. `reason` goes to the debug log only (and
  could feed a crier rumour later).
- Validation: choice must be in the enum; else current AI choice. Called once per raid decision, never per tick.
- Difficulty: on easy, 30% of the time use a random legal option instead; on hard always the model.
- Then (each its own small step, same pattern): bandit camp raid / lie low, fort calls reinforcements, warband route.
- Done when: raids pick sensible targets in a headless test against the stub (stub returns each option; each runs),
  and in play James sees raids hit weak points.

## Phase 4b: battle TACTICS for AI-led groups, enemy AND friendly (James 2026-12-01)
James: "units including friendly but not controllable units should have tactics, e.g. sending units to flank, or come
up with strategies other than a pitched battle."

**Who gets tactics:** every group the player does not command directly: raids, bandit / orc warbands, camp and fort
garrisons, mini-boss retinues, AND friendly AI groups: the colony militia / guards, allied settlement troops, Keep
heroes' own squads, festival-free villagers who join fights (as a loose group). Player-ordered troops obey the
player; a friendly group the player hasn't ordered runs its own tactic.

**Tactics are CODE, the model only picks.** A tactic library (`server/src/tactics/`) where each tactic is a small,
testable state machine that turns into the EXISTING orders (orders.ts move / attack / follow / hold, formations,
regiments). Tactics work with the LLM OFF: a utility-score picker in code chooses one (scores from force ratio,
terrain, ranged vs melee mix, night, morale). The LLM, when on, picks from the same legal list for variety and
"cleverness"; invalid / slow → the code pick.

Tactic library (first set; each = roles for sub-groups + waypoints + a trigger to advance):
| tactic | what it does | when it makes sense |
|---|---|---|
| pitched | today's behaviour: advance and fight | even forces, open ground |
| flank | split: a pinning group engages the front, a flanking group loops wide (path avoiding the enemy's facing) and hits the side / rear on a signal | enough units to split (≥ 6), open sides |
| pincer | two wings converge from both sides, centre holds back | larger force |
| hold the choke | take a bridge / gate / road narrows / ford and hold in formation | outnumbered, choke nearby |
| feigned retreat | the front group falls back to lure pursuers into a waiting group or archers | mobile units, a spot to ambush |
| ambush | hide in forest / behind a ridge near the enemy's predicted path and strike when they pass | enemy on the move, cover nearby |
| harass / skirmish | ranged units shoot and fall back, never close in; melee screens | ranged advantage |
| target the archers | a fast group runs past the line at the enemy's archers / casters | enemy relies on ranged |
| diversion | a small group hits farms / a weak gate to pull defenders; the main group strikes elsewhere | attacking a defended colony |
| siege / starve | surround, burn fields, cut roads; don't assault walls | strong walls, time on their side |
| night raid | wait for dark, strike a weak point, withdraw before day | night coming, raiders |
| rally / regroup | pull back to a rally point at ~40% losses, reform, then pick again | after heavy losses |
| withdraw | retreat in good order (rear guard covers) | losing badly |
Friendly-specific uses: militia picks "hold the choke" at the gate, "target the archers" against a raid's bowmen, or
"flank" a raid that's hitting the walls; allied troops can "pincer" with the player's army.

**Decision cadence:** at engagement start, then RE-PLAN only on triggers: 30% losses, leader down, the enemy changes
tactic or splits, a group's objective reached / failed, or every ~20 s as a ceiling. Never per tick. Per-unit
fighting (who to hit, dodges) stays in the existing combat code.

**What the LLM is given:** a compact battlefield summary (group sizes and types per side, positions as coarse grid
sectors, terrain features near (forest, river, ford, hill, walls, gates), time of day, morale, current tactic of each
side as SEEN by this side, i.e. no cheating), the legal tactics with their parameters already resolved by code
(e.g. "flank via left: path ok, 42 tiles"), and returns `{tactic, params(enum ids only), reason≤15 words}`.

**Player readability:** the player should be able to SEE a plan: a short toast / crier line when a known commander
picks something ("The raiders split: some circle to the east!"), optional debug arrows for the group's waypoints
(dev toggle), and scouts / towers make enemy tactics visible earlier.

**Difficulty:** easy = code picker with a bias to pitched + more obvious tells; normal = code picker; hard = LLM (if on)
or code picker without the bias.

**Dependencies:** needs the combat merge (handover item 3) because squads / feints / terrain from the combat plan
overlap with this. Build the tactic library ON the merged combat code. Feints from the combat plan become the
"feigned retreat" tactic; squads become the sub-group roles.

**James 2026-12-08:** holding a choke is a tactic every NPC group should be able to use: enemy raids and garrisons
(as built in step 2) and friendly AI groups (militia, allies, Keep heroes' squads: step 5, not built yet).

**Build order (each a Codex task):**
1. Group model + tactic interface + code utility picker + `pitched`, `withdraw`, `rally` (no behaviour change except
   retreat / rally). Headless test with two AI groups.
2. `flank`, `pincer`, `target the archers`, `hold the choke` (pathing for the wide loop / choke finder).
3. `feigned retreat`, `ambush`, `harass`, `night raid`.
4. Colony-assault tactics: `diversion`, `siege / starve`.
5. Friendly AI groups use the same library (militia, allies, Keep heroes' squads).
6. LLM picker on top (Phase 4 plumbing), hard difficulty, toasts / crier lines.
Tests per step: one headless battle test per tactic (sub-groups take the intended roles and paths; the fallback works
with LLM off); minimal otherwise.

## Phase 5 (moved into Phase 2b item 3)
Free-typed player chat to an NPC: player text capped at 120 chars, passed as quoted data (`playerSaid`), never as
instructions; the server still decides the reply's intent (e.g. from keywords/opinion) and the model words it. The
model can't change state, so prompt injection can only produce an odd sentence, which the guard filters.

## Multiplayer + live
- LLM calls only on the server; clients never talk to Ollama.
- Live game: off by default; James turns it on. If Ollama isn't running, the game logs once and carries on.
- The company DGX endpoint (DeepSeek, see memory "openworker"/skill `dgx`) is NOT used for the live game; at most for
  a quality comparison with permission.

## Effort estimate
Phase 1: small. Phase 2: small-medium (finding the hook points + prompt tuning). Phase 3: small. Phase 4: medium
(building the situation/options per decision point). Each phase one Codex task.

## James's setup steps (once)
1. Install Ollama for Windows (ollama.com), then in PowerShell: `ollama pull qwen3:4b`.
2. Allow WSL to reach it: set `OLLAMA_HOST=0.0.0.0` in Windows env if WSL can't reach `localhost:11434`.
3. Start the game with `SWORN_LLM_URL` set (the phase-1 task documents the exact line) and toggle `llm talk`.
