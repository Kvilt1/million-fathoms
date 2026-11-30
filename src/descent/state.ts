/* Descent 2.0's saved state. Pure types and constructors, no storage.
   `run` is one dive: it resets when you Resurface. `meta` is everything kept between dives: lifetime
   stats, the codex, and the currencies that survive a Resurface. `opts` are Descent's own settings. */

import { PACING } from './pacing';
import type { ModId } from './modules';

export type DSpeed = 'show' | 'fast' | 'turbo';
export const SHOP_IDS = ['ballast', 'nets', 'winch', 'sonar', 'clamp', 'lure'] as const;
export const TONIC_IDS = ['brine', 'tide', 'magnet'] as const;
export type TonicId = typeof TONIC_IDS[number];
export type ShopId = typeof SHOP_IDS[number];
/** Hull tree nodes, bought with Pressure and kept forever. prestige.ts says what each does. */
export const HULL_IDS = ['fast', 'turbo', 'auto', 'auto2', 'offline', 'luck', 'bonus8', 'hold2', 'carry', 'keep3', 'keepMod', 'lic20', 'keep10',
  'arch1', 'arch2', 'arch3', 'mastery2', 'perks2', 'depth2', 'depth3', 'selector', 'trench'] as const;
export type HullId = typeof HULL_IDS[number];
export const CURRENT_IDS = ['tide', 'vent', 'whale', 'brine', 'blackout'] as const;
export type CurrentId = typeof CURRENT_IDS[number];
export interface DBest { n: number; total: number; tier: number }
/** One logged roll: number, depth, EP, tier, new badges, and the XP it paid. */
export interface DLog { n: number; d: number; t: number; k: number; f: number; x: number }

/** A level-up pick card: a module, a free licence, a Salvage bundle, or a run stat. */
export type Card = { t: 'module'; id: ModId } | { t: 'licence'; name: string } | { t: 'salvage'; v: number } | { t: 'stat'; stat: StatId; v: number };
export const STAT_IDS = ['salvage', 'luck', 'mult'] as const;
export type StatId = typeof STAT_IDS[number];
/** What a contract pays. */
export type Reward = { t: 'nodules'; v: number } | { t: 'hold' } | { t: 'tonic'; id: TonicId };
/** A contract. find: hits of a badge; tier: `need` rolls of `tier`+ within `within` rolls; xp / fever: XP
    earned (in Fever); fresh: badges never found before; salvage: Salvage earned. `recent` holds the roll
    numbers that counted toward a tier contract. */
export interface Contract {
  id: number; kind: 'find' | 'tier' | 'xp' | 'fever' | 'fresh' | 'salvage';
  need: number; have: number; reward: Reward;
  name?: string; tier?: number; within?: number; recent?: number[];
}
/** A Daily Sounding roll: number, EP, tier, and how many digits a hold kept. */
export interface DailyRoll { n: number; t: number; k: number; h: number }
/** The Daily Sounding: today's day number, rolls, Holds used and the reels locked for the next one; the
    streak, the last day finished, streak freezes, the best day's total, and days finished. */
export interface Daily { no: number; rolls: DailyRoll[]; holds: number; lock: number[]; streak: number; last: number; freezes: number; best: number; days: number }
/** A pick waiting to be taken: 1 of 3 cards. `reel` picks come with a new reel and offer rare modules. */
export const GEAR_IDS = ['tank', 'lens', 'sonar', 'harpoon'] as const;
export type GearId = typeof GEAR_IDS[number];
/** An Expedition in progress: checkpoint `cp` (from 1) at `depth` reels, oxygen left, this checkpoint's EP
    and its best roll, Scrip to spend, gear bought (counts), and whether the shop is open. */
export interface Expedition { cp: number; depth: number; o2: number; ep: number; top: number; scrip: number; gear: Record<GearId, number>; shop: boolean; rolls: number }
/** How the last Expedition ended. */
export interface ExpEnd { cleared: number; depth: number; pressure: number; nodules: number; rolls: number }
export interface Pick { kind: 'level' | 'reel'; level: number; cards: Card[] }

