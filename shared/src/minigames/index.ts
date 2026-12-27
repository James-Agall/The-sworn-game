// Phase 7b: every mini game, by id. One import and one line in MODULES per game.
import type { TileType } from "../protocol.js";
import type { MiniGame } from "./engine.js";
export * from "./engine.js";
import * as bakery from "./bakery.js";
import * as brewery from "./brewery.js";
import * as dairy from "./dairy.js";
import * as wheels from "./wheels.js";
import * as charcoal from "./charcoal.js";
import * as bloomery from "./bloomery.js";
import * as forge from "./forge.js";
import * as pottery from "./pottery.js";
import * as glass from "./glass.js";
import * as joinery from "./joinery.js";
import * as carving from "./carving.js";
import * as tailoring from "./tailoring.js";
import * as gems from "./gems.js";
import * as striking from "./striking.js";
import * as harvest from "./harvest.js";
import * as nethaul from "./nethaul.js";
import * as milking from "./milking.js";
import * as shearing from "./shearing.js";
import * as truffles from "./truffles.js";
import * as orchard from "./orchard.js";
import * as stables from "./stables.js";
import * as felling from "./felling.js";
import * as hunting from "./hunting.js";
import * as foraging from "./foraging.js";
import * as mining from "./mining.js";
import * as quarry from "./quarry.js";
import * as panning from "./panning.js";
import * as haggling from "./haggling.js";
import * as strength from "./strength.js";
import * as kitchen from "./kitchen.js";
import * as wagers from "./wagers.js";
import * as sparring from "./sparring.js";
import * as archery from "./archery.js";
import * as siege from "./siege.js";
import * as gatewatch from "./gatewatch.js";
import * as healing from "./healing.js";
import * as bells from "./bells.js";

// sample: a made-up round's data, for the games whose rounds need some (tests, drawings).
const MODULES: { game: MiniGame; sample?: unknown }[] = [
  bakery,
  brewery,
  dairy,
  wheels,
  charcoal,
  bloomery,
  forge,
  pottery,
  glass,
  joinery,
  carving,
  tailoring,
  gems,
  striking,
  harvest,
  milking,
  nethaul,
  shearing,
  truffles,
  orchard,
  stables,
  felling,
  hunting,
  foraging,
  mining,
  quarry,
  panning,
  haggling,
  strength,
  kitchen,
  wagers,
  sparring,
  archery,
  siege,
  gatewatch,
  healing,
  bells,
];
export const MINI_GAMES: Record<string, MiniGame> = Object.fromEntries(MODULES.map((m) => [m.game.id, m.game]));
export const MINI_SAMPLES: Record<string, unknown> = Object.fromEntries(MODULES.map((m) => [m.game.id, m.sample]));
export const miniGamesAt = (tile: TileType): MiniGame[] => Object.values(MINI_GAMES).filter((g) => g.tiles.includes(tile));
