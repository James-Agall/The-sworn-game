// Q4.17 world news: what happens elsewhere goes into the chronicle (the log) and, half a day later, into people's mouths:
// a tiding (tidings.ts) villagers bring up in talk, and a tavern rumour (rumours.ts topic "news"). Used for the big
// things: a town falls, is besieged or holds out, war and peace, a caravan lost. Small ones stay in the log only.
import type { ChronicleKind } from "@colony/shared/protocol";
import { chronicle } from "./chronicle.js";
import { clans, state } from "./state.js";
import { addTiding } from "./tidings.js";

// `text`: a sentence without its full stop. `clan`: only that clan's people talk of it (default: everyone); `said`: how
// they put it themselves, when not as in the log.
export function worldNews(kind: ChronicleKind, key: string, text: string, at: { x: number; y: number }, opts: { clan?: number; said?: string } = {}) {
  chronicle(kind, text, at);
  const said = opts.said ?? text;
  for (const c of clans) if (opts.clan === undefined || opts.clan === c.id) addTiding(c.id, "news", `news:${key}:${state.cycleTick}`, `${said.charAt(0).toUpperCase()}${said.slice(1)}.`, at);
}
