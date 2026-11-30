/* Every roll timing in one place. Times are in milliseconds. Tune here; nothing else hard-codes them. */
import type { Speed } from './save';

/** Instant is never chosen from the menu; a hidden tab uses it so rolls don't wait on animations.
    Turbo is Descent's third speed, unlocked by the Winch. Classic only uses Normal and Fast. */
export type DSpeed = Speed | 'turbo';
export type RunSpeed = DSpeed | 'instant';

/** Reels: how long they spin and the gap between reels stopping. */
export const REELS: Record<RunSpeed, { spin: number; stagger: number }> = {
  show: { spin: 620, stagger: 150 },
  fast: { spin: 170, stagger: 34 },
  turbo: { spin: 110, stagger: 20 },
  instant: { spin: 0, stagger: 0 },
};
/** Suspense on the last reel at Show speed, by the roll's final tier (Trash to Mythic). */
export const TENSE = [0, 0, 0, 0, 500, 1300, 2200];

/** The score reveal, one badge at a time after the reels stop. Instant has no reveal.
    badge:     how long each badge stays up
    extra:     added for rarer badges, by badge rarity (Common, Uncommon, Rare, Epic, Anomaly, Mythic)
    count:     how long the EP total takes to count up to include each badge
    outranked: the closing line listing outranked badges (no EP)
    lead:      pause after the reels stop, before the first badge */
export const REVEAL: Record<'show' | 'fast', { badge: number; extra: number[]; count: number; outranked: number; lead: number }> = {
  show: { badge: 1000, extra: [0, 0, 300, 500, 800, 1200], count: 420, outranked: 1300, lead: 250 },
  fast: { badge: 50, extra: [0, 0, 10, 20, 30, 40], count: 40, outranked: 100, lead: 0 },
};
export const badgeMs = (speed: 'show' | 'fast', tier: number) => REVEAL[speed].badge + REVEAL[speed].extra[tier];
/** Descent's reveal, by badge rarity (Common, Uncommon, Rare, Epic, Anomaly, Mythic). Most paid badges are
    Common, so they flash by and the full hold is kept for the badges that earn it. Classic keeps REVEAL.
    hold:  how long each badge stays up
    count: how long the EP total takes to count up to include it */
export const DREVEAL: Record<DSpeed, { hold: number[]; count: number[] }> = {
  show: { hold: [150, 1000, 1300, 1500, 1800, 2200], count: [120, 420, 420, 420, 420, 420] },
  fast: { hold: [30, 50, 60, 70, 80, 90], count: [25, 40, 40, 40, 40, 40] },
  /** Turbo: hold[0] is the whole cascade of Common badges, shared between them */
  turbo: { hold: [80, 40, 45, 50, 60, 70], count: [10, 30, 30, 30, 30, 30] },
};
export const descentBadgeMs = (speed: DSpeed, tier: number) => DREVEAL[speed].hold[tier];
/** A Descent badge's hold: its rarity's hold scaled by the Winch factor; Turbo shares one cascade between
    all the roll's Common badges. */
export function dHold(speed: DSpeed, tier: number, winch = 1, commons = 1) {
  const h = DREVEAL[speed].hold[tier] * winch;
  return speed === 'turbo' && tier === 0 ? h / Math.max(1, commons) : h;
}
export const dCount = (speed: DSpeed, tier: number, winch = 1) => DREVEAL[speed].count[tier] * winch;

/** Descent, after the reveal: the roll's EP climbs into the level bar, then each level-up plays in turn.
    climb:  the "+EP" label rising from the counter into the bar
    fill:   the bar filling (CSS transition)
    level:  a level-up moment
    digit:  a digit-up moment: the new reel slides in and the zone name flashes
    enter:  how long the new reel takes to slide in (CSS animation)
    tick:   each module firing after the badges: MULT ticks up and the module lights
    mull:   the Mulligan window once the reels stop, shown only while you hold a Mulligan */
export const DESCENT: Record<DSpeed, { climb: number; fill: number; level: number; digit: number; enter: number; tick: number; mull: number }> = {
  show: { climb: 600, fill: 650, level: 900, digit: 1900, enter: 800, tick: 380, mull: 1300 },
  fast: { climb: 160, fill: 180, level: 380, digit: 1000, enter: 450, tick: 120, mull: 800 },
  turbo: { climb: 90, fill: 110, level: 240, digit: 700, enter: 320, tick: 60, mull: 550 },
};
/** The reveal's fixed parts (lead pause, closing outranked line) for each Descent speed. */
export const dReveal = (speed: DSpeed) => REVEAL[speed === 'show' ? 'show' : 'fast'];
/** A player's pause between one roll ending and the next press, for the pacing bot. */
export const PRESS_GAP = 400;
/** A player's time to read and take a level-up pick, for the pacing bot. */
export const PICK_GAP = 4000;
/** How long a Descent roll takes from press to the next press, for the pacing bot: spin, suspense, reveal,
    the outranked line, the climb into the level bar and each level-up moment, plus the press gap. */
/** A flotsam crate's 3-reel slot: how long the first reel spins, and how much later each next one stops. */
export const CRATE = { spin: 700, stagger: 380 };
/** The Auto-sounder: a roll starts every `every` ms (every `fast` ms with the faster auto from the Hull),
    or `gap` ms after the last one ends if that's later. */
export const AUTO = { every: 3000, fast: 1500, gap: 250 };

export function descentRollMs(o: { speed: DSpeed; reels: number; tier: number; badges: number[]; outranked: boolean; events: string[]; winch: number; fires?: number; picks?: number; mullWindows?: number; mullsUsed?: number }) {
  const sp = o.speed, reel = REELS[sp], R = dReveal(sp), T = DESCENT[sp];
  const commons = o.badges.filter(t => t === 0).length, spin = reel.spin + reel.stagger * Math.max(0, o.reels - 1);
  let ms = spin * (1 + (o.mullsUsed ?? 0)) + (o.mullWindows ?? 0) * T.mull + (sp === 'show' ? TENSE[o.tier] : 0) + R.lead;
  for (const t of o.badges) ms += dHold(sp, t, o.winch, commons);
  if (o.outranked) ms += R.outranked;
  ms += (o.fires ?? 0) * T.tick * o.winch + T.climb;
  for (const e of o.events) ms += T.fill + (e === 'level' ? T.level : T.digit);
  return ms + PRESS_GAP + (o.picks ?? 0) * PICK_GAP;
}
