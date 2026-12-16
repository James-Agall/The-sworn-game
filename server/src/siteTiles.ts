// siteTiles.ts: a site's own tiles, changed without the colony's building rules.
import { isGateTile, type TileType } from "@colony/shared/protocol";
import { buildingHp, buildingLevel, farmPlots, gates } from "./state.js";
import { setTile as setTileRaw } from "./chunks.js";
import { broadcastTileUpdate } from "./net.js";
import { resourceKey, tileIndex } from "./tiles.js";

export function setSiteTile(x: number, y: number, tile: TileType, broadcast: boolean) {
  const key = resourceKey(x, y);
  buildingHp.delete(key);
  buildingLevel.delete(key);
  farmPlots.delete(key);
  const i = tileIndex(x, y);
  if (!isGateTile(tile)) gates.delete(i);
  setTileRaw(i, tile);
  if (broadcast) broadcastTileUpdate(x, y, tile);
}
