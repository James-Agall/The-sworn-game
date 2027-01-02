// Owning a tavern (2027-01): bought from a town's keeper or built anywhere on free ground. Once a day, at dawn, the night's
// guests are counted from the traffic round the house (people near by, roads, danger) and the owner's choices: prices, menu,
// staff; a shift in the kitchen adds to it. Every number of it lives here; server/src/taverns.ts runs it.
export type TavernPrice = "cheap" | "fair" | "dear";
export type TavernMenu = "plain" | "hearty" | "feast";
export type TavernRole = "hand" | "cook" | "bard";
export const TAVERN_PRICES: Record<TavernPrice, { label: string; gold: number; pull: number }> = {
  cheap: { label: "Cheap", gold: 1, pull: 1.35 }, fair: { label: "Fair", gold: 2, pull: 1 }, dear: { label: "Dear", gold: 4, pull: 0.55 },
};
// spend: what a guest pays on top; cost: what the food costs the house, per guest. Without a cook the better menus bring half.
export const TAVERN_MENUS: Record<TavernMenu, { label: string; what: string; spend: number; cost: number; pull: number }> = {
  plain: { label: "Plain", what: "bread, cheese and ale", spend: 0, cost: 0.4, pull: 1 },
  hearty: { label: "Hearty", what: "stew, pies and good ale", spend: 2, cost: 1, pull: 1.1 },
  feast: { label: "Feast", what: "roast, wine and honey cakes", spend: 4, cost: 2, pull: 1.15 },
};
export const TAVERN_ROLES: Record<TavernRole, { label: string; what: string; wage: number; max: number }> = {
  hand: { label: "Serving hands", what: "each serves 8 more guests", wage: 2, max: 4 },
  cook: { label: "Cook", what: "the better menus need one", wage: 5, max: 1 },
  bard: { label: "Bard", what: "a quarter more guests", wage: 4, max: 1 },
};
export const TAVERN_SEATS = 10; // per level
export const TAVERN_OWNER_SERVES = 6; // you or your keeper, before any hands
export const TAVERN_HAND_SERVES = 8;
export const TAVERN_SHIFT_SERVES = 6; // more, on a day you worked a shift
export const TAVERN_SHIFT_BONUS = 0.5; // takings at a perfect score
export const TAVERN_FAME_MAX = 10;
export const TAVERN_FAME_GOAL = 8; // the tavern keeper's start aims for this
export const TAVERN_BOOK_DAYS = 7;
export const TAVERN_MAX_LEVEL = 3;
export const TAVERN_ENLARGE_GOLD = [0, 120, 260] as const; // from level 1, from level 2
export const TAVERN_BUILD_COST = { wood: 20, rock: 10, gold: 40 } as const;
export const TAVERN_REACH_TILES = 5; // to buy one, from its door
export const TAVERN_NAME_MAX = 32;
// Traffic: people within this far of the house, and road tiles close by.
export const TAVERN_PEOPLE_TILES = 26, TAVERN_ROAD_TILES = 5, TAVERN_DANGER_TILES = 18;
export const TAVERN_PEOPLE_MAX = 12, TAVERN_ROADS_MAX = 8, TAVERN_WILD_MIN = 1, TAVERN_DANGER_MULT = 0.5;
export const TAVERN_SHARE_TILES = 15; // houses of yours this close share the same guests
export const tavernBuyGold = (traffic: number, level: number) => Math.round((120 + traffic * 11 + (level - 1) * 90) / 5) * 5;

export interface TavernTraffic { total: number; people: number; roads: number; danger: boolean; shared: number }
export interface TavernDay { day: number; guests: number; away: number; income: number; costs: number; shift?: number }
export interface TavernRec {
  x: number; y: number; name: string;
  town?: string; // the settlement it was bought in (the house stays on its ground)
  price: TavernPrice; menu: TavernMenu; staff: Record<TavernRole, number>;
  fame: number; // 0-10, this house's own good name
  shift?: number; // the best shift worked today, 0-100
  earned: number; // all it ever brought, after costs
  book: TavernDay[]; // the last days, oldest first
}
export const tavernWages = (t: Pick<TavernRec, "staff">) => (Object.keys(TAVERN_ROLES) as TavernRole[]).reduce((n, r) => n + t.staff[r] * TAVERN_ROLES[r].wage, 0);

