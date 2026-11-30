/* Modules, Descent's jokers. Each one reads the settled roll and fires: a +mult, a ×mult, or extra base EP.
   Badge-keyed modules count only licensed badges, so licences and modules build on each other; the rest
   read the number itself (its sevens, its digits, its tier). Pure: no DOM, no randomness. */
import { PACING } from './pacing';
import { SETS } from '../game/sets';
import type { DResult } from './score';
import type { Badge } from '../game/score';

const M = PACING.mods;
export const MOD_IDS = ['luckyCharm', 'hotHand', 'reunion', 'echo', 'collector', 'highRoller', 'zeroPoint', 'prime', 'mirror', 'meme', 'ascender', 'penny', 'ballast'] as const;
export type ModId = typeof MOD_IDS[number];
export const isModId = (v: unknown): v is ModId => typeof v === 'string' && (MOD_IDS as readonly string[]).includes(v);

/** One module firing: a +mult, a ×mult, or extra EP added to the paid base before MULT. */
export interface Fire { src: string; id: ModId; kind: 'add' | 'mul' | 'base'; v: number; note: string }
export interface ModCtx {
  r: DResult;
  /** licensed badges this roll earned, paid or outranked */ earned: Badge[]; paid: Badge[]; outranked: Badge[];
  /** Hot Hand's streak after this roll, and distinct badges found this dive */ streak: number; found: number;
}
export interface ModDef { id: ModId; name: string; rare: boolean; text: string; fire: (c: ModCtx) => Omit<Fire, 'src' | 'id'> | null }

const MIRROR = new Set(['Palindrome', 'Pocket Mirror', 'Mirror Bookends', 'Strobogrammatic']);
const MEME = new Set(SETS.find(s => s.name === 'Meme Culture')!.members);
const x = (v: number) => `×${+v.toFixed(2)}`, plus = (v: number) => `+${+v.toFixed(2)}`;

export const MODULES: ModDef[] = [
  { id: 'luckyCharm', name: 'Lucky Charm', rare: true, text: `×${M.luckyCharm} MULT for every 7 on the reels`,
    fire: c => { const k = [...String(c.r.n)].filter(d => d === '7').length; return k ? { kind: 'mul', v: M.luckyCharm ** k, note: `${k} × 7` } : null; } },
  { id: 'hotHand', name: 'Hot Hand', rare: false, text: `+${M.hotHand} MULT per roll in a row at Uncommon or better; a Common roll resets it`,
    fire: c => c.streak ? { kind: 'add', v: M.hotHand * c.streak, note: `${c.streak} in a row` } : null },
  { id: 'reunion', name: 'Family Reunion', rare: false, text: `Licensed badges outranked in their family pay ${M.reunion * 100}% of their EP`,
    fire: c => { const v = Math.round(c.outranked.reduce((a, b) => a + b.ep, 0) * M.reunion); return v ? { kind: 'base', v, note: `${c.outranked.length} outranked` } : null; } },
  { id: 'echo', name: 'Echo Chamber', rare: true, text: 'The top licensed badge pays twice',
    fire: c => { const top = c.paid.reduce<Badge | null>((a, b) => !a || b.ep > a.ep ? b : a, null); return top ? { kind: 'base', v: top.ep, note: top.name } : null; } },
  { id: 'collector', name: 'Collector', rare: false, text: `+${M.collector * 100}% MULT per distinct badge found this dive`,
    fire: c => c.found ? { kind: 'add', v: M.collector * c.found, note: `${c.found} found` } : null },
  { id: 'highRoller', name: 'High Roller', rare: true, text: `×${M.highRollerLow} MULT, but Epic rolls and up pay ×${M.highRollerHigh}`,
    fire: c => c.r.tier >= M.highRollerTier ? { kind: 'mul', v: M.highRollerHigh, note: 'Epic+' } : { kind: 'mul', v: M.highRollerLow, note: 'below Epic' } },
  { id: 'zeroPoint', name: 'Zero Point', rare: false, text: `+${M.zeroPoint} MULT per licensed Void Depth badge (Clean, Century, Deep Void...)`,
    fire: c => { const k = c.earned.filter(b => b.family === 'Void Depth').length; return k ? { kind: 'add', v: M.zeroPoint * k, note: `${k} void` } : null; } },
  { id: 'prime', name: 'Prime Directive', rare: true, text: `×${M.prime} MULT on a prime number`,
    fire: c => c.r.earned.some(b => b.name === 'Prime Number') ? { kind: 'mul', v: M.prime, note: 'prime' } : null },
  { id: 'mirror', name: 'Mirror Mind', rare: true, text: `×${M.mirror} MULT on a licensed Palindrome or mirror badge`,
    fire: c => { const b = c.earned.find(e => MIRROR.has(e.name)); return b ? { kind: 'mul', v: M.mirror, note: b.name } : null; } },
  { id: 'meme', name: 'Meme Lord', rare: true, text: `×${M.meme} MULT on a licensed Meme Culture badge`,
    fire: c => { const b = c.earned.find(e => MEME.has(e.name)); return b ? { kind: 'mul', v: M.meme, note: b.name } : null; } },
  { id: 'ascender', name: 'Ascender', rare: false, text: `+${M.ascender} MULT per reel that stops higher than the one before`,
    fire: c => { const s = String(c.r.n); let k = 0; for (let i = 1; i < s.length; i++) if (s[i] > s[i - 1]) k++; return k ? { kind: 'add', v: M.ascender * k, note: `${k} up` } : null; } },
  { id: 'penny', name: 'Penny Pincher', rare: false, text: `+${M.penny} MULT per licensed Common badge that pays`,
    fire: c => { const k = c.paid.filter(b => b.tier === 0).length; return k ? { kind: 'add', v: M.penny * k, note: `${k} common` } : null; } },
  { id: 'ballast', name: 'Ballast', rare: false, text: `×${M.ballast} MULT on Trash and Common rolls`,
    fire: c => c.r.tier <= M.ballastTier ? { kind: 'mul', v: M.ballast, note: 'steady' } : null },
];
export const MOD: Record<ModId, ModDef> = Object.fromEntries(MODULES.map(m => [m.id, m])) as Record<ModId, ModDef>;

/** Fire every slotted module, in slot order. */
export function fireAll(ids: ModId[], c: ModCtx): Fire[] {
  const out: Fire[] = [];
  for (const id of ids) { const f = MOD[id].fire(c); if (f) out.push({ ...f, src: MOD[id].name, id }); }
  return out;
}
export const fireText = (f: Pick<Fire, 'kind' | 'v'>) => f.kind === 'mul' ? x(f.v) : f.kind === 'add' ? plus(f.v) : `+${Math.round(f.v).toLocaleString('en-US')} EP`;
