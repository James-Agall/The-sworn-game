// Residents who left their settlement to follow a hero. Drives both the weekly poaching caps (talk.ts) and how many
// residents a town is short when it wakes (sites.ts). No imports from game modules, so either side may use it.
export const REPLACED_AFTER_DAYS = 28; // a newcomer takes the empty place, so no town is emptied for good
export const poached: { site: string; day: number }[] = [];
export const awayFrom = (site: string, day: number) => poached.filter((p) => p.site === site && day - p.day < REPLACED_AFTER_DAYS).length;
