# The Sworn Game

A 2D colony game at the edge of the Hunger. Build a settlement, feed and train its people, walk among them as your own
hero, trade and bargain with other towns, lead an army across a large world by land, river and sea, and hold out when the
raiders come at night. Play alone or with others.

Made by James Argall. Sound and music credits: `client/public/audio/CREDITS.md`, also shown in the game under About.

## Play

- **Desktop app (Windows):** run the installer and start The Sworn Game. Saves, settings and logs are in
  `%APPDATA%\The Sworn Game`, never in the install folder.
- **Browser, from this code:** `npm install`, then `npm run dev`, and open http://localhost:5173.

The guide (`?` in the game, or Guide on the main menu) explains everything and lists every key. Keys, interface size and
sound are under Settings.

Villagers speak in written lines. With [Ollama](https://ollama.com) installed they can also speak freely: Settings, Local
NPC dialogue, says whether it was found and what to run. Everything stays on your computer.

**Report a bug:** Settings, Copy log, then paste it into the report together with what you did.

## Play with others

By default the game answers this computer only. To let others join, start the server with `COLONY_HOST=0.0.0.0` and a
`SWORN_PASSWORD` (without one, a password is made up and printed in the server log). Guests can play but cannot save, load
or restart the world. Rules: `server/src/access.ts`.

## Work on it

| Where | What |
|-------|------|
| `shared/src/` | messages, rules and numbers both sides use (`@colony/shared/...`) |
| `server/src/` | the authoritative server, one module per subject; `index.ts` wires them, `sim.ts` is one step |
| `client/src/` | the PixiJS client; `client/index.html` holds the interface and its styles |
| `desktop/` | the Electron app |
| `scripts/` | test runner, speed records, art and build tools |

```bash
npm run typecheck
npm run test:quick            # the set to run before a commit, about 14 minutes
npm test                      # everything, about 70 minutes, one file at a time
npm test -- town hero         # only files whose name contains "town" or "hero"
npm test -- --timeout 300     # seconds allowed per file
```

Each test gets private ports from 31000 up and its own save folder, so a running game is left alone. Full logs go to
`colony-test-logs` in the temp folder. `client/*-smoke.mjs` check things in a real browser and are run by hand.

```bash
npm --prefix desktop install
npm --prefix desktop run pack          # the app, unpacked, in desktop/pack
node desktop/play-test.mjs             # plays it: new game, save, quit, Continue
npm --prefix desktop run dist          # the installer, in desktop/dist
```

The version number is the one in `desktop/package.json`. Plans and history: `ROADMAP.md` and the dated files beside it.
