// Phase 7b: every mini game, by id. One line per game.
import type { TileType } from "../protocol.js";
import type { MiniGame } from "./engine.js";
export * from "./engine.js";

export const MINI_GAMES: Record<string, MiniGame> = Object.fromEntries(([
] as MiniGame[]).map((g) => [g.id, g]));
export const miniGamesAt = (tile: TileType): MiniGame[] => Object.values(MINI_GAMES).filter((g) => g.tiles.includes(tile));
