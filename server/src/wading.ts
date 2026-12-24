// Q3.0f white water: anyone wading where a river runs down a steep drop (waterFastAt) is carried downstream and
// knocked about a little. The slower wading itself is in groundSpeed.ts, where water may be walked in pathfinding.ts.
import { TICK_RATE, TILE_SIZE, isWaterTile } from "@colony/shared/protocol";
import { WHITE_WATER_DAMAGE, WHITE_WATER_HP_FLOOR, WHITE_WATER_PUSH, waterFastAt, waterFlowAt } from "@colony/shared/water";
import { colonists, mobs, players } from "./state.js";
import { playerMaxHp } from "./heroes.js";
import { canStepPixel, collidesAt } from "./pathfinding.js";
import { tileAtPixel } from "./tiles.js";
import { boatOfHero } from "./boats.js";
import { worldWater } from "./worldWater.js";

// The current at (px, py) as a push [dx, dy] in pixels for dt seconds, or null where the water is not white.
function whiteWaterPush(px: number, py: number, dt: number): [number, number] | null {
  if (!worldWater?.fast?.length || !isWaterTile(tileAtPixel(px, py))) return null;
  const tx = px / TILE_SIZE, ty = py / TILE_SIZE;
  if (!waterFastAt(worldWater, tx, ty)) return null;
  const [fx, fy] = waterFlowAt(worldWater, tx, ty), len = Math.hypot(fx, fy);
  return len ? [fx / len * WHITE_WATER_PUSH * dt, fy / len * WHITE_WATER_PUSH * dt] : null;
}
const hurt = (hp: number, maxHp: number) => {
  const floor = Math.ceil(maxHp * WHITE_WATER_HP_FLOOR);
  return hp > floor ? Math.max(floor, hp - WHITE_WATER_DAMAGE) : hp;
};

// Every tick (sim.ts), after everyone has moved. The damage lands once a second.
export function updateWhiteWater(dt: number, tick: number) {
  if (!worldWater?.fast?.length) return;
  const beat = tick % TICK_RATE === 0;
  for (const p of players.values()) {
    if (p.dead || p.interior || boatOfHero(p)) continue;
    const push = whiteWaterPush(p.x, p.y, dt);
    if (!push) continue;
    const nx = p.x + push[0], ny = p.y + push[1];
    if (!collidesAt(nx, ny, p.x, p.y)) { p.x = nx; p.y = ny; }
    if (beat) p.hp = hurt(p.hp, playerMaxHp(p));
  }
  const carry = (e: { x: number; y: number; hp: number; maxHp: number }) => {
    if (e.hp <= 0) return;
    const push = whiteWaterPush(e.x, e.y, dt);
    if (!push) return;
    const nx = e.x + push[0], ny = e.y + push[1];
    if (canStepPixel(e.x, e.y, nx, ny)) { e.x = nx; e.y = ny; }
    if (beat) e.hp = hurt(e.hp, e.maxHp);
  };
  for (const c of colonists.values()) carry(c);
  for (const m of mobs.values()) carry(m);
}
