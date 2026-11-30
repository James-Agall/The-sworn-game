# Village loose ends (2026-11-30)

Branch `loose-ends` (off play-build 775b404, festivals included). Queue item "village loose ends" from
~/docs/colony2d/QUEUE.md. Context: VILLAGE-PEOPLE-2026-11-29.md ("Open issues"), CRIER-2026-11-29.md.

## 1. Greeting cooldown and bubble length: kept at 60 s / 4 s (James)

Checked, nothing disagreed, no game code changed.

- One source: `shared/src/village.ts` `VILLAGE.GREET_COOLDOWN_SECONDS = 60`, `VILLAGE.BUBBLE_SECONDS = 4`.
- Server `server/src/village.ts`: `say()` sets every bubble's expiry from `BUBBLE_SECONDS` (greetings, thanks,
  mourning, and the "I'm with you!" of a villager joining a fight); `updateVillage()` (once a second) drops expired
  bubbles first, then greets a villager again only after `GREET_COOLDOWN_SECONDS` (per villager, whichever hero passes).
- Client `client/src/game/villageMarks.ts` has no timer of its own: it draws a bubble only while the hero snapshot
  carries it (`villageBubbles`), so the server's 4 s is the bubble's length on screen.
- No duplicates or drift. The only other greeting bubbles are the interior NPCs' (tavern patrons, hall folk:
  `shared/src/interiors.ts` `INTERIOR_SAY_TICKS` 3 s, `INTERIOR_GREET_COOLDOWN_TICKS` 30 s). That is a separate system
  (people inside buildings, not your villagers' opinion greetings) and was left as it is.
- Assertion added to `server/village-people-regression.mts` section C: the constants are 60 / 4, the bubble still
  shows at 3 s and is gone at 4 s, no new greeting at 59 s with the hero standing by, greeted again at 60 s.

## 2. Shared clan opinion: still shared (James)

Checked, nothing per-hero has crept in.

- `VillagerMemory` (`server/src/types.ts`) holds one `opinion` (and one set of reasons / day stamps) per villager, of
  "the clan's hero". Every change goes through `village.ts` `addOpinion(c, d, text)`, which takes no hero.
- Callers: village.ts (gifts, rescues, kills nearby, losses, Church, requests), court.ts (rulings, lapses),
  romance.ts (courting, weddings, the hero's spouse), festivals.ts. None keys anything by player or profile.
- Hero-specific things that are not opinion: a hero's spouse (`heroTalkDay` / neglect, romance.ts) and the court
  reputation (per hero, HeroLifeSnapshot.court). Both as designed.
- Bubbles and "!" marks are per clan (`villageBubblesFor` filters by the hero's clan); the greeting cooldown is per
  villager.

## 3. Dev / test hooks: join a fight, leave the colony

The testHook `village` (server/src/testhooks.ts, needs `COLONY_TEST_HOOKS=1`) has two new ops. Both call the real
code (`village.ts` `joinHeroFight` / `leaveColony`), so the outcome, toast, chronicle and crier lines are the game's own.

- `join: {id?, name?, hero?}`: a villager takes up a spear beside a hero now: militia with a `callUp` (back to its old
  job after `VILLAGE.JOIN_SECONDS` = 45 s), rallied on the hero, "I'm with you!" bubble, chronicle "<name> took up a
  spear beside the hero." Skips the natural checks (brave, Devoted, once a day, a hostile near the hero). Reply
  `joined: {id, name, kind, callUp, rallyX, rallyY, hero}` or `{error}` (child, soldier, already called up, no Town
  Center, unknown id / hero).
- `leave: {id?, name?, hero?}`: a villager leaves the colony now: gone, its post becomes a vacancy, its gear back to the
  stock, open requests dropped, toast "<name> has left the colony", chronicle "... has left the colony, saying they
  could no longer bear its hero.", crier news kind `leaving` (called at dusk: alone "<name> has left the colony", with
  other news in the digest "... left us <name>"). Reply `left: {id, name, kind}` or `{error}`.
- The villager: `id`, else `name` (case-insensitive), else the named adult nearest the hero. The hero: `hero` (a
  player id; `"other"` = the first other living hero of the clan), else the sender.
- Every `village` reply now also carries `crier` (the clan's waiting calls and today's news, `crier.ts` `crierPending`).

### By hand

1. Start a dev server with hooks on a scratch save (never your real saves), from the repo root:
   `COLONY_TEST_HOOKS=1 COLONY_SAVE_DIR=/tmp/colony-loose-ends npm run dev`, open http://localhost:5173.
2. From `server/` in another terminal (the helper aims at your browser hero):
   - `PORT=8080 node village-hook.mjs list`: named villagers, job, trait, opinion.
   - `PORT=8080 node village-hook.mjs join` (or `join Wynn`): the villager nearest your hero (or Wynn) joins you.
   - `PORT=8080 node village-hook.mjs leave` (or `leave Wynn`): that villager leaves the colony.

### Test

`server/village-hooks-test.mjs` (`npm test -- village-hooks`; the runner picks up every `server/*-test.mjs` and boots
it a private hook server): join (militia, callUp kept, 45 s, rallied on the sender, chronicle; a helper socket's
`hero: "other"` rallies on the first hero; errors), leave (gone, toast, chronicle, crier news, called at dusk, in the
chronicle as the crier's line; errors). 17 checks.

## Files

- `server/src/testhooks.ts`: `village` op: `join`, `leave`, `crier` in the reply.
- `server/village-hook.mjs` (new): the by-hand helper.
- `server/village-hooks-test.mjs` (new): the regression test.
- `server/village-people-regression.mts`: greeting timing checks (section C).

## Manual checklist for James (about 5 minutes)

1. Walk past a villager: a greeting bubble for about 4 s; stand next to them: no second bubble for a minute, then
   another one.
2. Open the game, then `node village-hook.mjs join` (step 2 above): a villager near you becomes a spearman with an
   "I'm with you!" bubble and walks to you; the Chronicle has "took up a spear". Wait 45 s: back to their old job.
3. `node village-hook.mjs leave`: toast "<name> has left the colony", they vanish, the Chronicle has the line; at dusk
   the crier calls it ("The crier calls: <name> has left the colony").

## Test results (2026-11-30, branch loose-ends)

tsc server + client clean. Pass: village-hooks (17 checks), village-people (120 checks, incl. the 5 new timing ones),
romance, court, crier, festivals, followers, smoke, save-load.
