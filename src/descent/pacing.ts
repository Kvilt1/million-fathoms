/* Every Descent pacing number lives here. Tune freely: levels.ts builds the level table from this, the
   economy, settle and sounding modules read it, and the pacing bot (npm run sim:descent, or the dev Level
   table with #dev) plays the real rules against it and reports minutes to each milestone. */
import { HEAT } from '../engine/music/score';
import type { HullId } from './state';

/** What a set perk changes. */
export type PerkKind = 'casino' | 'luck' | 'mult' | 'holdCap' | 'bonus' | 'crateNod' | 'pityHard' | 'feverBurn' | 'crate' | 'findNod' | 'licence' | 'salvage' | 'pitySoft' | 'reelMull' | 'tonic';

export const PACING = {
  /** Levels per depth. The last level-up at a depth adds the next reel. */
  levelsPerDepth: 5,
  /** Deepest depth. Its last level is the cap until the Trench opens. */
  maxDepth: 6,
  /** Level requirement in XP: levelBase × levelGrowth^(level - 1), rounded to sigFigs. XP = EP × MULT and
      MULT grows over a run, so requirements must grow faster than EP does. Tuned with the pacing bot:
      a first dive takes its first pick (and module) at about 1 minute, reaches reel 2 in about 4, reel 3
      in about 15 and reel 4 in about 45. */
  levelBase: 15000,
  levelGrowth: 1.7,
  sigFigs: 2,

  /** Salvage per roll: ceil(sqrt(EP ÷ the depth's median EP)). A median roll pays 1, a 100× roll 10. */
  salvage: { min: 1 },
  /** Each Pressure ever earned adds this to MULT's Pressure factor, forever. */
  pressureXp: 0.02,
  /** Pressure from a run: floor(cbrt(run XP ÷ pressureDiv)). Old Descent saves convert with the same rule. */
  pressureDiv: 1e6,

  /** The Winch Room. Cost of the next level = base × growth^owned Salvage. `per` is the effect per level. */
  shop: {
    ballast: { base: 15, growth: 1.15, max: 999, per: 0.1 },   // +10% MULT
    nets: { base: 20, growth: 1.15, max: 999, per: 0.1 },      // +10% Salvage
    winch: { base: 25, growth: 1.5, max: 10, per: 0.9 },       // reveal ×0.9 per level; Fast at 5, Turbo at 10
    sonar: { base: 50, growth: 1.6, max: 999, per: 0.1 },      // +0.1 Luck
    clamp: { base: 100, growth: 2, max: 4, per: 1 },           // +1 Hold charge stored
    lure: { base: 40, growth: 1.4, max: 5, per: 1 },           // bonus sounding one roll sooner
  },
  winch: { fastAt: 5, turboAt: 10 },

  /** Luck L sounds floor(L) numbers, plus one more with chance L - floor(L), and keeps the highest EP. */
  luck: { base: 1, max: 8 },

  /** Badge licences. A dive starts with `start` licensed; every other badge still triggers but pays no XP.
      Single Digit comes with its whole family (Zero to Nine): on one reel the digit's own badge always
      outranks Single Digit, so the family is what pays. The next licence costs base × growth^(licences
      bought this dive) Salvage, whichever badge it is; a badge that can't happen at your depth yet costs
      `deeper` of that. */
  licences: {
    start: ['Even', 'Odd', 'Single Digit', 'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'],
    base: 10, growth: 1.25, deeper: 0.5,
  },

  /** Nodules: kept between dives. Each badge's first find ever pays `perFind`. */
  nodules: { perFind: 1 },
  /** The Rig. `start` module slots, more bought with Nodules (slotBase × slotGrowth^bought) up to `max`.
      The Rig's shop shows `offers` modules at `common` or `rare` Nodules each; rerolling it costs `reroll`.
      Its shop and slots open at level `opensAt` of each dive, so a dive's first module is its first pick. */
  rig: { start: 3, max: 8, slotBase: 30, slotGrowth: 2, common: 25, rare: 50, offers: 3, reroll: 1, opensAt: 2 },
  /** Level-up picks: 1 of 3 cards. The first card is always a module (a new reel offers rare modules only);
      the others are drawn by `weights`. A Salvage bundle is `salvage` × the next licence's price; a run
      stat adds `stat`; a reroll costs `reroll` Nodules. Common modules are drawn `commonWeight` times as
      often as rare ones. */
  picks: { weights: { module: 2, licence: 3, salvage: 2, stat: 2 }, commonWeight: 3, salvage: 1.5, stat: { salvage: 0.1, luck: 0.1, mult: 0.1 }, reroll: 1 },
  /** The modules' numbers (see modules.ts for what each does). */
  mods: {
    luckyCharm: 1.25, hotHand: 0.5, reunion: 0.25, collector: 0.01, highRollerLow: 0.5, highRollerHigh: 8, highRollerTier: 4,
    zeroPoint: 3, prime: 3, mirror: 4, meme: 5, ascender: 0.3, penny: 1, ballast: 1.5, ballastTier: 1,
  },
  /** Holds: a charge locks any reels for one press. You can store `base` + Clamp levels. Mulligans throw
      a number back once the reels stop; you can store `cap`. Every level-up grants one of each. */
  holds: { base: 1, perLevel: 1 },
  mulligans: { cap: 3, perLevel: 1 },

  /** MULT at which the XP line catches fire. */
  fireAt: 10,

  /** Bonus soundings: every `every`th roll (one sooner per Lure level) has Luck × `luck` and pays Salvage × `salvage`. */
  bonus: { every: 10, luck: 2, salvage: 2 },
  /** Pity: rolls since the last roll of tier `tier` (Epic) or better. From roll `soft` on, Luck +`step` a roll;
      roll `hard` re-samples (up to `tries` times) until it's Epic or better. Epic+ is the top 10% at every depth. */
  pity: { tier: 4, soft: 20, step: 0.2, hard: 35, tries: 500 },
  /** Fever, from the soundtrack's heat numbers: every roll adds its tier's heat step and cools by `cool`;
      past the music's L3 drop plus its hysteresis band (`start`) Fever starts: MULT × `mult`. In Fever heat
      burns `burn` a roll and only rolls of tier `hot` (Rare) or better add theirs; under `end` it ends and
      heat falls back to `after`. Time between presses past `grace` seconds cools `idle` a second, so
      rolling steadily keeps it alive. Cooling is per roll, not per second, so Turbo can't hold it forever. */
  fever: { steps: HEAT.result, start: HEAT.levels[2] + HEAT.hyst, end: 0.35, cool: 0.09, burn: 0.12, hot: 3, after: 0.2, grace: 6, idle: 0.01, mult: 2 },
  /** Flotsam: a roll drops a crate with chance `chance`, up to `max` waiting. Its 3-reel slot lands on
      Salvage, Nodules, a Hold or a tonic (by `weights`); 1, 2 or 3 of a kind pay index 0, 1 or 2. Salvage
      grows by `perDepth` a reel past the first; a Hold past the cap pays Salvage instead. */
  flotsam: {
    chance: 1 / 25, max: 3, weights: { salvage: 4, nodules: 3, hold: 2, tonic: 3 },
    salvage: [4, 12, 40], perDepth: 0.5, nodules: [1, 3, 8], holds: [1, 1, 2], tonicLen: [1, 1.5, 2],
  },
  /** Tonics, counted in rolls, never minutes. */
  tonics: { brine: { rolls: 20, luck: 1 }, tide: { rolls: 50 }, magnet: { rolls: 30, salvage: 2 } },
  /** Near miss: the best licensed badge of this rarity or rarer (2 = Rare) one digit away. */
  near: { tier: 2 },

  /** Badge mastery: lifetime Descent hits of a badge at which its stars unlock, and the XP each star level
      multiplies that badge's paid EP by. */
  mastery: { at: [10, 50, 250, 1000], mult: [1.5, 2, 3, 5] },
  /** Set perks: each completed set (lifetime Descent finds) grants one, forever. `kind` says what it changes
      and `v` by how much; perks.ts sums them. */
  setPerks: {
    'The Casino': { kind: 'casino', v: 0.25, text: 'Casino badges pay +25% XP' },
    'Lucky Sevens': { kind: 'luck', v: 0.1, text: 'Luck +0.1' },
    'Deep Space': { kind: 'mult', v: 0.1, text: '+10% MULT' },
    'Sacred Geometry': { kind: 'holdCap', v: 1, text: 'Store 1 more Hold charge' },
    'Meme Culture': { kind: 'bonus', v: 1, text: 'Bonus soundings come 1 roll sooner' },
    'Calculator Words': { kind: 'crateNod', v: 1, text: '+1 Nodule from every crate' },
    'The Void': { kind: 'pityHard', v: 5, text: 'Pity guarantees an Epic 5 rolls sooner' },
    'Flatliners': { kind: 'feverBurn', v: 0.25, text: 'Fever burns 25% slower' },
    'Exact Numbers': { kind: 'crate', v: 0.5, text: 'Crates drift down 50% more often' },
    'Periodic Table': { kind: 'findNod', v: 1, text: '+1 Nodule on every first find' },
    'Digit Counts': { kind: 'licence', v: 0.1, text: 'Licences cost 10% less' },
    'Mathematical Constants': { kind: 'mult', v: 0.1, text: '+10% MULT' },
    'Basic Physics': { kind: 'salvage', v: 0.1, text: '+10% Salvage' },
    'Counting': { kind: 'pitySoft', v: 1, text: 'Pity Luck builds twice as fast' },
    'Emergency Services': { kind: 'reelMull', v: 1, text: 'Each new reel grants a Mulligan, and you store 1 more' },
    'On the Clock': { kind: 'tonic', v: 0.25, text: 'Tonics last 25% longer' },
  } as Record<string, { kind: PerkKind; v: number; text: string }>,
  /** Contracts: `slots` at once; a finished one is replaced `delay` rolls later; a reroll costs `reroll`
      Salvage. Find contracts aim at about `rolls` rolls of work. Rewards: Nodules (`nodules` min to max),
      a Hold charge, or a tonic for `tonic` × its usual length. */
  contracts: { slots: 3, delay: 5, reroll: 5, rolls: 70, maxFind: 12, nodules: [2, 4], tonic: 1, xpRolls: 60, feverRolls: 20, salvageRolls: 70, feverAfter: 100 },

  /** The Hull tree, bought with Pressure. Each branch's nodes come in order, and the nth node of any branch
      costs `cost[n]`. The rest are the nodes' effects (see prestige.ts for which node does what). */
  hull: {
    cost: [1, 3, 6, 12, 20],
    luck: 0.2, bonus: 2, holdCap: 1, holdPer: 2, carry: 0.1,
    keep: [3, 10], licence: 0.2, archivist: [0.1, 0.25, 0.5], mastery: 2, perks: 2,
    depth: [2, 3],
  },
  /** Currents: one starts after about `every` seconds of play (± `jitter` of it) and runs for `dur` seconds of
      play. Red Tide: a roll with a 7 pays XP × `tide`. Thermal Vent: Turbo speed and Salvage × `vent`. Whale
      Song: a palindrome pays XP × `whale`. Brine Pool: Luck + `brine`. Blackout: badges stay hidden until
      the reveal ends, for XP × `blackout`. */
  currents: { every: 480, jitter: 0.25, dur: 90, tide: 3, vent: 1.5, whale: 5, brine: 1, blackout: 2 },
  /** The bestiary: a creature's first sighting pays `nodules` Nodules; seeing every creature of a zone
      grants that zone's perk forever. */
  bestiary: {
    nodules: 2,
    perks: [
      { kind: 'luck', v: 0.1, text: 'Luck +0.1' }, { kind: 'salvage', v: 0.1, text: '+10% Salvage' }, { kind: 'mult', v: 0.1, text: '+10% MULT' },
      { kind: 'crate', v: 0.5, text: 'Crates drift down 50% more often' }, { kind: 'holdCap', v: 1, text: 'Store 1 more Hold charge' }, { kind: 'mult', v: 0.25, text: '+25% MULT' },
    ] as { kind: PerkKind; v: number; text: string }[],
  },
  /** The Daily Sounding: number #1 is the UTC date `epoch`; `rolls` numbers with `holds` Holds. Finishing
      a day pays `nodules` Nodules, `perDay` more for each day of streak up to a `week`; every `week`th day
      also pays a rare module and a streak freeze (up to `maxFreezes`), and a freeze covers a missed day. */
  daily: { epoch: '2026-11-28', rolls: 10, holds: 3, nodules: 3, perDay: 1, week: 7, maxFreezes: 2 },
  /** The Trench (a Hull node): past level 30 the levels go on, each needing `growth` × the one before and
      paying `pressure` Pressure on the spot; the lead's readout counts `fm` fathoms per level past 5,960. */
  trench: { growth: 1.25, pressure: 1, fm: 120 },
  /** Rank titles in the shell prompt: a rank for Pressure ever earned, and the deepest zone reached. */
  ranks: [['deckhand', 0], ['rigger', 3], ['bosun', 10], ['mate', 25], ['pilot', 60], ['captain', 150]] as [string, number][],
  hosts: ['sunlight', 'twilight', 'midnight', 'bathyal', 'abyssal', 'hadal'],
  /** Expeditions: a separate run from depth 1 with every badge licensed. It starts with `oxygen` rolls;
      each checkpoint needs `quota` × the depth's median EP × `growth`^(checkpoint - 1), and clearing it
      adds a reel (up to 6), `refill` oxygen and Scrip (`scrip` + 1 per `perO2` oxygen left) for the shop.
      Every `boss`th checkpoint is a boss: the Kraken eats the checkpoint's best roll, Crush Depth pays
      nothing for Trash and Common rolls. Running out of oxygen ends it: each checkpoint cleared pays
      `pressure` Pressure and `nodules` Nodules. A charter starts one: you hold `charters.start`, and each
      Resurface adds one, up to `charters.max`. Gear prices grow × `priceGrowth` per buy. */
  expedition: {
    oxygen: 30, refill: 10, quota: 8, growth: 1.6, boss: 3, scrip: 2, perO2: 5, pressure: 1, nodules: 2,
    charters: { start: 1, max: 3 }, priceGrowth: 1.5,
    gear: {
      tank: { name: 'Oxygen tank', cost: 2, v: 6, what: '+6 oxygen' },
      lens: { name: 'Wide nets', cost: 3, v: 0.25, what: 'EP ×1.25 for the rest of the expedition' },
      sonar: { name: 'Sonar buoy', cost: 4, v: 0.5, what: 'Luck +0.5 for the rest of the expedition' },
      harpoon: { name: 'Harpoon', cost: 3, v: 1, what: 'the next boss has no effect' },
    },
  },
  /** Offline sounding: while you're away the Auto-sounder keeps rolling at `eff` of its pace, for up to
      `capH` hours; under `minS` seconds away counts as never having left. */
  offline: { eff: 0.5, capH: 8, minS: 60 },
  /** Slack water: after `awayH` hours away (Hull or not), the next `rolls` rolls pay XP × `mult`. */
  slack: { awayH: 4, rolls: 100, mult: 2 },
  /** The pacing bot resurfaces once a level has taken `wall` minutes without a level-up (or at the cap) and
      the dive pays at least `minGain` Pressure and no less than the last dive did. It spends Pressure on
      the Hull in `order`. */
  bot: {
    wall: 8, minGain: 3,
    order: ['depth2', 'fast', 'keep3', 'luck', 'arch1', 'turbo', 'keepMod', 'bonus8', 'auto', 'depth3', 'lic20', 'arch2', 'hold2', 'auto2', 'selector', 'keep10', 'carry', 'arch3', 'mastery2', 'perks2', 'offline'] as HullId[],
  },
};
