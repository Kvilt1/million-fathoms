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
      a first dive reaches reel 2 in about 4 minutes, reel 3 in about 17 and reel 4 in about 50. */
  levelBase: 5000,
  levelGrowth: 1.4,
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
};
