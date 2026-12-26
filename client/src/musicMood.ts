// Q7.3: which music fits the moment. main.ts / soundHooks.ts feed it what the client already knows; sound.ts plays the mode it
// names (keys of audio/manifest.json "music"; credits in client/public/audio/CREDITS.md). No imports: client/sound-test.mjs runs it.
export type MusicMode = "menu" | "day" | "night" | "autumn" | "winter" | "raid" | "battle" | "festival" | "tavern" | "interior" | "victory" | "defeat";

export interface MoodScene {
  now: number; // ms
  night: boolean;
  season?: number; // 0 spring .. 3 winter; missing with the seasons off
  festival: boolean;
  inside: string | null; // the interior's template, "" for one without (a mine), null outdoors
  dead: boolean;
  // Enemies near the hero now: id -> hp.
  foes: ReadonlyMap<string, number>;
}
export const BATTLE_FOES = 3; // this many enemies near, and blows struck: a battle
export const BATTLE_HOLD_MS = 9000; // music carries on this long after the last blow
export const VICTORY_KILLS = 3;
export const VICTORY_MS = 15500, DEFEAT_MS = 21500;
export const RAID_CALL_MS = 49000; // twice through the raid piece when the raid is first seen
export const RAID_CLOSE_TICKS = 1200; // and again in the last minute of their march

export class MusicMood {
  private raids = new Map<string, { since: number; close: boolean }>();
  private foes = new Map<string, number>();
  private blowAt = -Infinity;
  private fighting = false;
  private kills = 0;
  private wasDead = false;
  private sting: { mode: MusicMode; until: number } | null = null;

  raidSeen(id: string, now: number, etaTicks: number, waiting: boolean) {
    this.raids.set(id, { since: this.raids.get(id)?.since ?? now, close: !waiting && etaTicks <= RAID_CLOSE_TICKS });
  }
  raidOver(id: string) { this.raids.delete(id); }
  reset() { this.raids.clear(); this.foes.clear(); this.blowAt = -Infinity; this.fighting = false; this.kills = 0; this.wasDead = false; this.sting = null; }

  mode(s: MoodScene): MusicMode {
    let blow = false, fell = 0;
    for (const [id, hp] of this.foes) {
      const is = s.foes.get(id);
      if (is === undefined ? hp > 0 && this.hurt.has(id) : is < hp) { blow = true; this.hurt.add(id); }
      if (is === undefined && this.hurt.delete(id)) fell++;
    }
    this.foes = new Map(s.foes);
    if (blow && (s.foes.size >= BATTLE_FOES || this.fighting)) { this.blowAt = s.now; if (!this.fighting) { this.fighting = true; this.kills = 0; } }
    if (this.fighting) this.kills += fell;
    if (s.dead && !this.wasDead) { this.sting = { mode: "defeat", until: s.now + DEFEAT_MS }; this.fighting = false; }
    this.wasDead = s.dead;
    if (this.fighting && (s.foes.size === 0 ? s.now - this.blowAt > 1500 : s.now - this.blowAt > BATTLE_HOLD_MS)) {
      this.fighting = false;
      if (s.foes.size === 0 && this.kills >= VICTORY_KILLS) this.sting = { mode: "victory", until: s.now + VICTORY_MS };
    }
    if (this.fighting) { this.sting = null; return "battle"; }
    if (this.sting) { if (s.now < this.sting.until) return this.sting.mode; this.sting = null; }
    for (const r of this.raids.values()) if (r.close || s.now - r.since < RAID_CALL_MS) return "raid";
    if (s.inside) return s.inside === "tavern" ? "tavern" : "interior";
    if (s.festival) return "festival";
    if (s.night) return "night";
    return s.season === 3 ? "winter" : s.season === 2 ? "autumn" : "day";
  }
  private hurt = new Set<string>();
}
