// Village troubles as news (QUEUE-ENGINE-2026-12-16.md E9/E10): at dawn the state of the village is checked, and hunger,
// cold homes, people without a home, wolves about and quarrels become tidings (tidings.ts) that stay open until the
// trouble is over. Villagers raise them, and a hero can give their word on them: the word is kept when the check below
// finds the trouble gone. Weddings and festivals are recorded where they happen (romance.ts, festivals.ts).
import { TILE_SIZE } from "@colony/shared/protocol";
import { FOOD_LOW_DAYS } from "@colony/shared/food";
import { VILLAGE } from "@colony/shared/village";
import { GAME_DAY_TICKS } from "./constants.js";
import { clanById, townCentersOfClan, withClan } from "./clans.js";
import { foodDaysNow } from "./colonists.js";
import { packPlaces, prowlPacks, strayedPacks } from "./prowlers.js";
import { colonists, state } from "./state.js";
import { addTiding, endTiding, openTidings, type TidingKind } from "./tidings.js";
import type { Colonist } from "./types.js";
import { bondOf, namedVillagers, rivalsOf } from "./village.js";
import { winterNow } from "./calendar.js";

// The stores must last this long again before hunger is over (a little above the warning, so it does not flicker).
export const FOOD_SAFE_DAYS = FOOD_LOW_DAYS + 1;
export const WOLF_NEWS_TILES = 45;
const QUARRELS_OPEN = 2;
const today = () => Math.floor(state.cycleTick / GAME_DAY_TICKS);
const num = (n: number) => ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] ?? String(n);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Opens a village-wide trouble once, keeps its wording up to date while it lasts, and ends it.
function trouble(clan: number, kind: TidingKind, bad: boolean, what: string, how: string, at: { x: number; y: number }, lapsed = false) {
  const open = openTidings(clan, kind)[0];
  if (bad && !open) addTiding(clan, kind, `${kind}:${today()}`, what, at);
  else if (bad && open) open.what = what;
  else if (!bad && open) endTiding(clan, open.key, how, lapsed);
}

// People whose home is the Town Center, or nowhere.
export function withoutHome(clan: number): Colonist[] {
  const shelters = new Set(townCentersOfClan(clan).map((t) => `${t.x},${t.y}`));
  return [...colonists.values()].filter((c) => c.person && c.hp > 0 && (c.clan ?? 0) === clan && (c.person.homeX < 0 || shelters.has(`${c.person.homeX},${c.person.homeY}`)));
}

export function townNewsDawn(clanIds: number[]) {
  for (const clan of clanIds) {
    const tc = townCentersOfClan(clan)[0];
    if (!tc) continue;
    withClan(clanById(clan), () => {
      const days = foodDaysNow(), hungry = openTidings(clan, "food").length > 0;
      const short = days !== null && days < (hungry ? FOOD_SAFE_DAYS : FOOD_LOW_DAYS);
      trouble(clan, "food", short, `Food is short: the stores hold ${!days ? "less than a day" : `about ${num(days)} day${days === 1 ? "" : "s"}`} of it.`, "The stores are full enough again.", tc);

      const w = state.progress.winter, winter = winterNow();
      const cold = winter && w ? w.cold.length : 0;
      // Spring ends the cold by itself: nobody kept their word by that.
      trouble(clan, "cold", cold > 0, `${capital(num(cold))} home${cold === 1 ? " has" : "s have"} no fire for want of fuel.`, winter ? "Every hearth is lit again." : "Spring came before the fires did.", tc, !winter);

      const out = withoutHome(clan).length;
      trouble(clan, "homes", out > 1 || (out === 1 && openTidings(clan, "homes").length > 0), `${capital(num(out))} of us ${out === 1 ? "has" : "have"} no home but the Town Center.`, "Everyone has a home of their own now.", tc);
    });
    wolves(clan);
    quarrels(clan);
  }
}

function wolves(clan: number) {
  const centres = townCentersOfClan(clan), where = packPlaces("wolves");
  const near = (id: string) => where.get(id)?.find((m) => centres.some((tc) => Math.hypot(m.x - tc.x, m.y - tc.y) <= WOLF_NEWS_TILES));
  for (const t of openTidings(clan, "wolves")) {
    const id = t.key.slice("wolves:".length);
    // Hunted down is an ending; a pack that only wandered off leaves the word neither kept nor broken.
    if (!where.has(id)) endTiding(clan, t.key, strayedPacks.has(id) ? "The pack has moved on." : "The pack has been hunted down.", strayedPacks.has(id));
    else if (!near(id)) endTiding(clan, t.key, "The pack has moved on.", true);
  }
  if (openTidings(clan, "wolves").length) return;
  for (const p of prowlPacks()) {
    const at = p.clan === clan && near(p.id);
    if (at && addTiding(clan, "wolves", `wolves:${p.id}`, "Wolves have been seen near the village.", at)) return;
  }
}

function quarrels(clan: number) {
  for (const t of openTidings(clan, "quarrel")) {
    const [a, b] = (t.about ?? []).map((id) => colonists.get(id));
    if (!a || !b) endTiding(clan, t.key, "One of them is gone now.", true);
    else if (bondOf(a, b.id) > VILLAGE.RIVAL_AT) endTiding(clan, t.key, "They are on speaking terms again.");
  }
  if (openTidings(clan, "quarrel").length >= QUARRELS_OPEN) return;
  for (const a of namedVillagers(clan)) {
    const b = rivalsOf(a)[0];
    if (!b) continue;
    const ids = [a.id, b.id].sort();
    const at = { x: a.x / TILE_SIZE, y: a.y / TILE_SIZE };
    if (addTiding(clan, "quarrel", `quarrel:${ids.join("+")}`, `${a.person!.name} and ${b.person!.name} are not on speaking terms.`, at, { about: ids })) return;
  }
}
