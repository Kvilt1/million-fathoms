/* The Descent level table and level-up logic. Pure: no DOM, no storage.
   Level L (1 to 30) sits at depth ceil(L / 5). Filling a level's bar is a level-up; filling the last
   level's bar at a depth adds the next reel; filling level 30's bar reaches the cap. XP is the run's XP
   and only goes up during a run; each level's bar fills with the XP earned since the level began.
   Requirements come from PACING: levelBase × levelGrowth^(level - 1). With the Trench (a Hull node) the
   cap is gone: levels past 30 stay at depth 6 and each needs PACING.trench.growth × the one before. */
import { PACING } from './pacing';

const P = PACING;
export const LEVELS = P.levelsPerDepth * P.maxDepth;
export const depthOf = (level: number) => Math.min(P.maxDepth, Math.ceil(level / P.levelsPerDepth));
const sig = (v: number, k: number) => { if (v <= 0) return 0; const m = 10 ** (Math.floor(Math.log10(v)) - k + 1); return Math.max(m, Math.round(v / m) * m); };
export const reqAt = (level: number) => sig(P.levelBase * P.levelGrowth ** (level - 1), P.sigFigs);

export interface LevelRow {
  level: number; depth: number; /** 1st to 5th level at its depth */ step: number;
  /** XP to fill this level's bar */ req: number; /** run XP when this level begins and ends */ start: number; end: number;
}
export const TABLE: LevelRow[] = (() => {
  const rows: LevelRow[] = [];
  let at = 0;
  for (let level = 1; level <= LEVELS; level++) {
    const depth = depthOf(level), step = level - (depth - 1) * P.levelsPerDepth, req = reqAt(level);
    rows.push({ level, depth, step, req, start: at, end: at + req });
    at += req;
  }
  return rows;
})();
/** The Trench's rows past level 30, built as they're reached. */
const DEEP: LevelRow[] = [];
/** Any level's row, in the table or past it in the Trench. */
export function rowAt(level: number): LevelRow {
  if (level <= LEVELS) return TABLE[Math.max(1, level) - 1];
  while (DEEP.length < level - LEVELS) {
    const prev = DEEP[DEEP.length - 1] ?? TABLE[LEVELS - 1], req = sig(prev.req * P.trench.growth, P.sigFigs);
    DEEP.push({ level: prev.level + 1, depth: P.maxDepth, step: prev.step + 1, req, start: prev.end, end: prev.end + req });
  }
  return DEEP[level - LEVELS - 1];
}
/** Levels past 30, and the fathoms the Trench readout shows for them. */
export const trenchOf = (level: number) => Math.max(0, level - LEVELS);
export const trenchFm = (level: number) => 5960 + P.trench.fm * trenchOf(level);
/** Last level at each depth: filling its bar adds a reel. */
export const isDigitLevel = (level: number) => level % P.levelsPerDepth === 0 && level < LEVELS;

export interface Progress { level: number; depth: number; xp: number }
export type LevelEvent =
  | { type: 'level'; level: number; depth: number }   // reached `level`, same depth
  | { type: 'digit'; level: number; depth: number }   // reached `level`, which opens `depth` and adds a reel
  | { type: 'trench'; level: number; depth: number }  // reached `level`, past 30 in the Trench
  | { type: 'max' };                                  // filled the last level's bar
/** At the cap: level 30's bar full (`cap` is Infinity with the Trench, so never). */
export const maxed = (p: Progress, cap = LEVELS) => p.level >= cap && p.xp >= rowAt(p.level).end;
/** The bar for the current level: EP earned into it and EP it needs. */
export function bar(p: Progress) {
  const row = rowAt(p.level);
  return { have: Math.min(row.req, Math.max(0, p.xp - row.start)), need: row.req };
}
/** Add EP. Returns the new progress and every level-up it caused, in order. A big roll can chain several. */
export function gain(p: Progress, ep: number, cap = LEVELS): { p: Progress; events: LevelEvent[] } {
  const wasMax = maxed(p, cap), q = { ...p, xp: p.xp + ep }, events: LevelEvent[] = [];
  while (q.level < cap && q.xp >= rowAt(q.level).end) {
    const digit = isDigitLevel(q.level);
    q.level++; q.depth = depthOf(q.level);
    events.push({ type: q.level > LEVELS ? 'trench' : digit ? 'digit' : 'level', level: q.level, depth: q.depth });
  }
  if (!wasMax && maxed(q, cap)) events.push({ type: 'max' });
  return { p: q, events };
}
/** Where the lead hangs for some XP while at `depth`: inside zone `depth`, sunk by progress through its levels. */
export function leadU(xp: number, depth: number, trench = false) {
  // in the Trench the lead drops to the floor of the chart (Challenger Deep, 5,960 fathoms) and settles
  // there level by level; the readout counts on past it (trenchFm)
  const top = TABLE[LEVELS - 1].end;
  if (trench && depth >= P.maxDepth && xp > top) {
    let k = 0, row = rowAt(LEVELS + 1);
    while (xp >= row.end && k < 400) { k++; row = rowAt(row.level + 1); }
    const f = k + Math.min(1, (xp - row.start) / row.req);
    return 7 - .02 * .9 ** f;
  }
  const first = TABLE[(depth - 1) * P.levelsPerDepth], last = TABLE[depth * P.levelsPerDepth - 1];
  const f = Math.min(1, Math.max(0, (xp - first.start) / (last.end - first.start)));
  return depth - 1 + f * .98;
}
