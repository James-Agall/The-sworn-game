// court.ts: holding court (COURT-2026-11-29.md). Shared by the server (server/src/court.ts: disputes, rulings,
// reputation) and the client (hero sheet's reputation line, the guide): the reputation axes, their words and one-line
// descriptions, the views sent to the client and every tuning number in one block.

export type CourtAxis = "fair" | "harsh" | "generous";
export const COURT_AXES: CourtAxis[] = ["fair", "harsh", "generous"];
export const COURT_AXIS_LABEL: Record<CourtAxis, string> = { fair: "Fair", harsh: "Harsh", generous: "Generous" };
// What each axis does (the guide and the hero sheet's tooltip; numbers from COURT below).
export const COURT_AXIS_HELP: Record<CourtAxis, string> = {
  fair: "the losing side of a ruling grumbles less",
  harsh: "fewer thefts are brought before you and fewer soldiers desert, but the colony is a little less happy",
  generous: "rulings that please someone please them more, but whatever the court pays out costs more",
};

// ---- tuning (one block) ----
export const COURT = {
  // A dispute arises every INTERVAL_MIN..INTERVAL_MAX game days per clan (with a hero and a Town Center), while at
  // least MIN_PARTIES named adults live there. Unanswered for LAPSE_DAYS: it lapses (LAPSE_OPINION from both sides).
  INTERVAL_MIN_DAYS: 3,
  INTERVAL_MAX_DAYS: 4,
  // No dispute could be built (too few people, no Town Center): try again after this many days.
  RETRY_DAYS: 1,
  MIN_PARTIES: 2,
  LAPSE_DAYS: 2,
  LAPSE_OPINION: -6,
  // Finished cases kept for the journal.
  DONE_KEPT: 6,
  // A death is remembered for an inheritance case for this many days.
  DEATH_DAYS: 8,
  // A widow / widower can bring a house case within this many days of losing their spouse.
  WIDOW_DAYS: 12,
  // Family of a party share this part of the party's change ("your ruling against their kin").
  KIN_SHARE: 0.3,
  // Trait colouring: greedy losing goods / gaining goods; devout and a church-minded ruling (party bonus and every
  // other devout villager of the clan); brave and a firm ruling (their loss cut); a gossip spreads the word (the
  // ruling's reputation points), and a gossip left unheard grumbles louder.
  GREEDY_LOSS_MULT: 1.5,
  GREEDY_GAIN_MULT: 1.25,
  DEVOUT_CHURCH_PARTY: 5,
  DEVOUT_CHURCH_BYSTANDER: 2,
  BRAVE_FIRM_MULT: 0.6,
  GOSSIP_REP_MULT: 1.5,
  GOSSIP_LAPSE_MULT: 1.5,
  // Reputation: each axis 0..REP_MAX points; a ruling adds its points; every dawn each axis fades by REP_DECAY_PER_DAY.
  // An axis's level is points / REP_MAX (0..1); the effects scale with it.
  REP_MAX: 100,
  REP_DECAY_PER_DAY: 1,
  // A reputation is named once its leading axis has REP_KNOWN_AT+ points.
  REP_KNOWN_AT: 15,
  // Effects at a full axis (level 1):
  //   fair:     the negative change of a ruling to its parties is cut by FAIR_GRUMBLE_CUT (40%).
  //   harsh:    colony happiness -HARSH_HAPPINESS points; soldiers' desertion chance cut by HARSH_DESERTION_CUT (50%);
  //             theft cases (granary theft, poaching) arise HARSH_THEFT_CUT (60%) less often.
  //   generous: a ruling's positive change to its parties +GENEROUS_OPINION_BONUS (30%); what the court pays out
  //             +GENEROUS_COST_BONUS (30%, rounded up).
  FAIR_GRUMBLE_CUT: 0.4,
  HARSH_HAPPINESS: 4,
  HARSH_DESERTION_CUT: 0.5,
  HARSH_THEFT_CUT: 0.6,
  GENEROUS_OPINION_BONUS: 0.3,
  GENEROUS_COST_BONUS: 0.3,
  // A ruling's mood (feast, public punishment): colony happiness points for MOOD_DAYS days.
  MOOD_DAYS: 2,
} as const;

export interface CourtReputation {
  fair: number;
  harsh: number;
  generous: number;
}
// The axis the clan is known for (null: not known for anything yet).
export function reputationLead(r: CourtReputation): CourtAxis | null {
  let best: CourtAxis | null = null;
  for (const a of COURT_AXES) if (r[a] >= COURT.REP_KNOWN_AT && (!best || r[a] > r[best])) best = a;
  return best;
}
// "Known as fair: the losing side of a ruling grumbles less." / "Not yet known for your judgements."
export function reputationLine(r: CourtReputation): string {
  const lead = reputationLead(r);
  if (!lead) return "Not yet known for your judgements.";
  return `Known as ${lead}: ${COURT_AXIS_HELP[lead]}.`;
}

// The hero sheet's court block (HeroLifeSnapshot.court).
export interface CourtView {
  rep: CourtReputation;
  lead: CourtAxis | null;
  line: string;
  // A case is waiting for a ruling.
  pending?: string;
}
