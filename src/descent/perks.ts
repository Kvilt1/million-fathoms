/* Lifetime collection engines: set perks, badge mastery and the Archive. Pure, and read from `meta`, so
   they survive a Resurface. Each system that a perk changes asks `perk(meta, kind)`. */
import { PACING, type PerkKind } from './pacing';
import { SETS, setDone } from '../game/sets';
import { hullHas, type Meta } from './state';

const P = PACING;
const cache = new WeakMap<object, { n: number; done: string[]; sums: Partial<Record<PerkKind, number>> }>();
/** Completed sets and the summed perks, recomputed only when the number of distinct finds changes. */
function perkState(meta: Meta) {
  const n = Object.keys(meta.badges).length, hit = cache.get(meta.badges);
  if (hit && hit.n === n) return hit;
  const done = SETS.filter(s => setDone(meta.badges, s) === s.members.length).map(s => s.name), sums: Partial<Record<PerkKind, number>> = {};
  for (const name of done) { const p = P.setPerks[name]; if (p) sums[p.kind] = (sums[p.kind] ?? 0) + p.v; }
  const v = { n, done, sums };
  cache.set(meta.badges, v);
  return v;
}
/** The summed value of every completed set's perk of this kind (0 if none). */
export const perk = (meta: Meta, kind: PerkKind) => (perkState(meta).sums[kind] ?? 0) * (hullHas(meta, 'perks2') ? P.hull.perks : 1);
/** Names of the completed sets. */
export const setsDone = (meta: Meta) => perkState(meta).done;
/** Members of The Casino, for its perk. */
export const CASINO = new Set(SETS.find(s => s.name === 'The Casino')!.members);

/** A badge's lifetime hits toward mastery: doubled by the Hull's Fast mastery. */
export const hitsOf = (meta: Meta, name: string) => (meta.badges[name] || 0) * (hullHas(meta, 'mastery2') ? P.hull.mastery : 1);
/** Mastery stars (0 to 4) for a lifetime hit count. */
export const stars = (hits: number) => P.mastery.at.filter(a => hits >= a).length;
/** The XP multiplier for a badge with this many lifetime hits. */
export const masteryMult = (hits: number) => { const k = stars(hits); return k ? P.mastery.mult[k - 1] : 1; };
/** Hits to the next star, or null at 4 stars. */
export const nextStar = (hits: number) => P.mastery.at.find(a => hits < a) ?? null;

/** The Archive: 1% for every distinct badge ever found in Descent, up to 233%. */
export const archive = (meta: Meta) => Object.keys(meta.badges).length;
