/* Contracts: three short goals at once ("Find 3 Palindromes", "2 Epic+ rolls within 10", "Earn 50,000 XP
   in Fever"). Each pays Nodules, a Hold charge or a tonic. A finished one is replaced a few rolls later, so
   one is always nearly done; a reroll costs Salvage. Pure: rolls come from an injected rng, and the
   caller passes the XP a typical roll pays (settle.ts owns that). */
import { PACING } from './pacing';
import { BADGES_AT, sizeAt } from './score';
import { TONIC_IDS, type Contract, type DSave, type Reward } from './state';
import { holdCap } from './holds';
import { giveTonic, TONIC_NAME } from './hooks';
import { salvageMult } from './economy';
import { TIERS, fmt } from '../game/score';

const P = PACING, C = P.contracts;
type Rng = () => number;
/** Salvage a typical roll pays now: a median roll's 1, times Nets, perks and run stats. */
const salvagePerRoll = (s: DSave) => salvageMult(s);
const sig2 = (v: number) => { if (v < 100) return Math.max(1, Math.round(v)); const k = 10 ** (Math.floor(Math.log10(v)) - 1); return Math.round(v / k) * k; };

function reward(s: DSave, rng: Rng): Reward {
  const x = rng();
  if (x < .5) return { t: 'nodules', v: C.nodules[0] + Math.floor(rng() * (C.nodules[1] - C.nodules[0] + 1)) };
  if (x < .7 && s.run.holds < holdCap(s)) return { t: 'hold' };
  return { t: 'tonic', id: TONIC_IDS[Math.floor(rng() * TONIC_IDS.length)] };
}

/** A new contract for this dive's depth, of a kind the others aren't. */
export function newContract(s: DSave, rng: Rng, typicalXp: number): Contract {
  const d = s.run.depth, size = sizeAt(d), taken = new Set(s.run.contracts.map(c => c.kind)), names = new Set(s.run.contracts.map(c => c.name));
  const id = ++s.run.cseq, rw = reward(s, rng);
  const unfound = BADGES_AT[d - 1].filter(b => b.count / size >= 1 / 200 && !s.meta.badges[b.name]);
  const kinds: Contract['kind'][] = ['find', 'find', 'tier', 'xp', 'salvage'];
  if (s.run.rolls >= C.feverAfter) kinds.push('fever');
  if (unfound.length >= 2) kinds.push('fresh');
  const open = kinds.filter(k => k === 'find' ? true : !taken.has(k)), kind = open[Math.floor(rng() * open.length)];
  if (kind === 'find') {
    const pool = BADGES_AT[d - 1].filter(b => b.count / size >= 1 / 40 && b.count / size <= 1 / 3 && !names.has(b.name));
    const b = pool.length ? pool[Math.floor(rng() * pool.length)] : BADGES_AT[d - 1].filter(x => x.count > 0).sort((a, z) => z.count - a.count)[0];
    return { id, kind, name: b.name, need: Math.max(1, Math.min(C.maxFind, Math.round(C.rolls * b.count / size))), have: 0, reward: rw };
  }
  if (kind === 'tier') {
    const o = rng() < .5 ? { tier: 4, need: 3, within: 20 } : { tier: 5, need: 2, within: 30 };
    return { id, kind, ...o, have: 0, recent: [], reward: rw };
  }
  if (kind === 'xp') return { id, kind, need: sig2(typicalXp * C.xpRolls), have: 0, reward: rw };
  if (kind === 'fever') return { id, kind, need: sig2(typicalXp * C.feverRolls), have: 0, reward: rw };
  if (kind === 'fresh') return { id, kind, need: 1, have: 0, reward: rw };
  return { id, kind: 'salvage', need: sig2(C.salvageRolls * salvagePerRoll(s)), have: 0, reward: rw };
}

/** What a contract asks, in words. */
export function contractText(c: Contract) {
  switch (c.kind) {
    case 'find': return `Find ${c.need} × ${c.name}`;
    case 'tier': return `${c.need} ${TIERS[c.tier!].name}+ rolls within ${c.within}`;
    case 'xp': return `Earn ${fmt(c.need)} XP`;
    case 'fever': return `Earn ${fmt(c.need)} XP in Fever`;
    case 'fresh': return `Find a badge you've never found`;
    case 'salvage': return `Earn ${fmt(c.need)} Salvage`;
  }
}
/** A short label for the HUD. */
export const contractShort = (c: Contract) => c.kind === 'find' ? c.name! : c.kind === 'tier' ? `${TIERS[c.tier!].name}+` : c.kind === 'fever' ? 'Fever XP' : c.kind === 'fresh' ? 'new badge' : c.kind;
export function rewardText(r: Reward) {
  return r.t === 'nodules' ? `+${r.v} Nodules` : r.t === 'hold' ? '+1 Hold charge' : `${TONIC_NAME[r.id]} for ${Math.round(P.tonics[r.id].rolls * C.tonic)} rolls`;
}
function pay(s: DSave, r: Reward) {
  if (r.t === 'nodules') s.meta.nodules += r.v;
  else if (r.t === 'hold') s.run.holds = Math.min(holdCap(s), s.run.holds + 1);
  else giveTonic(s, r.id, C.tonic);
}

/** Fill empty slots whose wait is over. Call before a roll settles and when a dive starts. */
export function fillContracts(s: DSave, rng: Rng, typicalXp: number) {
  const r = s.run;
  while (r.contracts.length + r.cwait.length < C.slots) r.cwait.push(0);
  for (let i = r.cwait.length - 1; i >= 0; i--) if (r.cwait[i] <= 0) { r.cwait.splice(i, 1); r.contracts.push(newContract(s, rng, typicalXp)); }
}
export interface RollFacts { tier: number; earned: string[]; fresh: number; xp: number; salvage: number; fever: boolean; roll: number }
/** Count a roll toward every contract; pay and remove the finished ones, and start their replacements' waits. */
export function progressContracts(s: DSave, f: RollFacts): Contract[] {
  const r = s.run, done: Contract[] = [];
  r.cwait = r.cwait.map(w => w - 1);
  for (const c of r.contracts) {
    if (c.kind === 'find') c.have += f.earned.includes(c.name!) ? 1 : 0;
    else if (c.kind === 'tier') { c.recent = [...(c.recent ?? []), ...(f.tier >= c.tier! ? [f.roll] : [])].filter(n => n > f.roll - c.within!); c.have = c.recent.length; }
    else if (c.kind === 'xp') c.have += f.xp;
    else if (c.kind === 'fever') c.have += f.fever ? f.xp : 0;
    else if (c.kind === 'fresh') c.have += f.fresh;
    else c.have += f.salvage;
    if (c.have >= c.need) { c.have = c.need; done.push(c); }
  }
  for (const c of done) { pay(s, c.reward); r.contracts = r.contracts.filter(x => x !== c); r.cwait.push(C.delay); }
  return done;
}
/** Swap a contract for a new one, for Salvage. */
export function rerollContract(s: DSave, id: number, rng: Rng, typicalXp: number) {
  const i = s.run.contracts.findIndex(c => c.id === id);
  if (i < 0 || s.run.salvage + 1e-9 < C.reroll) return false;
  s.run.salvage -= C.reroll;
  const [old] = s.run.contracts.splice(i, 1);
  const next = newContract(s, rng, typicalXp);
  s.run.contracts.splice(i, 0, next.kind === old.kind && next.name === old.name ? newContract(s, rng, typicalXp) : next);
  return true;
}
