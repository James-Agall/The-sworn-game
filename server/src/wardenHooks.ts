// F17 (a suggestion, off unless SWORN_WARDEN_EXTRAS=1): a prison warden who can be bought, and one who is out, his keys
// hanging in the guard room. mines.ts fills in `bribe`; a leaf, so herolife.ts can reach it without a loop.
export const WARDEN_EXTRAS = { BRIBE_GOLD: 60, AWAY: 0.25 };
export const wardenExtras = () => process.env.SWORN_WARDEN_EXTRAS === "1";
export const wardenHooks: { bribe: (p: import("./types.js").Player) => void } = { bribe: () => {} };
