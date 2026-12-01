import { llm, type LlmClient } from './client.js';
import { phraseLine, type TalkIntent } from './talk.js';

export interface NarrationRow {
  act: 'rumour' | 'court_plea' | 'crier_call';
  name: string;
  role: string;
  facts: string[];
  label?: boolean;
  claim?: string;
  report?: { topic: string; wrong: boolean };
}
export interface Narration {
  rows: NarrationRow[];
  current: () => boolean;
}

// Preserve the material claims verbatim. The model supplies only a guarded framing line.
export async function phraseNarration(base: string, narration: Narration, client: LlmClient = llm): Promise<string | null> {
  if (client.getMode() === 'off' || !narration.current()) return null;
  const lines: string[] = [];
  // Each party gets its own bounded request; no sim tick awaits this function.
  for (const row of narration.rows) {
    if (client.getMode() === 'off' || !narration.current()) return null;
    const intent: TalkIntent = {
      delivery: 'framing',
      speaker: { name: row.name, role: row.role, traits: [], mood: row.act === 'court_plea' ? 'petitioning' : 'speaking' },
      listener: 'hero', opinion: 0, act: row.act, facts: row.facts.slice(0, 8), maxWords: 25, era: 'medieval',
      ...(row.report ? { report: { ...row.report } } : {}),
    };
    const line = await phraseLine(intent, client);
    if (!line) return null;
    lines.push((row.label ? row.name + ': ' : '') + line + (row.claim ? ' ' + row.claim : ''));
  }
  return client.getMode() === 'talk' && narration.current() && lines.length ? lines.join('\n') + '\n\n' + base : null;
}
