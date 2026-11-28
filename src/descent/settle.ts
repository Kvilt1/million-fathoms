/* Settling a Descent roll: everything it pays and changes, in one pure step. The game settles a roll, then
   animates the breakdown; the pacing bot and the tests call the same function.
   EP is the frozen, truthful score: it sets the tier, the percentile and the Salvage. XP is what the
   player builds: XP = EP × MULT, where MULT = (1 + every +mult) × every ×mult. */
import { gain, type LevelEvent, type Progress } from './levels';
import { salvageBase, salvageMult } from './economy';
import { PACING } from './pacing';
import { SETS, setDone, completeSets, type BadgeSet } from '../game/sets';
import type { DResult } from './score';
import type { DSave } from './state';

const P = PACING;
/** One part of MULT: an addition to the 1 + Σ part, or a factor. */
export interface Term { src: string; kind: 'add' | 'mul'; v: number }
export const multOf = (terms: Term[]) => terms.reduce((m, t) => t.kind === 'mul' ? m * t.v : m, 1 + terms.reduce((a, t) => t.kind === 'add' ? a + t.v : a, 0));

export interface Breakdown {
  r: DResult;
  /** the EP that pays XP, and the MULT parts in the order they fire */ base: number; terms: Term[]; mult: number; xp: number;
  salvage: number;
  /** progress before the roll, and every level-up it caused */ before: Progress; events: LevelEvent[];
  fresh: Set<string>; best: boolean; doneSets: BadgeSet[];
}
export interface Env { /** seconds of play since the last press, capped */ dt: number }

/** MULT's parts for a roll, in the order the reveal shows them firing. */
export function termsFor(s: DSave): Term[] {
  const t: Term[] = [];
  if (s.run.shop.ballast) t.push({ src: 'Ballast Tanks', kind: 'add', v: P.shop.ballast.per * s.run.shop.ballast });
  if (s.meta.pressureEarned) t.push({ src: 'Pressure', kind: 'mul', v: 1 + P.pressureXp * s.meta.pressureEarned });
  return t;
}

/** Settle roll r into save s (changed in place) and return what it paid. */
export function settleRoll(s: DSave, r: DResult, env: Env): Breakdown {
  const run = s.run, meta = s.meta;
  run.rolls++; meta.rolls++; meta.life += r.total; meta.tiers[r.tier]++;
  run.play += env.dt; meta.play += env.dt;
  const fresh = new Set<string>(), setsBefore = completeSets(meta.badges);
  for (const b of r.earned) { if (!meta.badges[b.name]) fresh.add(b.name); meta.badges[b.name] = (meta.badges[b.name] || 0) + 1; }
  const doneSets = SETS.filter(x => setDone(meta.badges, x) === x.members.length && !setsBefore.has(x.name));
  const k = String(r.d), had = !!meta.best[k], best = !had || r.total > meta.best[k].total;
  if (best) meta.best[k] = { n: r.n, total: r.total, tier: r.tier };
  meta.last = { n: r.n, d: r.d };

  const base = r.total, terms = termsFor(s), mult = multOf(terms), xp = Math.round(base * mult);
  const salvage = salvageBase(r.total, r.d) * salvageMult(s);
  run.salvage += salvage;
  const before: Progress = { level: run.level, depth: run.depth, xp: run.xp }, g = gain(before, xp);
  run.level = g.p.level; run.depth = g.p.depth; run.xp = g.p.xp;

  meta.log.unshift({ n: r.n, d: r.d, t: r.total, k: r.tier, f: fresh.size, x: xp });
  if (meta.log.length > 300) meta.log.length = 300;
  return { r, base, terms, mult, xp, salvage, before, events: g.events, fresh, best: best && had, doneSets };
}
