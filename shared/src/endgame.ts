// Post-Castle goal chain ("The Sworn Years"): the numbers for the goals after "Clear the Castle Ruin" (DESIGN-REVIEW-nov20 #6).
// Supplies accompany a personal reward for each present clan hero.
export const ENDGAME_CAMPS_TARGET = 3;
export const ENDGAME_CAMPS_REWARD = { gold: 120, iron: 40 };
export const ENDGAME_VASSALS_TARGET = 1;
export const ENDGAME_VASSALS_REWARD = { gold: 150, wood: 60, rock: 60 };
export const ENDGAME_GOLD_TARGET = 600;
export const ENDGAME_GOLD_REWARD = { iron: 80, wood: 80, rock: 80 };
export const ENDGAME_NIGHTS_TARGET = 15;
export const ENDGAME_NIGHTS_REWARD = { gold: 250, iron: 100, wood: 100, rock: 100 };

export const ENDGAME_TROPHIES = {
  camps: { relic: "morvainWhisper" },
  vassals: { tome: "rallyBanner" },
  treasury: { relic: "wardStoneAegis" },
  nights: { relic: "swornOathblade" },
} as const;
