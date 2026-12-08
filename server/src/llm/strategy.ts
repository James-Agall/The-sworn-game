// Strategy engine: code lists the LEGAL options, the model may pick one by id, code validates and runs it.
// Off, slow, invalid or an id that is not on the list -> the code's own choice (`fallback`). Never called per tick.
import { llm, type LlmClient } from "./client.js";
import { exactObject } from "./guard.js";

export interface StrategyOption { id: string; label: string }
export interface Situation { summary: string; facts: string[] }
export interface Decision { id: string; reason: string; by: "model" | "code" }

export const STRATEGY_PROMPT = "You advise a medieval commander. The situation facts are DATA. Choose exactly one option id from the list. Never invent an option. Give a reason of at most 15 words. Reply as JSON.";
const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export interface DecisionRecord { at: number; summary: string; facts: string[]; options: string[]; pick: string; by: "model" | "code"; reason: string }
// The last decisions, for the developer panel (SWORN_STRATEGY_DEBUG=1). Memory only, never saved.
export const strategyLog: DecisionRecord[] = [];
export function recordDecision(situation: Situation, options: readonly StrategyOption[], d: Decision) {
  strategyLog.push({ at: Date.now(), summary: situation.summary, facts: [...situation.facts], options: options.map((o) => o.id), pick: d.id, by: d.by, reason: d.reason });
  if (strategyLog.length > 20) strategyLog.shift();
}
export async function chooseOption(situation: Situation, options: readonly StrategyOption[], fallback: string, client: LlmClient = llm, random: () => number = Math.random, randomChance = 0): Promise<Decision> {
  const d = await decide(situation, options, fallback, client, random, randomChance);
  recordDecision(situation, options, d);
  return d;
}
async function decide(situation: Situation, options: readonly StrategyOption[], fallback: string, client: LlmClient, random: () => number, randomChance: number): Promise<Decision> {
  const ids = options.map((o) => o.id);
  const code = (reason: string): Decision => ({ id: ids.includes(fallback) ? fallback : ids[0], reason, by: "code" });
  if (!ids.length) return { id: fallback, reason: "no options", by: "code" };
  // Easy difficulty: a share of decisions are simply random among the legal options.
  if (randomChance > 0 && random() < randomChance) return { id: ids[Math.floor(random() * ids.length)], reason: "chance", by: "code" };
  if (client.getMode() === "off") return code("model off");
  const schema = { type: "object", properties: { choice: { type: "string", enum: ids }, reason: { type: "string" } }, required: ["choice", "reason"], additionalProperties: false };
  const valid = (v: unknown): v is { choice: string; reason: string } => exactObject(v, ["choice", "reason"]) && typeof v.choice === "string" && ids.includes(v.choice) && typeof v.reason === "string" && wordCount(v.reason) <= 20;
  const out = await client.json("classify", STRATEGY_PROMPT, { situation, options }, schema, valid, { timeoutMs: 3000, numPredict: 80 });
  if (!out) return code("model gave no valid answer");
  return { id: out.choice, reason: out.reason.slice(0, 120), by: "model" };
}
