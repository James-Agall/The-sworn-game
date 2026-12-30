// tilesStamp.ts: a value that changes whenever a tile, its owner or its clan does, so that counts of the clan's buildings
// are made again only then (and once a second in any case) instead of every tick.
import { TICK_RATE } from "@colony/shared/protocol";
import { tileMutationVersion } from "./chunks.js";
import { state } from "./state.js";

export const tilesStamp = () => `${tileMutationVersion()}|${state.ownerVersion}|${state.clanTilesVersion}|${Math.floor(state.cycleTick / TICK_RATE)}`;
