/* Choosing the number a press sounds. Pure: randomness comes in through `Dice`, so the game uses the
   secure generator and the pacing bot and tests use a seeded one.
   Luck L sounds floor(L) numbers, plus one more with chance L - floor(L), and keeps the one with the
   highest EP. For a result with chance p, best of 2 gives 1 - (1 - p)^2, about 2p. Every number is still
   equally likely to be drawn; Luck only decides how many are drawn. With a hold, every candidate keeps the
   held digits and draws the rest. Bonus soundings, Lucky Brine and pity add Luck; pity's last roll
   re-samples until it's Epic or better. */
import { scoreAt, type DResult } from './score';
import { luckNow, pityForced } from './hooks';
import { PACING } from './pacing';
import type { DSave } from './state';
import { drawHeld } from './holds';

export interface Dice {
  /** a uniform roll from depth d's space */ draw: (d: number) => number;
  /** a uniform number in [0, 1) */ rng: () => number;
}
export interface Ghost { n: number; total: number }
export interface Sounding { n: number; r: DResult; ghosts: Ghost[]; luck: number; /** pity forced this one */ forced?: boolean }

/** How many numbers Luck L sounds this press. */
export const soundings = (L: number, rng: () => number) => Math.max(1, Math.floor(L) + (rng() < L - Math.floor(L) ? 1 : 0));

export function chooseNumber(s: DSave, d: number, dice: Dice, held: string | null = null): Sounding {
  const luck = luckNow(s), k = soundings(luck, dice.rng), draw = () => scoreAt(held ? drawHeld(held, dice.rng) : dice.draw(d), d);
  const cands: DResult[] = [];
  for (let i = 0; i < k; i++) cands.push(draw());
  const P = PACING.pity, forced = pityForced(s) && !cands.some(c => c.tier >= P.tier);
  if (forced) for (let i = 0; i < P.tries; i++) { const c = draw(); if (c.tier >= P.tier) { cands.push(c); break; } }
  let best = 0;
  for (let i = 1; i < cands.length; i++) if (cands[i].total > cands[best].total) best = i;
  const ghosts = cands.filter((_, i) => i !== best).map(c => ({ n: c.n, total: c.total })).sort((a, b) => b.total - a.total);
  return { n: cands[best].n, r: cands[best], ghosts, luck, forced };
}
/** A seeded generator (Park-Miller), for the bot and tests. */
export function seeded(seed: number) {
  let x = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; };
}
export function seededDice(seed: number): Dice {
  const rng = seeded(seed);
  return { rng, draw: d => Math.floor(rng() * (d < 6 ? 10 ** d : 1000001)) };
}
