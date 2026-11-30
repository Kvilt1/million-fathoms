/* Currents: every eight minutes or so of play, one runs for about 90 seconds. It's announced with a sonar
   ping as the roll before it settles, so the next press is the first under it. Play time is the time
   between presses (capped), so leaving the game doesn't burn a current. Pure. */
import { PACING } from './pacing';
import { CURRENT_IDS, type CurrentId, type DSave } from './state';
import type { DResult } from './score';

const C = PACING.currents;
type Rng = () => number;
export interface CurrentDef { id: CurrentId; name: string; what: string; /** tier colour index for its tint and chip */ c: number }
export const CURRENTS: Record<CurrentId, CurrentDef> = {
  tide: { id: 'tide', name: 'Red Tide', what: `a roll with a 7 pays ×${C.tide} XP`, c: 3 },
  vent: { id: 'vent', name: 'Thermal Vent', what: `Turbo speed and ×${C.vent} Salvage`, c: 6 },
  whale: { id: 'whale', name: 'Whale Song', what: `a palindrome pays ×${C.whale} XP`, c: 2 },
  brine: { id: 'brine', name: 'Brine Pool', what: `Luck +${C.brine}`, c: 4 },
  blackout: { id: 'blackout', name: 'Blackout', what: `badges stay hidden until the reveal ends, for ×${C.blackout} XP`, c: 0 },
};
export const currentOf = (s: DSave) => s.run.current;
/** MULT terms a current adds to this roll. */
export function currentTerms(s: DSave, r: DResult) {
  const c = s.run.current, t: { src: string; kind: 'mul'; v: number }[] = [];
  if (c === 'tide' && String(r.n).includes('7')) t.push({ src: 'Red Tide', kind: 'mul', v: C.tide });
  if (c === 'whale' && r.earned.some(b => b.family === 'Palindrome')) t.push({ src: 'Whale Song', kind: 'mul', v: C.whale });
  if (c === 'blackout') t.push({ src: 'Blackout', kind: 'mul', v: C.blackout });
  return t;
}
export const currentSalvage = (s: DSave) => s.run.current === 'vent' ? C.vent : 1;
export const currentLuck = (s: DSave) => s.run.current === 'brine' ? C.brine : 0;
/** Seconds of play until the next current, jittered. */
export const nextIn = (rng: Rng) => Math.round(C.every * (1 - C.jitter + 2 * C.jitter * rng()));
/** After a roll that took `dt` seconds of play: run the current down, or count toward the next. */
export function tickCurrent(s: DSave, dt: number, rng: Rng): { start: CurrentId | null; end: CurrentId | null } {
  const r = s.run;
  if (r.current) {
    r.curLeft -= dt;
    if (r.curLeft > 0) return { start: null, end: null };
    const end = r.current; r.current = null; r.curLeft = 0; r.curIn = nextIn(rng);
    return { start: null, end };
  }
  r.curIn -= dt;
  if (r.curIn > 0) return { start: null, end: null };
  r.current = CURRENT_IDS[Math.floor(rng() * CURRENT_IDS.length)]; r.curLeft = C.dur; r.curIn = 0;
  return { start: r.current, end: null };
}
