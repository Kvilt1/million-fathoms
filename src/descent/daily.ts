/* The Daily Sounding: ten numbers at depth 6, the same for every player on a UTC date, with 3 Holds and no
   modules: every badge is licensed and the score is plain EP. It needs no network. Roll i of day N comes
   from its own seeded stream, so a hold (which keeps digits of the last roll and draws the rest from that
   stream) never shifts the numbers after it. Finishing the day pays a streak: Nodules every day, a rare
   module and a streak freeze every 7th day; a freeze covers one missed day. Pure. */
import { PACING } from './pacing';
import { lockLen } from './holds';
import { MODULES, type ModId } from './modules';
import { addModule, owned } from './picks';
import type { DSave, Daily } from './state';
import { fmt, type Result } from '../game/score';

const P = PACING.daily, DAY = 864e5;
/** The tier marks of the hist strip and the share line: the deeper the tier, the heavier the mark. */
export const TIER_MARK = '.:-=+#@';

const EPOCH = Date.UTC(+P.epoch.slice(0, 4), +P.epoch.slice(5, 7) - 1, +P.epoch.slice(8, 10));
/** The Daily Sounding's number for a moment: #1 is the epoch's UTC date. */
export const dayNo = (ms = Date.now()) => Math.floor((ms - EPOCH) / DAY) + 1;
/** The UTC date of a day number, as YYYY-MM-DD. */
export const dayDate = (no: number) => new Date(EPOCH + (no - 1) * DAY).toISOString().slice(0, 10);
/** Seconds until the next day's sounding (the next UTC midnight). */
export const untilNext = (ms = Date.now()) => Math.ceil((EPOCH + dayNo(ms) * DAY - ms) / 1000);

/** mulberry32: a small seeded generator, the same on every machine. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}
/** Roll i of day `no`, before any hold: 0 to 1,000,000. */
export const dailyBase = (no: number, i: number) => Math.floor(mulberry32(Math.imul(no, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b))() * 1000001);
/** Roll i of day `no` with a hold pattern ('_' open): the held digits stay and the open ones come from the
    roll's own number. */
export function dailyNumber(no: number, i: number, held: string | null) {
  const base = dailyBase(no, i);
  if (!held) return base;
  const digits = String(base % 1e6).padStart(lockLen(6), '0');
  return +held.split('').map((c, j) => c === '_' ? digits[j] : c).join('');
}

export const freshDaily = (): Daily => ({ no: 0, rolls: [], holds: 0, lock: [], streak: 0, last: 0, freezes: 0, best: 0, days: 0 });
/** Start today's page if the saved one is from another day. Streaks and freezes carry over. */
export function syncDay(s: DSave, today: number) {
  const d = s.meta.daily;
  if (d.no !== today) Object.assign(d, { no: today, rolls: [], holds: 0, lock: [] });
}
export const dailyDone = (s: DSave) => s.meta.daily.rolls.length >= P.rolls;
export const dailyTotal = (s: DSave) => s.meta.daily.rolls.reduce((a, r) => a + r.t, 0);
export const holdsLeft = (s: DSave) => P.holds - s.meta.daily.holds;

/** Lock or unlock a digit of the last daily roll for the next one. One digit always stays open. */
export function toggleDailyLock(s: DSave, pos: number) {
  const d = s.meta.daily, L = lockLen(6);
  if (!d.rolls.length || dailyDone(s) || holdsLeft(s) <= 0 || pos < 0 || pos >= L) return false;
  if (!d.lock.includes(pos) && d.lock.length + 1 >= L) return false;
  d.lock = d.lock.includes(pos) ? d.lock.filter(p => p !== pos) : [...d.lock, pos].sort((a, b) => a - b);
  return true;
}
/** The next daily number: spends a Hold if digits are locked. */
export function drawDaily(s: DSave) {
  const d = s.meta.daily, last = d.rolls[d.rolls.length - 1];
  let held: string | null = null;
  if (d.lock.length && last && holdsLeft(s) > 0) {
    const digits = String(last.n % 1e6).padStart(lockLen(6), '0');
    held = digits.split('').map((c, j) => d.lock.includes(j) ? c : '_').join('');
    d.holds++;
  }
  d.lock = [];
  return { n: dailyNumber(d.no, d.rolls.length, held), held };
}
export interface DailyReward { streak: number; nodules: number; module: ModId | null; freeze: boolean; kept: boolean }
/** Record a daily roll. The tenth finishes the day and pays its streak reward. */
export function recordDaily(s: DSave, r: Result, held: string | null, rng: () => number): DailyReward | null {
  const d = s.meta.daily;
  if (dailyDone(s)) return null;
  d.rolls.push({ n: r.n, t: r.total, k: r.tier, h: held ? held.split('').filter(c => c !== '_').length : 0 });
  if (!dailyDone(s)) return null;
  // the streak: yesterday continues it, a freeze covers each missed day, anything else starts over
  const gap = d.last ? d.no - d.last - 1 : -1, kept = gap > 0 && gap <= d.freezes;
  if (gap === 0 || kept) { d.streak++; if (kept) d.freezes -= gap; } else d.streak = 1;
  d.last = d.no; d.days++; d.best = Math.max(d.best, dailyTotal(s));
  const nodules = P.nodules + P.perDay * (Math.min(d.streak, P.week) - 1);
  s.meta.nodules += nodules;
  let module: ModId | null = null, freeze = false;
  if (d.streak % P.week === 0) {
    const pool = MODULES.filter(m => m.rare && !owned(s).includes(m.id));
    if (pool.length) { module = pool[Math.floor(rng() * pool.length)].id; addModule(s, module); }
    if (d.freezes < P.maxFreezes) { d.freezes++; freeze = true; }
  }
  return { streak: d.streak, nodules, module, freeze, kept };
}
/** The share line: Million Fathoms #142  .:=+#@=:.-  4,812,340 EP  2 holds */
export function shareLine(s: DSave) {
  const d = s.meta.daily, h = d.holds;
  return `Million Fathoms #${d.no}  ${d.rolls.map(r => TIER_MARK[r.k]).join('')}  ${fmt(dailyTotal(s))} EP  ${h} hold${h === 1 ? '' : 's'}`;
}
