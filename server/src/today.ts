// today.ts: what day, season and weather it is. Only read from the clock; calendar.ts makes the days turn.
import {
  DAYS_PER_SEASON, GREENHOUSE_GROWTH_MULT, ORCHARD_FRUIT_SEASONS, WATERING_WEATHER, WEATHER_KINDS, WINTER, WINTER_FORAGE_REGROW_MULT,
  calendarOf, cropInSeason, weatherAt, weatherForDay, type CalendarDate, type CalendarSnapshot, type WeatherKind,
} from "@colony/shared/calendar";
import type { CropId } from "@colony/shared/zones";
import { DAY_TICKS, GAME_DAY_TICKS, NIGHT_TICKS, ROAD_SLOW } from "./constants.js";
import { state } from "./state.js";

export function gameDay(): number {
  return Math.floor(state.cycleTick / (DAY_TICKS + NIGHT_TICKS));
}

export function seasonsOn(): boolean {
  return !state.seasonsOff;
}

export function calendarDayNow(): number {
  return Math.floor(state.cycleTick / GAME_DAY_TICKS) + state.calendarOffset;
}

export function calendarNow(): CalendarDate {
  return calendarOf(calendarDayNow());
}

export function winterNow(): boolean {
  return seasonsOn() && calendarNow().season === WINTER;
}

export function weatherNow(): WeatherKind {
  const day = calendarDayNow();
  const o = state.weatherOverride;
  if (o && o.day === day && (WEATHER_KINDS as readonly string[]).includes(o.kind)) return o.kind as WeatherKind;
  return weatherAt(state.worldNoiseSalt, day, (state.cycleTick % GAME_DAY_TICKS) / GAME_DAY_TICKS);
}

// Q4b.11: what the roads are like (ROAD_SLOW): snow or mud from what has fallen today and yesterday, else the winter.
export type Roads = keyof typeof ROAD_SLOW;
export function roadsNow(): Roads {
  if (!seasonsOn()) return "dry";
  const day = calendarDayNow(), frac = (state.cycleTick % GAME_DAY_TICKS) / GAME_DAY_TICKS, o = state.weatherOverride;
  const fell = (d: number, upTo: number): WeatherKind => {
    if (o && o.day === d) return o.kind as WeatherKind;
    const w = d < 0 ? undefined : weatherForDay(state.worldNoiseSalt, d);
    return w && w.from <= upTo ? w.kind : "clear";
  };
  const today = fell(day, frac), before = fell(day - 1, 1), wet = (k: WeatherKind) => WATERING_WEATHER.includes(k);
  if (today === "snow" || (before === "snow" && winterNow())) return "snow";
  if (wet(today) || (wet(before) && frac < 0.5)) return "mud";
  return winterNow() ? "winter" : "dry";
}

// Rain / storm right now (waters unroofed crops; zones.ts once a second).
export function rainingNow(): boolean {
  return seasonsOn() && WATERING_WEATHER.includes(weatherNow());
}

// Every tick (sim.ts): a new calendar day resets watering; the first day of winter frosts unroofed growing crops.
// calendarLastDay -1 (new world / load): just note today.
// Gap closure G4: snow is falling now (seasons on): units outdoors move x SNOW_SPEED_MULT (tiles.ts).
export function snowSlowNow(): boolean {
  return seasonsOn() && weatherNow() === "snow";
}

// Growth speed factor of a crop tile from the season: 1 in season, 0 out of season or in winter; roofed (greenhouse)
// GREENHOUSE_GROWTH_MULT in any season.
export function cropGrowthMult(crop: CropId, roofed: boolean): number {
  if (!seasonsOn()) return 1;
  if (roofed) return GREENHOUSE_GROWTH_MULT;
  const d = calendarNow();
  return d.season !== WINTER && cropInSeason(crop, d.dayOfYear) ? 1 : 0;
}

// Orchards bear fruit only in ORCHARD_FRUIT_SEASONS (old Hemp Fields stop in winter).
export function orchardFruitsNow(): boolean {
  return !seasonsOn() || ORCHARD_FRUIT_SEASONS.includes(calendarNow().season);
}

// Gap closure G4: how many forage regrowth ticks pass in cycle ticks [from, to): winter days count
// x WINTER_FORAGE_REGROW_MULT (wildlife.ts updateForageRegrow's rate), the rest in full; seasons off: all of it.
// A COLD chunk's catch-up (abstract.ts wakeChunk) uses it.
export function forageRegrowTicksBetween(from: number, to: number): number {
  if (to <= from) return 0;
  if (!seasonsOn()) return to - from;
  let total = 0;
  for (let t = from; t < to; ) {
    const day = Math.floor(t / GAME_DAY_TICKS);
    const end = Math.min(to, (day + 1) * GAME_DAY_TICKS);
    const winter = calendarOf(day + state.calendarOffset).season === WINTER;
    total += (end - t) * (winter ? WINTER_FORAGE_REGROW_MULT : 1);
    t = end;
  }
  return Math.floor(total);
}

export function calendarSnapshot(): CalendarSnapshot {
  const d = calendarNow();
  return { year: d.year, season: d.season, day: d.day, weather: weatherNow(), daysPerSeason: DAYS_PER_SEASON, ...(state.seasonsOff ? { off: true } : {}) };
}
