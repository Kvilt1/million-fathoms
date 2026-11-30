/* Time away. With the Hull's offline sounding, the Auto-sounder keeps rolling while you're gone, at half its
   pace and for up to 8 hours, through the same sounding and settle steps as a live roll (no holds or
   Mulligans; picks and crates wait for you). After 4 hours away, slack water doubles the XP of your next
   100 rolls, Hull or not: coming back always pays, and leaving never costs anything. Pure. */
import { PACING } from './pacing';
import { AUTO } from '../game/timing';
import { chooseNumber, type Dice } from './sounding';
import { settleRoll } from './settle';
import { hullHas, diveAt, type DSave } from './state';

const P = PACING;
/** Seconds between Auto-sounder rolls. */
export const autoEvery = (s: DSave) => (hullHas(s.meta, 'auto2') ? AUTO.fast : AUTO.every) / 1000;
/** Rolls the Auto-sounder makes while you're away this long. */
export function awayRolls(s: DSave, seconds: number) {
  if (!hullHas(s.meta, 'offline') || seconds < P.offline.minS) return 0;
  return Math.floor(Math.min(seconds, P.offline.capH * 3600) / autoEvery(s) * P.offline.eff);
}
/** Slack-water rolls for this long away. */
export const slackFor = (seconds: number) => seconds >= P.slack.awayH * 3600 ? P.slack.rolls : 0;

/** What happened while you were away, for the Logbook. */
export interface Logbook {
  seconds: number; rolls: number; xp: number; salvage: number; nodules: number;
  levels: [number, number]; best: { n: number; d: number; total: number; tier: number } | null;
  fresh: string[]; picks: number; crates: number; slack: number;
}
/** Play the rolls missed while away, then start slack water. Null when nothing happened. */
export function away(s: DSave, seconds: number, dice: Dice): Logbook | null {
  const n = awayRolls(s, seconds), slack = slackFor(seconds);
  if (!n && !slack) return null;
  const lb: Logbook = { seconds, rolls: n, xp: 0, salvage: 0, nodules: 0, levels: [s.run.level, s.run.level], best: null, fresh: [], picks: 0, crates: s.run.crates, slack: 0 };
  const dt = autoEvery(s);
  for (let i = 0; i < n; i++) {
    const snd = chooseNumber(s, diveAt(s), dice), b = settleRoll(s, snd.r, { dt, rng: dice.rng });
    lb.xp += b.xp; lb.salvage += b.salvage; lb.nodules += b.nodules; lb.picks += b.picks;
    for (const f of b.fresh) lb.fresh.push(f);
    if (!lb.best || b.r.total > lb.best.total) lb.best = { n: b.r.n, d: b.r.d, total: b.r.total, tier: b.r.tier };
  }
  lb.levels[1] = s.run.level; lb.crates = s.run.crates - lb.crates;
  if (slack > s.meta.slack) { lb.slack = slack; s.meta.slack = slack; }
  return lb;
}
