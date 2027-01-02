// What a talk with a tavern's keeper needs from taverns.ts, which imports too much for herolife.ts to import it back.
import type { Player } from "./types.js";
export const tavernHooks = {
  // "" = not for sale and not yours; else the keeper's extra choice.
  offer: (_p: Player, _x: number, _y: number): string => "",
  open: (_p: Player, _x: number, _y: number): void => {},
};
