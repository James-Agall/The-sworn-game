// calendar.ts: Stardew phase 5b (2026-11-09): the server-authoritative calendar and weather (numbers and pure rules:
// shared/src/calendar.ts). Calendar day = floor(cycleTick / GAME_DAY_TICKS) + state.calendarOffset; the weather is
// rolled per day from the world salt (or a creative override for one day). updateCalendar (sim.ts, every tick) spots a
// new calendar day: watering resets, and the first day of winter brings the frost (zones.ts frostCrops). The effects
// read seasonsOn() / winterNow() / rainingNow() / cropGrowthMult(); with state.seasonsOff (older test suites) every
// effect is off and only the date / weather are shown.
import { seasonsOn, calendarDayNow, calendarNow, snowSlowNow } from "./today.js";
import {
  CROP_WATER_RESETS_DAILY, SEASON_LABEL, SEASONS, WEATHER_KINDS, WINTER, absDayOf, calendarOf,
  type CalendarDate,
} from "@colony/shared/calendar";
import { setSnowSlow } from "./groundSpeed.js";
import { TICK_RATE } from "@colony/shared/protocol";
import { state } from "./state.js";
import { broadcastEvent } from "./net.js";
import { frostCrops, resetCropWatering } from "./zones.js";

import { spoilFood } from "./structures.js";
import { clans } from "./state.js";
import { withClan } from "./clans.js";
import { firstSnowNotice } from "./winterCheck.js";
import { winterDawn } from "./winter.js";
import { agriDawn, agriOn, spoilFoodAgri } from "./agri.js";

export function updateCalendar() {
  // Once a second is enough for the snow flag (a weather spell starts / stops at most a few times a day).
  if (state.cycleTick % TICK_RATE === 0) setSnowSlow(snowSlowNow());
  const day = calendarDayNow();
  const last = state.calendarLastDay;
  if (day === last) return;
  state.calendarLastDay = day;
  if (last < 0 || !seasonsOn()) return;
  if (CROP_WATER_RESETS_DAILY) resetCropWatering();
  // Gap closure G1: food spoils a little every day (each clan's storerooms protect a share). Agriculture extras: by
  // spoilage class, cut by pots and a Cellar too (agri.ts; the old flat share under COLONY_UNLOCK_ALL).
  for (const c of clans) {
    if (agriOn()) spoilFoodAgri(c.id);
    else spoilFood(c.id);
  }
  const now = calendarOf(day);
  const before = calendarOf(last);
  if (now.season !== before.season || now.year !== before.year) {
    const name = SEASON_LABEL[SEASONS[now.season]];
    broadcastEvent("season", `${name} begins (Year ${now.year})`);
    if (now.season === WINTER) {
      const killed = frostCrops();
      if (killed > 0) broadcastEvent("season", `Frost: ${killed} growing crop${killed === 1 ? "" : "s"} died (roofed crops survive)`);
    }
  }
  // Winter (winter.ts): clothes wear, people dress from the stores, winter homes burn fuel, the autumn warning.
  for (const c of clans) withClan(c, () => winterDawn(day, firstSnowNotice(day)));
  // Agriculture extras (agri.ts): the sourdough starter goes bad when no baker tends it.
  for (const c of clans) withClan(c, agriDawn);
}

// Creative / test hooks: jump the calendar to (season, day) of the current year (the clock keeps its time of day;
// only the offset moves), or set / clear today's weather. Returns the new date.
export function setCalendar(season?: number, day?: number, year?: number): CalendarDate {
  const cur = calendarNow();
  const target = absDayOf(year ?? cur.year, season ?? cur.season, day ?? cur.day);
  state.calendarOffset += target - cur.abs;
  return calendarNow();
}
export function setWeatherOverride(kind: string | null) {
  state.weatherOverride = kind && (WEATHER_KINDS as readonly string[]).includes(kind) ? { kind, day: calendarDayNow() } : null;
}
