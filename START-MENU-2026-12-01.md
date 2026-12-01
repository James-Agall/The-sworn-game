> Deployed live: **7b517bf4**, clearer start menu and explicit clan-based match joining. See [RELEASE-START-MENU-2026-12-01.md](RELEASE-START-MENU-2026-12-01.md). Earlier deployment status below is historical.

# Start menu — 1 December 2026

Built on `start-menu` from play-build `ec7f191f`. Isolated worktree: `/home/james/projects/the-sworn-game-llm`. Not deployed or pushed.

The three primary choices are **Continue**, **New Game** and **Join a Match**. Continue is visible but disabled without a save, with a clear explanation. It loads the latest save by saved timestamp, including manual/Creative saves. Saved Games remains available for choosing another slot.

New Game opens a separate setup screen: Colony, Solo adventure or Creative, with World Settings for difficulty and map size. Create World now always generates a fresh world, even if the running world already uses the same mode. The old New Game could merely join that world. Opening setup alone makes no game connection or changes. Creating a world sends one restart, then initializes the fixed painted hero after the new welcome. The setup screen states that this host runs one world and everyone already playing there moves to the newly created one.

Join a Match accepts this host or another player's host:port / HTTP / WebSocket address. Find Match reads public match metadata and lists actual clan names and online player counts. Choose an existing clan or Start a New Clan, then join. Founding still uses the established clan system and reports when no founding space is available; the native fallback to the colony remains. Joining sends no restart, difficulty claim, save load or hero appearance reset. Clan URL hints apply to joining only, never to New Game or Continue.

A read-only `GET /match` exposes map dimensions, mode, difficulty, player count and clan ID/name/player counts. It does not expose hidden map, stock, profiles or saves; it is uncached and does not connect a player or create a clan. Stale/failed/edited host lookups disable joining until a fresh successful lookup. This is direct host joining, not an internet matchmaking service.

## Validation

- Shared/server/client TypeScript checks pass; start-menu, clans and save-load tests pass; smoke is 35/35.
- Startup tests cover all new-world modes, one-shot Continue/restart/appearance actions, no join side effects, newest-save choice, host URL validation and malformed match metadata.
- Clan tests cover public discovery before/after founding, actual per-clan player counts and unchanged stocks. The eight existing browser review scripts enter Creative via the new setup flow; their assertions were preserved. They were not all rerun.
- Production build and a one-off private Windows browser readiness check pass with fresh temporary saves, private ports and no live access. It exercised New Game with chosen difficulty/size, saved the temporary world, joined clan 0 with no world/hero effects, then used Continue to load that save exactly once. No page errors or failed asset responses. It also checked the New Clan choice hides the existing-clan selector. This was not a full gameplay playthrough.
- No art/animation/rig changes or continuous simulation work were added. Match metadata is computed only when requested from the menu.

## James's browser checklist

1. Main menu shows Continue, New Game and Join a Match as the primary actions. Without saves, Continue explains why it is disabled. With a save, it identifies the recent game; Saved Games opens the other slots.
2. New Game → choose mode → World Settings → Back returns to setup and preserves the choices. Create World produces the chosen fresh world once. Verify Colony, Solo and Creative starts.
3. Join a Match → Find Match → choose an existing clan or Start a New Clan. Existing-clan join shares that clan's stock; founding gets its own settlement if space permits. The active world and its difficulty remain unchanged.
4. Try an invalid/unreachable host, edit a previously found address and go Back during lookup: no stale match can be joined. Try another player's reachable host address. These remote-host and full visual checks remain for James.
5. Continue after a manual save and after an autosave. The correct recent save loads without a second restart or resetting the saved hero.
