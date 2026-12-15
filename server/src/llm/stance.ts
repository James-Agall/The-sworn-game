// How a villager takes a request they cannot simply grant. Code picks the act from what they think of you and the kind
// of person they are; a model, when on, only words the line.
import type { TalkIntentId } from '@colony/shared/llmTalk';

export type Stance = 'agree' | 'hedge' | 'refuse' | 'ask_more';
export interface Temper { opinion: number; trait?: string }

const WARM = 20, COLD = -10;
export function decideStance(intent: TalkIntentId, t: Temper): Stance {
  if (intent === 'insult') return 'refuse';
  if (t.opinion <= COLD) return 'refuse';
  // Goods and coin are never handed over in talk, however well they like you.
  if (intent === 'ask_item') return t.opinion >= WARM ? 'ask_more' : 'hedge';
  if (intent === 'ask_help') return t.opinion >= WARM || t.trait === 'brave' ? 'ask_more' : 'hedge';
  return t.opinion >= WARM ? 'hedge' : 'refuse';
}

// Every line keeps its opening words: they are what the player learns to recognise.
const LINES: Partial<Record<TalkIntentId, Record<Stance, string>>> = {
  ask_item: {
    agree: 'I cannot give you goods or coin. The village shops can.',
    ask_more: 'I cannot give you goods or coin, friend. What is it you are short of? The shops may have it.',
    hedge: 'I cannot give you goods or coin. Try the village shops.',
    refuse: 'I cannot give you goods or coin, and I would not if I could.',
  },
  ask_help: {
    agree: 'I would help you if I could, but my own work will not wait.',
    ask_more: 'I would help you if I could, friend, but my own work will not wait. Is it something you can do without me?',
    hedge: 'I have my own work to see to. If it is a fight, you want a soldier, not me.',
    refuse: 'Ask someone else. I have no help to offer you.',
  },
  flirt: {
    agree: 'We should speak of other matters.',
    ask_more: 'We should speak of other matters. Tell me how you have been.',
    hedge: 'We should speak of other matters, though you do make me smile.',
    refuse: 'We should speak of other matters.',
  },
  insult: {
    agree: 'Mind your tongue.', ask_more: 'Mind your tongue.', hedge: 'Mind your tongue.',
    refuse: 'Mind your tongue. We must still live as neighbours.',
  },
};
export const stanceLine = (intent: TalkIntentId, t: Temper): string => LINES[intent]?.[decideStance(intent, t)] ?? 'I am not sure what to say to that.';
