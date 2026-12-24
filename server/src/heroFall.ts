// Q4.16: what happens when a hero's health is gone. combat.ts calls heroFalls; downed.ts sets the rule (a hook, so the
// fighting code does not import the rescue code, which imports the fighting code). Without it the hero just lies dead.
import type { Player } from "./types.js";

let rule = (p: Player) => {
  p.hp = 0;
  p.dead = true;
  p.input = { dx: 0, dy: 0 };
};
export const setHeroFalls = (fn: (p: Player) => void) => { rule = fn; };
export const heroFalls = (p: Player) => rule(p);
