/* Per-roll hooks: bonus soundings, the pity meter, Fever, flotsam crates, tonics and the near miss.
   Pure: they read and change a DSave and draw from an injected rng, so the pacing bot plays them too.
   None of them changes the odds of a number: Luck draws more numbers and keeps the best, pity re-samples,
   and the near miss names an honest one-digit neighbour with its true EP. */
import { PACING } from './pacing';
import { luckOf } from './economy';
import { holdCap, lockLen } from './holds';
import { scoreAt } from './score';
import { TONIC_IDS, hullHas, type DSave, type TonicId } from './state';
import { perk } from './perks';
import { currentLuck } from './currents';

const P = PACING;
type Rng = () => number;

/* ---------- Bonus soundings ---------- */
/** Every how many rolls a bonus sounding comes, after the Lure. */
export const bonusEvery = (s: DSave) => Math.max(2, P.bonus.every - P.shop.lure.per * s.run.shop.lure - perk(s.meta, 'bonus') - (hullHas(s.meta, 'bonus8') ? P.hull.bonus : 0));
/** The next press is a bonus sounding. */
export const isBonus = (s: DSave) => s.run.bonusIn <= 0;

/* ---------- Pity ---------- */
/** Which roll since the last Epic+ the next press is (1 = straight after one). */
export const pityNext = (s: DSave) => s.run.pity + 1;
/** The roll that's guaranteed Epic+ (The Void brings it sooner). */
export const pityHard = (s: DSave) => P.pity.hard - perk(s.meta, 'pityHard');
/** Luck pity adds to the next press: +step a roll from roll `soft` on (Counting doubles the step). */
export const pityLuck = (s: DSave) => Math.max(0, pityNext(s) - P.pity.soft + 1) * P.pity.step * (1 + perk(s.meta, 'pitySoft'));
/** The next press is guaranteed Epic or better. */
export const pityForced = (s: DSave) => pityNext(s) >= pityHard(s);

/* ---------- Luck right now ---------- */
/** Luck for the next press: Sonar and picks, Lucky Brine and pity, doubled on a bonus sounding. */
export const luckNow = (s: DSave) => (luckOf(s) + currentLuck(s) + (s.run.tonics.brine > 0 ? P.tonics.brine.luck : 0) + pityLuck(s)) * (isBonus(s) ? P.bonus.luck : 1);
/** Salvage multiplier from hooks for the next press: bonus soundings and the Magnet. */
export const hookSalvage = (s: DSave) => (isBonus(s) ? P.bonus.salvage : 1) * (s.run.tonics.magnet > 0 ? P.tonics.magnet.salvage : 1);

/* ---------- After a roll ---------- */
export interface HookEvents {
  /** this roll was a bonus sounding, and the roll that ended pity's wait */ bonus: boolean; pityHit: boolean;
  /** Fever started or ended on this roll */ fever: 'start' | 'end' | null;
  /** a flotsam crate dropped */ crate: boolean;
  /** tonics that ran out */ ended: TonicId[];
}
/** Advance every counter after a roll of this tier. `dt` is the seconds since the last press. */
export function afterRoll(s: DSave, tier: number, o: { dt: number; rng: Rng }): HookEvents {
  const run = s.run, F = P.fever;
  const bonus = isBonus(s);
  run.bonusIn = bonus ? bonusEvery(s) - 1 : run.bonusIn - 1;
  const pityHit = tier >= P.pity.tier && run.pity > 0;
  run.pity = tier >= P.pity.tier ? 0 : Math.min(pityHard(s) - 1, run.pity + 1);
  const ended: TonicId[] = [];
  for (const id of TONIC_IDS) if (run.tonics[id] > 0 && --run.tonics[id] === 0) ended.push(id);
  // Fever: cool a roll's worth (and for any idle time), then add this roll's heat
  let fever: HookEvents['fever'] = null;
  const step = run.fever && tier < F.hot ? 0 : F.steps[tier];
  run.heat = Math.min(1, Math.max(0, run.heat - (run.fever ? F.burn * (1 - perk(s.meta, 'feverBurn')) : F.cool) - F.idle * Math.max(0, o.dt - F.grace) + step));
  if (!run.fever && run.heat >= F.start) { run.fever = true; fever = 'start'; }
  else if (run.fever && run.heat < F.end) { run.fever = false; run.heat = F.after; fever = 'end'; }
  const crate = o.rng() < P.flotsam.chance * (1 + perk(s.meta, 'crate')) && run.crates < P.flotsam.max;
  if (crate) run.crates++;
  return { bonus, pityHit, fever, crate, ended };
}

