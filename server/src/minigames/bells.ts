// Q7b.35: happiness by the ringing, more on a holy day (every seventh) or at a festival, when the devout take it to heart.
import { gainSkill } from "../herolife.js";
import { festivalOf } from "../festivals.js";
import { calendarDayNow } from "../today.js";
import { addOpinion, namedVillagers } from "../village.js";
import { setMiniEffect } from "./save.js";
import { TIRED, type MiniReward } from "./reward.js";

export const BELL_CHEER = 4, HOLY_CHEER = 3, HOLY_EVERY = 7, BELL_DAYS = 2;
export const holyDay = () => calendarDayNow() % HOLY_EVERY === 0;
export const reward: MiniReward = { pay(c, r) {
  if (!r.falloff) return TIRED;
  const clan = c.p.clan ?? 0, great = holyDay() || !!festivalOf(clan), cheer = Math.round(((BELL_CHEER + (great ? HOLY_CHEER : 0)) * r.score) / 100);
  gainSkill(c.p, "speech", 8);
  if (!cheer) return "The bells jangle. The town winces.";
  setMiniEffect("bells", cheer, BELL_DAYS);
  if (great && r.grade === 3) for (const v of namedVillagers(clan)) if (v.person?.village?.trait === "devout") addOpinion(v, 3, "you rang the bells on the holy day", true);
  return `The bells carry over the roofs: +${cheer} happiness for ${BELL_DAYS} days${great ? " (a holy day or a festival: all the more)" : ""}.`;
} };
