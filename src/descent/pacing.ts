/* Every Descent pacing number lives here. Tune freely: levels.ts builds the level table from this, the
   economy, settle and sounding modules read it, and the pacing bot (npm run sim:descent, or the dev Level
   table with #dev) plays the real rules against it and reports minutes to each milestone. */
export const PACING = {
  /** Levels per depth. The last level-up at a depth adds the next reel. */
  levelsPerDepth: 5,
  /** Deepest depth. Its last level is the cap until the Trench opens. */
  maxDepth: 6,
  /** Level requirement in XP: levelBase × levelGrowth^(level - 1), rounded to sigFigs. XP = EP × MULT and
      MULT grows over a run, so requirements must grow faster than EP does. Tuned with the pacing bot:
      a first dive takes its first pick (and module) at about 1 minute, reaches reel 2 in about 4, reel 3
      in about 15 and reel 4 in about 45. */
  levelBase: 12000,
  levelGrowth: 1.45,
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
};
