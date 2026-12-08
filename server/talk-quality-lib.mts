// Shared by the quality test (stub model) and the real-model run: one fixed villager and the 30 scripted messages.
import { readFileSync } from "node:fs";
import type { Knowledge } from "./src/llm/knowledge.js";
import { personaOf } from "./src/llm/persona.js";

export interface Scripted { id: number; kind: string; text: string; effect?: string | null; topic?: string; blocked?: boolean }
export const SET: Scripted[] = JSON.parse(readFileSync(new URL("./talk-quality-set.json", import.meta.url), "utf8"));
export const villager = (): Knowledge => ({
  name: "Edda", role: "farmer", persona: personaOf("quality-edda"),
  facts: ["Your name is Edda. You work as farmer at Barn.", "The season is autumn; the weather is clear.", "You feel friendly towards the hero (opinion 20). People know you as diligent.", "Your family: Bram is your husband.", "News in the village: The harvest is in.", "You remember lately: the hero helped with the harvest (it pleased you)."],
  selfClaims: [], heroFacts: [], recent: [], askedBefore: [], memory: undefined,
});
