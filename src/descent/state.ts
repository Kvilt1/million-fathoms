/* Descent 2.0's saved state. Pure types and constructors, no storage.
   `run` is one dive: it resets when you Resurface. `meta` is everything kept between dives: lifetime
   stats, the codex, and the currencies that survive a Resurface. `opts` are Descent's own settings. */

import { PACING } from './pacing';

export type DSpeed = 'show' | 'fast' | 'turbo';
export const SHOP_IDS = ['ballast', 'nets', 'winch', 'sonar'] as const;
export type ShopId = typeof SHOP_IDS[number];
export interface DBest { n: number; total: number; tier: number }
/** One logged roll: number, depth, EP, tier, new badges, and the XP it paid. */
export interface DLog { n: number; d: number; t: number; k: number; f: number; x: number }

export interface Run {
  /** depth is the number of reels; level and xp are this dive's */ depth: number; level: number; xp: number;
  rolls: number;
  /** Salvage, kept fractional so every +10% counts; shown rounded down */ salvage: number;
  /** Winch Room levels owned */ shop: Record<ShopId, number>;
  /** badges licensed to pay XP this dive, and how many licences were bought (the price grows with it) */ licences: string[]; bought: number;
  /** play time in seconds this dive: the sum of roll durations */ play: number;
}
export interface Meta {
  /** lifetime Descent rolls, EP and rolls per tier, and the latest 300 rolls, newest first */
  rolls: number; life: number; tiers: number[]; log: DLog[];
  /** best roll at each depth, keyed '1' to '6' */ best: Record<string, DBest>;
  /** badges found in Descent and how often */ badges: Record<string, number>;
  /** the last roll, to show again on load */ last: { n: number; d: number } | null;
  /** Pressure held (to spend) and ever earned (each adds to MULT forever) */ pressure: number; pressureEarned: number;
  /** lifetime play time in seconds */ play: number;
  /** wall-clock ms of the last save */ seen: number;
}
export interface DOpts { /** chosen speed; the Winch decides what's unlocked */ speed: DSpeed }
export interface DSave { v: 2; run: Run; meta: Meta; opts: DOpts }

export const freshRun = (): Run => ({
  depth: 1, level: 1, xp: 0, rolls: 0, salvage: 0,
  shop: { ballast: 0, nets: 0, winch: 0, sonar: 0 },
  licences: [...PACING.licences.start], bought: 0,
  play: 0,
});
export const freshMeta = (): Meta => ({
  rolls: 0, life: 0, tiers: [0, 0, 0, 0, 0, 0, 0], log: [], best: {}, badges: {}, last: null,
  pressure: 0, pressureEarned: 0, play: 0, seen: 0,
});
export const freshSave = (): DSave => ({ v: 2, run: freshRun(), meta: freshMeta(), opts: { speed: 'show' } });
