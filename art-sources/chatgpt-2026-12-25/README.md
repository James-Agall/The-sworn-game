# Boat, dock and shipyard pictures for queue-2026-12-19

These seven pictures belong to code that is only on `queue-2026-12-19`, so they wait here until the branches meet.

1. Copy `for-queue-branch/boats/*.png` to `client/public/sprites/boats/` and `for-queue-branch/trades/*.png` to `client/public/sprites/trades/`.
2. Boats: `client/src/game/boats.ts` already loads `/sprites/boats/<kind>.png` for every boat kind. The pictures are seen from above, bow to the right.
3. `pirateShip.png` is new. Load it as well and use it for pirates (clan below 0) in place of the `0x9a7a78` tint on the sea ship.
4. Dock and shipyard: already named in `TILE_OPTIONAL_ART` (`trades/dock`, `trades/shipyard`), so nothing else is needed.
5. Run `node scripts/pack-atlas.mjs`.
