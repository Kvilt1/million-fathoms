/* Expeditions: a run of its own, started with a charter, that pauses the dive without touching it. It
   starts at depth 1 with every badge licensed and plain EP (no modules). Oxygen counts rolls; each
   checkpoint needs a quota of EP, growing ×1.6, and clearing it adds a reel (up to 6), refills some oxygen
   and pays Scrip for the gear shop that opens before the next one. Every third checkpoint is a boss: the
   Kraken eats the checkpoint's best roll, Crush Depth pays nothing for Trash and Common rolls; a Harpoon
   cancels the next boss. Running out of oxygen ends it, and every checkpoint cleared pays Pressure and
   Nodules. Pure: reads and changes a DSave, with randomness passed in. */
import { PACING } from './pacing';
import { STATS, scoreAt, sizeAt, type DResult } from './score';
import { GEAR_IDS, type DSave, type Expedition, type ExpEnd, type GearId } from './state';

const X = PACING.expedition;
type Rng = () => number;
export type Boss = 'kraken' | 'crush';
export const BOSS: Record<Boss, { name: string; what: string }> = {
  kraken: { name: 'the Kraken', what: 'eats the best roll of the checkpoint' },
  crush: { name: 'Crush Depth', what: 'Trash and Common rolls pay nothing' },
};

const sig2 = (v: number) => { const m = 10 ** (Math.floor(Math.log10(v)) - 1); return Math.round(v / m) * m; };
/** EP checkpoint `cp` needs at `depth` reels. */
export const quotaOf = (cp: number, depth: number) => sig2(X.quota * STATS[depth - 1].median * X.growth ** (cp - 1));
/** The boss of checkpoint `cp`, if any: every third, Kraken first, then Crush Depth, alternating. */
export const bossOf = (cp: number): Boss | null => cp % X.boss ? null : (cp / X.boss) % 2 === 1 ? 'kraken' : 'crush';
/** This checkpoint's boss, unless a Harpoon is loaded. */
export const activeBoss = (e: Expedition) => e.gear.harpoon > 0 ? null : bossOf(e.cp);
export const freshExp = (): Expedition => ({ cp: 1, depth: 1, o2: X.oxygen, ep: 0, top: 0, scrip: 0, gear: { tank: 0, lens: 0, sonar: 0, harpoon: 0 }, shop: false, rolls: 0 });

/** Start one, spending a charter. False if one is under way or there's no charter. */
export function startExp(s: DSave) {
  const m = s.meta;
  if (m.exp || m.charters < 1) return false;
  m.charters--; m.exp = freshExp();
  return true;
}
/** The checkpoint's EP so far as it counts: the Kraken takes the best roll. */
export const progressOf = (e: Expedition) => activeBoss(e) === 'kraken' ? e.ep - e.top : e.ep;
/** What a roll pays: EP × the nets, or nothing for Trash and Common under Crush Depth. */
export const payOf = (e: Expedition, r: DResult) => activeBoss(e) === 'crush' && r.tier <= 1 ? 0 : Math.round(r.total * (1 + X.gear.lens.v * e.gear.lens));
export const luckOfExp = (e: Expedition) => 1 + X.gear.sonar.v * e.gear.sonar;

/** The next number: best of floor(Luck) draws, plus one more with chance Luck's fraction. */
export function drawExp(e: Expedition, rng: Rng) {
  const L = luckOfExp(e), k = Math.floor(L) + (rng() < L - Math.floor(L) ? 1 : 0), size = sizeAt(e.depth);
  let best: DResult | null = null;
  for (let i = 0; i < Math.max(1, k); i++) {
    const r = scoreAt(Math.floor(rng() * size), e.depth);
    if (!best || r.total > best.total) best = r;
  }
  return best!;
}

export interface ExpStep { pay: number; cleared: boolean; boss: Boss | null; scrip: number; end: ExpEnd | null }
/** Record a roll: oxygen down, EP in. Clearing the quota opens the shop; running out of air ends it. */
export function recordExp(s: DSave, r: DResult): ExpStep | null {
  const e = s.meta.exp;
  if (!e || e.shop || e.o2 <= 0) return null;
  const boss = activeBoss(e), pay = payOf(e, r);
  e.o2--; e.rolls++; e.ep += pay; e.top = Math.max(e.top, pay);
  if (progressOf(e) >= quotaOf(e.cp, e.depth)) {
    const scrip = X.scrip + Math.floor(e.o2 / X.perO2);
    if (bossOf(e.cp) && e.gear.harpoon > 0) e.gear.harpoon--;
    e.cp++; e.depth = Math.min(6, e.depth + 1); e.o2 += X.refill; e.scrip += scrip; e.ep = 0; e.top = 0; e.shop = true;
    return { pay, cleared: true, boss, scrip, end: null };
  }
  return { pay, cleared: false, boss, scrip: 0, end: e.o2 <= 0 ? endExp(s) : null };
}
/** Checkpoints cleared so far. */
export const clearedOf = (e: Expedition) => e.cp - 1;
/** End it (out of air, or surfacing early): pay for every checkpoint cleared. */
export function endExp(s: DSave): ExpEnd | null {
  const m = s.meta, e = m.exp;
  if (!e) return null;
  const cleared = clearedOf(e), end: ExpEnd = { cleared, depth: e.depth, pressure: cleared * X.pressure, nodules: cleared * X.nodules, rolls: e.rolls };
  m.pressure += end.pressure; m.pressureEarned += end.pressure; m.nodules += end.nodules;
  m.expBest = Math.max(m.expBest, cleared); m.exps++; m.expLast = end; m.exp = null;
  return end;
}

/** Gear: price grows with each one bought. The Harpoon holds one at a time. */
export const gearCost = (e: Expedition, id: GearId) => Math.round(X.gear[id].cost * X.priceGrowth ** e.gear[id]);
export function gearState(e: Expedition, id: GearId): 'ok' | 'poor' | 'full' {
  if (id === 'harpoon' && e.gear.harpoon > 0) return 'full';
  return e.scrip >= gearCost(e, id) ? 'ok' : 'poor';
}
export function buyGear(s: DSave, id: GearId) {
  const e = s.meta.exp;
  if (!e || !e.shop || !GEAR_IDS.includes(id) || gearState(e, id) !== 'ok') return false;
  e.scrip -= gearCost(e, id); e.gear[id]++;
  if (id === 'tank') e.o2 += X.gear.tank.v;
  return true;
}
/** Leave the shop for the next checkpoint. */
export function leaveShop(s: DSave) {
  const e = s.meta.exp;
  if (!e || !e.shop) return false;
  e.shop = false;
  return true;
}
