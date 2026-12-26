// Q7.5: achievements and the end-of-reign summary. The server says when one is earned (server/src/reign.ts); the player's
// computer keeps them across worlds (client/src/reign.ts).
export const ACHIEVEMENTS = {
  town: { label: "A Place to Call Home", desc: "Found a town" },
  winter: { label: "First Winter", desc: "See a town through a winter" },
  year: { label: "Seasoned", desc: "Reach the third year" },
  iron: { label: "First Iron", desc: "Smelt an iron bloom" },
  steel: { label: "Steel", desc: "Make steel" },
  people25: { label: "Hamlet No More", desc: "25 people in your towns" },
  people100: { label: "A Hundred Souls", desc: "100 people in your towns" },
  gold1000: { label: "A Full Treasury", desc: "Hold 1,000 gold" },
  wedding: { label: "Wed", desc: "Marry" },
  child: { label: "A Child of the House", desc: "Have a child" },
  heir: { label: "The Line Goes On", desc: "See an heir take up the mantle" },
  keep: { label: "Lord of the Keep", desc: "Build a Keep" },
  vassal: { label: "Sworn", desc: "A town swears fealty to you" },
  conquest: { label: "Conqueror", desc: "Take a town and rule it" },
  battles10: { label: "Ten Battles", desc: "Fight ten battles in one reign" },
  foes250: { label: "Bane of Raiders", desc: "Your people fell 250 foes in one reign" },
  army50: { label: "A Host", desc: "Command 50 soldiers" },
  company: { label: "Good Company", desc: "Three companions at your side" },
  hero10: { label: "Hero", desc: "Reach hero level 10" },
  renown: { label: "A Name Known", desc: "Reach 100 renown" },
  boat: { label: "Afloat", desc: "Have a boat of your own" },
  prize: { label: "Prize of War", desc: "Take a pirate ship" },
  rareFish: { label: "The One That Did Not Get Away", desc: "Land a rare fish" },
  cook: { label: "A Good Table", desc: "Know eight dishes" },
  mine: { label: "Deep Delver", desc: "Clear a layer of a mine" },
} as const satisfies Record<string, { label: string; desc: string }>;
export type AchievementId = keyof typeof ACHIEVEMENTS;
export const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS) as AchievementId[];

export interface ReignLine { day: number; text: string }
export interface ReignSummary {
  name: string;
  house?: string;
  gen: number;
  town?: string;
  from: number; // game days, 1 = the world's first
  to: number;
  span: string; // "1 year and 3 days"
  peak: number;
  battles: number;
  foes: number;
  lost: number;
  aim?: { text: string; done: boolean };
  heir?: string;
  lines: ReignLine[];
  earned: AchievementId[];
}
export function spanText(days: number, perYear: number): string {
  const y = Math.floor(days / perYear), d = days % perYear;
  const n = (v: number, w: string) => `${v} ${w}${v === 1 ? "" : "s"}`;
  return y ? (d ? `${n(y, "year")} and ${n(d, "day")}` : n(y, "year")) : n(Math.max(1, d), "day");
}
