> Deployed live: **7b517bf4**, clearer start menu and explicit clan-based match joining. See [RELEASE-START-MENU-2026-12-01.md](RELEASE-START-MENU-2026-12-01.md). Earlier deployment status below is historical.

> Deployed live: **3a052a6a**, NPC conversation holds and contextual follow-ups. See [RELEASE-NPC-CONVERSATIONS-2026-12-01.md](RELEASE-NPC-CONVERSATIONS-2026-12-01.md). Earlier deployment status and eight-line cutoff notes below are historical. Local dialogue still defaults Off.

> Latest live release: **203312b2**, conversations + performance, deployed with James’s explicit authorization. See [RELEASE-LLM-PERF-2026-12-01.md](RELEASE-LLM-PERF-2026-12-01.md). AI dialogue defaults Off; test hooks are disabled. Earlier no-deploy notes below are historical.

> 1 December 2026 integration: see [INTEGRATION-2026-12-01.md](INTEGRATION-2026-12-01.md). Combat branches, region content, failing-suite repairs and existing complete-sprite/art queue are integrated. Live deployment completed as 04465e98 after targeted checks, type checks, build and 35/35 smoke checks; see the integration note for backup and receipt. Older live/revision and no-deploy notes below are historical.

# The Sworn Game: handover for ChatGPT/Codex (2026-12-01)

Read first: `HANDOVER-CODEX.md` (repo root, hard rules) and `~/docs/colony2d/QUEUE.md` (history, decisions).

## Where things stand
- Repo: `/home/james/projects/the-sworn-game` (main checkout, branch `play-build`). Other worktrees:
  `the-sworn-game-village` (recent feature work), `the-sworn-game-paperdoll` (branch `paper-doll`), the combat worktree.
- `play-build` HEAD = **e87e5f3**. It contains everything finished on 2026-11-29/30:
  - companions (follow, enter buildings, knocked out and revived at the Church: 75% for 3 days, temporary)
  - difficulty scaling and the in-game guide (? key)
  - town crier and rumours, holding court
  - festivals and market days, village loose ends (test hooks)
  - 14 test fixes, farming (hero garden with quality and rare seeds, cooking buffs)
- **LIVE = e87e5f3** (deployed 2026-12-01 10:15; save backup ~/sworn-save-backups/2026-12-01-1014-pre-deploy-e87e5f3f).
  Deploy future work only when James says, via the steps in
  memory "sworn-deploy-each-section": tests, back up saves to `~/sworn-save-backups/`, `scripts/live.sh`.
- Section docs with James's manual browser checklists (repo root): COMPANIONS / DIFFICULTY / GUIDE / CRIER / COURT
  (2026-11-29), FESTIVALS / LOOSE-ENDS / TEST-FIXES / FARMING (2026-11-30). None have been run in a browser yet.

