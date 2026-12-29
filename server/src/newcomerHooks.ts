// newcomerHooks.ts: what herolife.ts and strife.ts need from newcomers.ts (F11), filled in by it, so neither imports it
// back (import loops).
import type { Mob, SiteState } from "./types.js";

export interface NewcomerPage { text: string; choices: { label: string; action: "newcomer"; arg: string }[] }
export const newcomerHooks: {
  waiting: (clan: number) => Mob[];
  page: (m: Mob) => NewcomerPage;
  answer: (m: Mob, take: boolean) => unknown;
  sacked: (s: Pick<SiteState, "keepX" | "keepY" | "name">) => void;
} = { waiting: () => [], page: () => ({ text: "", choices: [] }), answer: () => null, sacked: () => {} };