/* ---------- Flotsam crates ---------- */
export const CRATE_KINDS = ['salvage', 'nodules', 'hold', 'tonic'] as const;
export type CrateKind = typeof CRATE_KINDS[number];
export const CRATE_GLYPH: Record<CrateKind, string> = { salvage: '$', nodules: 'N', hold: 'H', tonic: 'T' };
export const TONIC_NAME: Record<TonicId, string> = { brine: 'Lucky Brine', tide: 'Quick Tide', magnet: 'Magnet' };
export const TONIC_WHAT: Record<TonicId, string> = { brine: `Luck +${P.tonics.brine.luck}`, tide: 'Turbo speed', magnet: `Salvage ×${P.tonics.magnet.salvage}` };
export interface Crate { reels: CrateKind[]; kind: CrateKind; k: number; amount: number; tonic: TonicId | null; text: string }
function drawKind(rng: Rng): CrateKind {
  const w = P.flotsam.weights, all = CRATE_KINDS.reduce((a, k) => a + w[k], 0);
  let x = rng() * all;
  for (const k of CRATE_KINDS) { x -= w[k]; if (x < 0) return k; }
  return 'salvage';
}
/** Open a waiting crate: spin its 3 reels and pay the kind that shows most (the first reel's on a tie). */
export function openCrate(s: DSave, rng: Rng): Crate | null {
  if (s.run.crates <= 0) return null;
  s.run.crates--;
  const reels = [drawKind(rng), drawKind(rng), drawKind(rng)];
  const k = Math.max(...reels.map(x => reels.filter(y => y === x).length));
  let kind = reels.find(x => reels.filter(y => y === x).length === k)!;
  const F = P.flotsam, i = k - 1;
  let amount = 0, tonic: TonicId | null = null, text = '';
  if (kind === 'hold' && s.run.holds >= holdCap(s)) kind = 'salvage';
  if (kind === 'salvage') { amount = Math.round(F.salvage[i] * (1 + F.perDepth * (s.run.depth - 1))); s.run.salvage += amount; text = `+${amount} Salvage`; }
  else if (kind === 'nodules') { amount = F.nodules[i]; s.meta.nodules += amount; text = `+${amount} Nodule${amount === 1 ? '' : 's'}`; }
  else if (kind === 'hold') { amount = Math.min(F.holds[i], holdCap(s) - s.run.holds); s.run.holds += amount; text = `+${amount} Hold charge${amount === 1 ? '' : 's'}`; }
  else {
    tonic = TONIC_IDS[Math.floor(rng() * TONIC_IDS.length)];
    amount = giveTonic(s, tonic, F.tonicLen[i]);
    text = `${TONIC_NAME[tonic]}: ${TONIC_WHAT[tonic]} for ${amount} rolls`;
  }
  const extra = perk(s.meta, 'crateNod');
  if (extra) { s.meta.nodules += extra; text += ` · +${extra} Nodule${extra === 1 ? '' : 's'}`; }
  return { reels, kind, k, amount, tonic, text };
}
/** Add a tonic for `len` × its usual rolls (On the Clock makes it longer). Returns the rolls added. */
export function giveTonic(s: DSave, id: TonicId, len = 1) {
  const n = Math.round(P.tonics[id].rolls * len * (1 + perk(s.meta, 'tonic')));
  s.run.tonics[id] += n;
  return n;
}

/* ---------- Near miss ---------- */
/** Every number one reel away from n: each digit position (the carry reel not counted) set to each other digit. */
export function neighbours(n: number, d: number) {
  const L = lockLen(d), str = String(n);
  if (str.length > L) return [];
  const s = str.padStart(L, '0'), out: { n: number; pat: string }[] = [];
  for (let i = 0; i < L; i++) for (let c = 0; c < 10; c++) {
    if (String(c) === s[i]) continue;
    out.push({ n: +(s.slice(0, i) + c + s.slice(i + 1)), pat: s.slice(0, i) + '_' + s.slice(i + 1) });
  }
  return out;
}
export interface Near { name: string; ep: number; n: number; pat: string }
/** The richest licensed Rare+ badge that a one-digit neighbour would pay and this roll didn't. */
export function nearMiss(n: number, d: number, licensed: (name: string) => boolean, have: Set<string>): Near | null {
  let best: Near | null = null;
  for (const x of neighbours(n, d)) {
    for (const b of scoreAt(x.n, d).paid) {
      if (b.tier < P.near.tier || have.has(b.name) || !licensed(b.name)) continue;
      if (!best || b.ep > best.ep) best = { name: b.name, ep: b.ep, n: x.n, pat: x.pat };
    }
  }
  return best;
}
