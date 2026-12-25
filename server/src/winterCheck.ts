// winterCheck.ts (Q5.12): the first winter's check in the Progression panel (food, firewood and warm clothes, each with
// the days it lasts, against the winter's length) and the notice two days before the first snow.
import { DAYS_PER_SEASON, WINTER, calendarOf } from "@colony/shared/calendar";
import type { WinterCheckLine, WinterCheckSnapshot } from "@colony/shared/protocol";
import { clanTownCenters } from "./clans.js";
import { broadcastEvent } from "./net.js";
import { state } from "./state.js";
import { calendarNow, seasonsOn } from "./today.js";

// What the stores hold, given by winter.ts (which stands on most of the server; this file does not).
export interface WinterStores { foodDays: number | null; fuelDays: number | null; dressed: number; people: number; clothesDays: number | null; spare: number }
let stores: () => WinterStores;
export const setWinterStores = (f: () => WinterStores) => { stores = f; };

const NOTICE_DAYS = 2;
const FIRST_SNOW_DAY = WINTER * DAYS_PER_SEASON;
const daysText = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

export function winterCheck(): WinterCheckSnapshot | undefined {
  const now = calendarNow();
  if (state.creative || !seasonsOn() || now.year !== 1 || clanTownCenters().length === 0) return undefined;
  const left = now.season === WINTER ? DAYS_PER_SEASON - now.day + 1 : DAYS_PER_SEASON;
  const s = stores(), food = s.foodDays;
  const lines: WinterCheckLine[] = [
    { label: "Food", text: food === null ? "nobody to feed" : `${daysText(Math.floor(food))} in store`, ok: food === null || food >= left },
    { label: "Firewood", text: s.fuelDays === null ? "no homes to heat yet" : `${daysText(Math.floor(s.fuelDays))} for the homes you have`, ok: s.fuelDays !== null && s.fuelDays >= left },
    { label: "Warm clothes", text: `${s.dressed} of ${s.people} people${s.clothesDays === null ? "" : `, good for ${daysText(s.clothesDays)}`}${s.spare ? `, ${s.spare} more in store` : ""}`,
      ok: s.dressed + s.spare >= s.people && (s.clothesDays === null || s.clothesDays >= left) },
  ];
  return { snowIn: Math.max(0, FIRST_SNOW_DAY - now.dayOfYear), winterDays: left, lines };
}

// Each new calendar day (calendar.ts), under each clan. True: the notice went out (winter.ts then keeps its own line back).
export function firstSnowNotice(day: number): boolean {
  const at = calendarOf(day);
  if (at.year !== 1 || at.dayOfYear !== FIRST_SNOW_DAY - NOTICE_DAYS) return false;
  const c = winterCheck();
  if (!c) return false;
  const short = c.lines.filter((l) => !l.ok).map((l) => `${l.label.toLowerCase()} (${l.text})`);
  broadcastEvent("season", `The first snow comes in ${NOTICE_DAYS} days and winter lasts ${DAYS_PER_SEASON}. ${short.length ? `Still short: ${short.join("; ")}` : "Food, firewood and warm clothes will last"}`);
  return true;
}