## House rules (keep)
- One agent / task at a time on this repo. Branch off `play-build`. Merge with `--no-ff`. Never push or deploy unasked.
- Any server you boot: `COLONY_SAVE_DIR` = a fresh temp dir (an agent once overwrote James's autosave).
- Never kill processes by name (shared machine); kill only your own PID/port.
- No old-save migration (James starts new games). No TODO stubs, skipped tests or weakened assertions.
- Art is PAINTED (soft shading, ~2 px #191414 rim), not pixel art. New art goes in SPRITES.md with stand-ins.
- James does the visual checks himself: end each task with a short concrete browser checklist.
- James's Claude budget is limited: keep test runs targeted (own test + tsc + smoke + save-load).

## What is left (in suggested order; James's answers to the open questions are below)

### 1. Region world is missing content on 128+ maps (bug, found 2026-11-30)
On 128+ maps the region world generator makes no Ogre Warlord, no Castle Ruin guardians or mini-bosses, and no
bandit / orc sites. So "Clear the Castle Ruin" (goal track) can't be finished, and settlement strife never happens.
Test `goals-castle` fails because of it. Fix per James's choice (below). Start from the generator change that the
fix-tests agent named in TEST-FIXES-2026-11-30.md ("worldgen 11", region world).

### 2. 16 failing test suites not yet looked at
appearance, builders-farmers, character-sheet, data-templates, day-respawn, halflatch-ward-lapse, keep-footprints,
player-workstations, settlements, shelter-overflow (timeout), sites, walls-regrow, ward-priest-patrol, work-priorities,
world-512, world-gen-poi. Also upgrades-church fails only in the full run (a walk gets stuck).
Method (same as TEST-FIXES): decide whether the game or the test is wrong. Fix stale tests to current intended
behaviour, fix real game bugs, and ask James where it is a design call. Several likely share the item-1 root cause.

### 3. Unmerged combat work (waiting for James's playtest)
Branches `shove-guardbreak` (13 commits ahead) and `combat-depth` (9 ahead). After merging:
- move the farming stamina buff from the energy meter to combat stamina
- update the guide's bindings (client/src/guide/bindings.ts)
- re-check that festival sparring still works
Remaining combat plan after that, in order: fervour → terrain + night silhouettes → squads → feints (oaths skipped).
Plan: memory "sworn-combat-plan" / QUEUE.md.

### 4. Paper-doll hero
Fully specified: `~/docs/colony2d/HANDOVER-PAPER-DOLL.md` (start at its section 11) and
`SPEC-paper-doll-chatgpt.md` (sprite prompts). No open questions. Branch `paper-doll`.

### 5. Art (SPRITES.md #117)
Wanted art for knock-out / recovering badges, crier / court / ambush icons, festival props + icons, garden tiles,
quality stars, rare seeds + crop stages, dish + buff icons. Everything runs on stand-ins; the exact optional file
names are listed in #117. Painted style; one object per image.

### 6. Farming future updates (NOT queued; build only when James asks)
Processing chains (wine, cheese, preserves, mead; cellar ageing), restoration goals (deliver goods to unlock things),
hero-crafted devices (scarecrows, irrigation, beehives, compost), seasonal pressure + best-produce contests at
festivals.

### 7. Older parked items (do not resume unasked)
Isometric view (paused 2026-11-09), perf branch `perf-gate-scan` (unverified in browser), Sprite Lab (`sprite-lab`,
unmerged), main.ts split (`main-split`), forts phase B leftovers (`wip-forts-phase-b`: reference only).

## James's answers to the open questions (2026-12-01)
1. Castle Ruin / region world (item 1): **GENERATE them.** The region generator must place the Ogre Warlord, Castle Ruin
   guardians, mini-bosses and bandit / orc sites on ALL map sizes (128, 160, 256, 512), so the goal track and strife
   work. Then make goals-castle and the related suites (sites, settlements, world-gen-poi, world-512) pass.
2. Deploy: done (e87e5f3 live).
3. Combat branches (item 3): **MERGE them, no playtest needed.** Merge `shove-guardbreak`, then `combat-depth`, into
   play-build (resolve conflicts against the newer village / festival / farming code). Then: farming stamina buff →
   combat stamina, guide bindings, festival sparring check. Run combat + farming + festivals + smoke + save-load.
   Write a browser checklist for James. Do not deploy.
4. Who builds: **ChatGPT/Codex does the whole remaining list.** Claude stays idle.

Suggested order for Codex: combat merge (3) → region-world content (1) → remaining failing suites (2) → art (5) →
paper-doll (4) when James says.

### 8. Local LLM for NPC talk + commander strategy (added 2026-12-01)
Plan: `~/docs/colony2d/PLAN-local-llm-npcs.md` (Ollama on Windows, qwen3:4b, 4 phases + optional 5). Do after items 1-3
unless James says otherwise. Default OFF; the game must play identically with it disabled.
Ollama 0.40.19 + qwen3:4b are INSTALLED on the Windows side (2026-12-01); WSL reaches http://localhost:11434. Measured
timings are in the plan.
Includes Phase 4b (James 2026-12-01): battle TACTICS for every AI-led group, enemy and friendly-but-not-player-controlled
(flank, pincer, hold the choke, feigned retreat, ambush, harass, diversion, siege, night raid, rally, withdraw). The
tactics are code and work with the LLM OFF; the LLM only picks. Build after the combat merge (item 3).
Also Phase 2b (James 2026-12-01): villager memory, more facts, FREE TYPING to NPCs (model classifies intent, code
decides), and the model choosing among allowed acts. Optional 2c: speaking out loud (whisper.cpp + Piper, local).
