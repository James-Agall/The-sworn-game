// Phase 7b: what each mini game pays, by id. One import and one line per game.
import type { MiniReward } from "./reward.js";
import { reward as bakery } from "./bakery.js";
import { reward as brewery } from "./brewery.js";
import { reward as dairy } from "./dairy.js";
import { reward as wheels } from "./wheels.js";
import { reward as charcoal } from "./charcoal.js";
import { reward as bloomery } from "./bloomery.js";
import { reward as forge } from "./forge.js";
import { reward as pottery } from "./pottery.js";
import { reward as glass } from "./glass.js";
import { reward as joinery } from "./joinery.js";
import { reward as carving } from "./carving.js";
import { reward as tailoring } from "./tailoring.js";
import { reward as gems } from "./gems.js";
import { reward as striking } from "./striking.js";
import { reward as harvest } from "./harvest.js";
import { reward as nethaul } from "./nethaul.js";
import { reward as milking } from "./milking.js";
import { reward as shearing } from "./shearing.js";
import { reward as truffles } from "./truffles.js";
import { reward as orchard } from "./orchard.js";
import { reward as stables } from "./stables.js";
import { reward as felling } from "./felling.js";
import { reward as hunting } from "./hunting.js";
import { reward as foraging } from "./foraging.js";
import { reward as mining } from "./mining.js";
import { reward as quarry } from "./quarry.js";
import { reward as panning } from "./panning.js";
import { reward as haggling } from "./haggling.js";
import { reward as strength } from "./strength.js";
import { reward as kitchen } from "./kitchen.js";
import { reward as wagers } from "./wagers.js";
import { reward as sparring } from "./sparring.js";
import { reward as archery } from "./archery.js";
import { reward as siege } from "./siege.js";
import { reward as gatewatch } from "./gatewatch.js";
import { reward as healing } from "./healing.js";
import { reward as bells } from "./bells.js";

export const MINI_REWARDS: Record<string, MiniReward> = {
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
};
