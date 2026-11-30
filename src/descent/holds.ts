/* Holds and Mulligans. A Hold charge locks any reels for one press: the locked digits stay and only the
   open reels roll, and one reel always stays open, so a hold never replays a number outright. At depth 6 the carry reel never holds, so a held roll there lands 0 to 999,999.
   A Mulligan throws a number back once the reels stop, before anything is paid. Pure. */
import { PACING } from './pacing';
import { hullHas, diveAt, type DSave } from './state';
import { perk } from './perks';

const P = PACING;
export const holdCap = (s: DSave) => P.holds.base + s.run.shop.clamp + perk(s.meta, 'holdCap') + (hullHas(s.meta, 'hold2') ? P.hull.holdCap : 0);
export const mullCap = (s: DSave) => P.mulligans.cap + perk(s.meta, 'reelMull');
/** Digits a lock covers: one per reel, the carry reel at depth 6 not counted. */
export const lockLen = (d: number) => d < 6 ? d : 6;
/** A reel's lock position (reels counted from the left, the carry first at depth 6), or -1 for the carry. */
export const lockPos = (d: number, reel: number) => d < 6 ? reel : reel - 1;
/** The reel index for a lock position. */
export const reelOf = (d: number, pos: number) => d < 6 ? pos : pos + 1;
/** Reels can be locked when the last roll was at this depth and a charge is held. */
export const canLock = (s: DSave) => !!s.meta.last && s.meta.last.d === diveAt(s) && s.run.holds > 0;
/** Lock or unlock a digit position. Returns false when nothing can be locked. */
export function toggleLock(s: DSave, pos: number) {
  if (!canLock(s) || pos < 0 || pos >= lockLen(diveAt(s))) return false;
  const l = s.run.lock;
  if (!l.includes(pos) && l.length + 1 >= lockLen(diveAt(s))) return false;
  s.run.lock = l.includes(pos) ? l.filter(p => p !== pos) : [...l, pos].sort((a, b) => a - b);
  return true;
}
/** The last number as a pattern for the next press: locked digits kept, open ones '_'. Null with no lock. */
export function pattern(s: DSave) {
  const last = s.meta.last, d = diveAt(s), L = lockLen(d);
  if (!s.run.lock.length || !last || last.d !== d) return null;
  const digits = String(last.n).padStart(L, '0').slice(-L).split('');
  return digits.map((c, i) => s.run.lock.includes(i) ? c : '_').join('');
}
/** Spend a charge on the lock, if one is set: returns the pattern to roll, and clears the lock. */
export function spendHold(s: DSave) {
  const p = s.run.holds > 0 ? pattern(s) : null;
  s.run.lock = [];
  if (p) s.run.holds--;
  return p;
}
/** A number from a pattern: each '_' a uniform digit. */
export const drawHeld = (p: string, rng: () => number) => +p.split('').map(c => c === '_' ? String(Math.floor(rng() * 10)) : c).join('');
/** Level-ups grant charges, up to the caps; with Emergency Services each new reel adds a Mulligan. */
export function grantCharges(s: DSave, levels: number, reels = 0) {
  s.run.holds = Math.min(holdCap(s), s.run.holds + P.holds.perLevel * levels * (hullHas(s.meta, 'hold2') ? P.hull.holdPer : 1));
  s.run.mulls = Math.min(mullCap(s), s.run.mulls + P.mulligans.perLevel * levels + perk(s.meta, 'reelMull') * reels);
}
