import type { PlayerSnapshot } from "@colony/shared/protocol";
import type { HeroExtra } from "./heroSpriteTypes";

// Visual timing only. The server still resolves all movement, costs and hits.
const rolling = new Map<string, number>();
const down = new Map<string, number>();
const rising = new Map<string, number>();
let local: { name: "build" | "cast"; start: number } | undefined;
let gathering: number | undefined;
export function resetHeroActions() {
  rolling.clear();
  down.clear();
  rising.clear();
  local = undefined;
  gathering = undefined;
}
export function forgetHero(id: string) {
  rolling.delete(id);
  down.delete(id);
  rising.delete(id);
}
export function noteHeroInput(msg: { type?: string; action?: string; heroId?: string }) {
  if (msg.type === "castSpell" && !msg.heroId) local = { name: "cast", start: performance.now() };
  if (msg.type === "heroAction" && msg.action === "build") local = { name: "build", start: performance.now() };
}
export function updateHeroActions(players: PlayerSnapshot[], gather?: number) {
  const now = performance.now();
  gathering = gather;
  for (const p of players) {
    if (p.road || p.mounted) { forgetHero(p.id); continue; }
    if (p.combat?.phase === "dodge") {
      if (!rolling.has(p.id)) rolling.set(p.id, now);
    } else if (now-(rolling.get(p.id) ?? 0) >= 250) rolling.delete(p.id);
    if (p.downed) {
      if (!down.has(p.id)) down.set(p.id, now);
      rising.delete(p.id);
    } else if (down.delete(p.id) && !p.dead) rising.set(p.id, now);
  }
}
export function heroAction(p: PlayerSnapshot | undefined, mine: boolean): HeroExtra | undefined {
  if (!p || p.mounted || p.road) return;
  const now = performance.now(), fall = down.get(p.id), rise = rising.get(p.id);
  if (fall !== undefined) return { name: "fall", phase: Math.min(1,(now-fall)/550) };
  if (rise !== undefined) {
    if (now-rise < 510) return { name: "rise", phase: (now-rise)/510 };
    rising.delete(p.id);
  }
  const c = p.combat;
  const roll = rolling.get(p.id);
  if (roll !== undefined && now-roll < 250) return { name: "dodge", phase: (now-roll)/250 };
  if (c?.phase === "shove" && c.shove === "kick") return { name: "kick", phase: c.progress };
  if (!mine) return;
  if (local) {
    const phase = (now-local.start)/(local.name === "build" ? 660 : 480);
    if (phase < 1) return { name: local.name, phase };
    local = undefined;
  }
  if (gathering !== undefined) return { name: "gather", phase: gathering };
}
