// Phase 7b: how each mini game is drawn, by id. One line per game.
import type { View } from "./draw";
import { view as bakery } from "./bakery";
import { view as brewery } from "./brewery";

export const MINI_VIEWS: Record<string, View> = {
  bakery,
  brewery,
};
