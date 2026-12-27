// Phase 7b: how each mini game is drawn, by id. One line per game.
import type { View } from "./draw";
import { view as bakery } from "./bakery";
import { view as brewery } from "./brewery";
import { view as dairy } from "./dairy";
import { view as wheels } from "./wheels";
import { view as charcoal } from "./charcoal";
import { view as bloomery } from "./bloomery";
import { view as forge } from "./forge";
import { view as pottery } from "./pottery";
import { view as glass } from "./glass";
import { view as joinery } from "./joinery";
import { view as carving } from "./carving";
import { view as tailoring } from "./tailoring";
import { view as gems } from "./gems";
import { view as striking } from "./striking";
import { view as harvest } from "./harvest";
import { view as nethaul } from "./nethaul";
import { view as milking } from "./milking";
import { view as shearing } from "./shearing";
import { view as truffles } from "./truffles";
import { view as orchard } from "./orchard";
import { view as stables } from "./stables";
import { view as felling } from "./felling";
import { view as hunting } from "./hunting";
import { view as foraging } from "./foraging";
import { view as mining } from "./mining";
import { view as quarry } from "./quarry";
import { view as panning } from "./panning";
import { view as haggling } from "./haggling";
import { view as strength } from "./strength";
import { view as kitchen } from "./kitchen";
import { view as wagers } from "./wagers";
import { view as sparring } from "./sparring";
import { view as archery } from "./archery";
import { view as siege } from "./siege";
import { view as gatewatch } from "./gatewatch";
import { view as healing } from "./healing";
import { view as bells } from "./bells";

export const MINI_VIEWS: Record<string, View> = {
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