export interface Run {
  /** depth is the number of reels; level and xp are this dive's */ depth: number; level: number; xp: number;
  rolls: number;
  /** Salvage, kept fractional so every +10% counts; shown rounded down */ salvage: number;
  /** Winch Room levels owned */ shop: Record<ShopId, number>;
  /** badges licensed to pay XP this dive, and how many licences were bought (the price grows with it) */ licences: string[]; bought: number;
  /** play time in seconds this dive: the sum of roll durations */ play: number;
  /** slotted modules in firing order, owned but unslotted ones, and the Rig shop's offers */ modules: ModId[]; stash: ModId[]; offers: ModId[];
  /** picks waiting, oldest first */ picks: Pick[];
  /** Uncommon-or-better rolls in a row (Hot Hand), and distinct badges found this dive (Collector) */ streak: number; found: string[];
  /** run stats from picks: +Salvage multiplier, +Luck, +MULT */ perks: Record<StatId, number>;
  /** Hold charges and Mulligans held, and the reels locked for the next press (digit positions from the
      left, the carry reel not counted) */ holds: number; mulls: number; lock: number[];
  /** normal rolls before the next bonus sounding (0: the next press is one), and rolls since an Epic+ */ bonusIn: number; pity: number;
  /** Fever heat (0 to 1) and whether Fever is on */ heat: number; fever: boolean;
  /** flotsam crates waiting, and rolls left on each tonic */ crates: number; tonics: Record<TonicId, number>;
  /** active contracts, rolls until each empty slot gets a new one, and the last contract id */ contracts: Contract[]; cwait: number[]; cseq: number;
  /** the depth chosen with the Hull's depth selector (0: the deepest opened) */ at: number;
  /** the current running (null: none), seconds of play it has left, and seconds of play until the next */ current: CurrentId | null; curLeft: number; curIn: number;
}
export interface Meta {
  /** lifetime Descent rolls, EP and rolls per tier, and the latest 300 rolls, newest first */
  rolls: number; life: number; tiers: number[]; log: DLog[];
  /** best roll at each depth, keyed '1' to '6' */ best: Record<string, DBest>;
  /** badges found in Descent and how often */ badges: Record<string, number>;
  /** the last roll, to show again on load */ last: { n: number; d: number } | null;
  /** Pressure held (to spend) and ever earned (each adds to MULT forever) */ pressure: number; pressureEarned: number;
  /** lifetime play time in seconds */ play: number;
  /** Nodules held (kept between dives) and module slots bought with them */ nodules: number; slots: number;
  /** wall-clock ms of the last save */ seen: number;
  /** Hull nodes owned, dives finished by resurfacing, Luck carried from the last dive, and slack-water rolls left */
  hull: HullId[]; dives: number; carry: number; slack: number;
  /** the Daily Sounding */ daily: Daily;
  /** creatures sighted and how often */ beasts: Record<string, number>;
  /** the Expedition under way (null: none), charters to start one, the most checkpoints ever cleared, how
      many have ended, and how the last one ended */ exp: Expedition | null; charters: number; expBest: number; exps: number; expLast: ExpEnd | null;
}
export interface DOpts { /** chosen speed; the Winch decides what's unlocked */ speed: DSpeed; /** the Auto-sounder gives rolls of this tier and up the full show (7: none) */ autoShow: number }
export interface DSave { v: 2; run: Run; meta: Meta; opts: DOpts }

export const freshRun = (): Run => ({
  depth: 1, level: 1, xp: 0, rolls: 0, salvage: 0,
  shop: { ballast: 0, nets: 0, winch: 0, sonar: 0, clamp: 0, lure: 0 },
  licences: [...PACING.licences.start], bought: 0,
  play: 0,
  modules: [], stash: [], offers: [], picks: [], streak: 0, found: [],
  perks: { salvage: 0, luck: 0, mult: 0 },
  holds: 0, mulls: 0, lock: [],
  bonusIn: PACING.bonus.every - 1, pity: 0, heat: 0, fever: false, crates: 0, tonics: { brine: 0, tide: 0, magnet: 0 },
  contracts: [], cwait: [], cseq: 0, at: 0,
  current: null, curLeft: 0, curIn: PACING.currents.every,
});
export const freshMeta = (): Meta => ({
  rolls: 0, life: 0, tiers: [0, 0, 0, 0, 0, 0, 0], log: [], best: {}, badges: {}, last: null,
  pressure: 0, pressureEarned: 0, play: 0, seen: 0, nodules: 0, slots: 0, hull: [], dives: 0, carry: 0, slack: 0,
  daily: { no: 0, rolls: [], holds: 0, lock: [], streak: 0, last: 0, freezes: 0, best: 0, days: 0 }, beasts: {},
  exp: null, charters: PACING.expedition.charters.start, expBest: 0, exps: 0, expLast: null,
});
export const freshSave = (): DSave => ({ v: 2, run: freshRun(), meta: freshMeta(), opts: { speed: 'show', autoShow: 4 } });
/** Whether a Hull node is owned. */
export const hullHas = (m: Meta, id: HullId) => m.hull.includes(id);
/** The depth the next press rolls at: the depth selector's choice, or the deepest opened. */
export const diveAt = (s: DSave) => hullHas(s.meta, 'selector') && s.run.at >= 1 && s.run.at < s.run.depth ? s.run.at : s.run.depth;
