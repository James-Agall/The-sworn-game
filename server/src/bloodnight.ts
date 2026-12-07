const INTERVAL = 7, FIRST_MULT = 1.5, STEP = .25, MAX_MULT = 2.5;
export function bloodNightMultiplier(dayIndex: number, enabled: boolean): number {
  const day = dayIndex + 1;
  if (!enabled || day <= 0 || day % INTERVAL !== 0) return 1;
  return Math.min(MAX_MULT, FIRST_MULT + (day / INTERVAL - 1) * STEP);
}

export const bloodTheme=(day:number)=>(["ram siege","arson","warchief banner"] as const)[Math.floor(day/7)%3];