// One evening: who comes, who finds no seat or no service, what it brings and costs, and how the name fares.
export function tavernEvening(t: Pick<TavernRec, "price" | "menu" | "staff" | "fame" | "shift">, traffic: number, level: number) {
  const price = TAVERN_PRICES[t.price], menu = TAVERN_MENUS[t.menu], shift = t.shift ?? 0, worked = t.shift !== undefined;
  const want = Math.round(traffic * price.pull * menu.pull * (1 + t.fame / 12) * (t.staff.bard ? 1.25 : 1));
  const seats = TAVERN_SEATS * level, serve = TAVERN_OWNER_SERVES + t.staff.hand * TAVERN_HAND_SERVES + (worked ? TAVERN_SHIFT_SERVES : 0);
  const guests = Math.min(want, seats, serve), away = want - guests;
  const income = Math.round(guests * (price.gold + menu.spend * (t.staff.cook || t.menu === "plain" ? 1 : 0.5)) * (1 + (TAVERN_SHIFT_BONUS * shift) / 100));
  const costs = Math.round(guests * menu.cost) + tavernWages(t);
  let fame = 0;
  if (guests >= 4 && !away) fame++;
  if (away > want / 4) fame--;
  if (t.menu !== "plain") fame += t.staff.cook ? 1 : -1;
  if (t.price === "dear" && t.menu === "plain") fame--;
  if (worked) fame += shift >= 65 ? 1 : shift < 30 ? -1 : 0;
  // What holds the house back, for the owner's eyes.
  const tip = !want ? "Hardly anyone passes here" : away > 0 && serve < seats ? "Guests go unserved: take on a serving hand" : away > 0 ? "Full to the door: enlarge the house" : t.menu !== "plain" && !t.staff.cook ? "This menu needs a cook" : t.price === "dear" && t.menu === "plain" ? "Dear prices for plain food: people talk" : "";
  return { want, guests, away, seats, serve, income, costs, fame: Math.max(-2, Math.min(2, fame)), tip };
}

const FIRST = ["Gilded", "Drowsy", "Laughing", "Crooked", "Silver", "Merry", "Old", "Red", "Thirsty", "Copper", "Wandering", "Golden"], LAST = ["Goose", "Badger", "Lantern", "Stag", "Kettle", "Fox", "Anchor", "Barrel", "Hound", "Plough", "Rooster", "Oak"];
export const tavernName = (x: number, y: number) => `The ${FIRST[(x * 7 + y * 3) % FIRST.length]} ${LAST[(x * 5 + y * 11) % LAST.length]}`;
export const cleanTavernName = (raw: unknown) => (typeof raw === "string" ? raw.replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, TAVERN_NAME_MAX) : "");

// For the save and on load: a clean copy.
export function sanitizeTaverns(raw: unknown): TavernRec[] | undefined {
  const num = (v: unknown, lo: number, hi: number, d = lo) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  const out = (Array.isArray(raw) ? raw : []).slice(0, 200).flatMap((r: Partial<TavernRec>) => {
    if (!r || !Number.isInteger(r.x) || !Number.isInteger(r.y)) return [];
    const staff = (r.staff ?? {}) as Partial<Record<TavernRole, number>>, role = (k: TavernRole) => Math.floor(num(staff[k], 0, TAVERN_ROLES[k].max));
    return [{
      x: r.x!, y: r.y!, name: cleanTavernName(r.name) || tavernName(r.x!, r.y!), ...(typeof r.town === "string" ? { town: r.town } : {}),
      price: r.price && Object.hasOwn(TAVERN_PRICES, r.price) ? r.price : "fair" as const, menu: r.menu && Object.hasOwn(TAVERN_MENUS, r.menu) ? r.menu : "plain" as const,
      staff: { hand: role("hand"), cook: role("cook"), bard: role("bard") }, fame: num(r.fame, 0, TAVERN_FAME_MAX), ...(typeof r.shift === "number" ? { shift: num(r.shift, 0, 100) } : {}),
      earned: Math.round(num(r.earned, -1e9, 1e9, 0)),
      book: (Array.isArray(r.book) ? r.book : []).slice(-TAVERN_BOOK_DAYS).map((b) => ({ day: num(b?.day, 0, 1e9), guests: num(b?.guests, 0, 999), away: num(b?.away, 0, 999), income: num(b?.income, 0, 1e6), costs: num(b?.costs, 0, 1e6), ...(typeof b?.shift === "number" ? { shift: num(b.shift, 0, 100) } : {}) })),
    }];
  });
  return out.length ? out : undefined;
}

// The window (client/src/tavernPanel.ts).
export interface TavernCard extends TavernRec {
  level: number; where: string; traffic: TavernTraffic; near: boolean; kitchen: string; // why no shift now ("" = come in)
  enlarge?: { gold: number; why: string };
  tonight: ReturnType<typeof tavernEvening>;
  shut?: string; // why it earns nothing now
}
export interface TavernView {
  gold: number; taverns: TavernCard[]; focus?: string; // "x,y" of the one to show
  here: { traffic: TavernTraffic; why: string }; // building one beside you
  sale?: { x: number; y: number; town: string; gold: number; traffic: TavernTraffic; level: number; why: string; tiles: number }; // the nearest for sale
}
export type TavernMessage =
  | { type: "tavern"; op: "open" | "build" }
  | { type: "tavern"; op: "open" | "buy" | "enlarge"; x: number; y: number }
  | { type: "tavern"; op: "set"; x: number; y: number; price?: TavernPrice; menu?: TavernMenu; name?: string }
  | { type: "tavern"; op: "staff"; x: number; y: number; role: TavernRole; n: number };
