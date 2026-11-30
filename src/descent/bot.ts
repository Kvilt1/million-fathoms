/* The pacing bot: plays Descent through the real rules (sounding, settle, the shop) with a seeded
   generator and a simple policy, and times every roll with the real reveal timings. It takes the first
   card of every pick, buys whatever is cheapest (an upgrade or the licence for the steadiest unlicensed
   badge) while it can afford it, spends Nodules on modules for free slots and then on slots, opens every
   flotsam crate, and always plays at the fastest unlocked speed. Given `dives`, it resurfaces once a level
   has taken PACING.bot.wall minutes (or at the cap) and the dive pays at least PACING.bot.minGain Pressure,
   and no less than the last one did, and spends Pressure on the Hull in PACING.bot.order. Pure, so it runs in tests, in
   `npm run sim:descent` and in the dev Level table. */
import { LEVELS } from './levels';
import { reelsAt } from './score';
import { freshSave, type DSave } from './state';
import { buyShop, shopCost, licenceCost, buyLicence, steadiestUnlicensed, speedOf, speedsOf, winchFactor } from './economy';
import { SHOP_IDS } from './state';
import { chooseNumber, seededDice } from './sounding';
import { settleRoll } from './settle';
import { takePick, fillOffers, buyModule, buySlot, modCost, slotCost, slotsOf, rigOpen } from './picks';
import { descentRollMs } from '../game/timing';
import { openCrate } from './hooks';
import { resurface, resurfaceGain, buyHull } from './prestige';
import { maxed } from './levels';
import { PACING } from './pacing';

export interface BotRun {
  /** minutes into play when each milestone was first reached */ at: Record<string, number>;
  /** minutes when each level was reached (index = level; level 1 is 0) */ levelAt: (number | null)[];
  rolls: number; minutes: number; save: DSave;
  /** share of rolls played in Fever, crates opened, longest wait for an Epic+ */ fever: number; crates: number; maxGap: number;
  /** each finished dive: minutes into play when it ended, its last level, and the Pressure it paid */ dives: { min: number; level: number; gain: number }[];
}
export interface BotOpts { seed: number; /** stop after this much play */ minutes: number; /** or on reaching this level */ untilLevel?: number; /** resurface up to this many times */ dives?: number }

export function runBot(o: BotOpts): BotRun {
  const s = freshSave(), dice = seededDice(o.seed), at: Record<string, number> = {};
  const levelAt: (number | null)[] = new Array(LEVELS + 1).fill(null); levelAt[1] = 0;
  let ms = 0, dt = 0, fever = 0, crates = 0, gap = 0, maxGap = 0, levelMs = 0;
  const dives: BotRun['dives'] = [];
  const mark = (k: string) => { if (at[k] === undefined) at[k] = ms / 60000; };
  s.opts.speed = 'turbo';
  while (ms < o.minutes * 60000) {
    for (;;) {
      const id = SHOP_IDS.slice().sort((a, b) => shopCost(a, s.run.shop[a]) - shopCost(b, s.run.shop[b]))[0], lic = steadiestUnlicensed(s);
      const sc = shopCost(id, s.run.shop[id]), lc = lic ? licenceCost(s, lic) : Infinity;
      if (Math.min(sc, lc) > s.run.salvage + 1e-9) break;
      if (lc <= sc) { buyLicence(s, lic!); mark('first licence'); } else { buyShop(s, id); mark('first upgrade'); }
    }
    while (s.run.picks.length) { const c = takePick(s, 0); if (c?.t === 'module') mark('first module'); }
    while (openCrate(s, dice.rng)) crates++;
    fillOffers(s, dice.rng);
    for (; rigOpen(s);) {
      const free = s.run.modules.length < slotsOf(s), id = s.run.offers.slice().sort((a, b) => modCost(a) - modCost(b))[0];
      if (free && id && s.meta.nodules >= modCost(id)) { buyModule(s, id, dice.rng); mark('first module'); continue; }
      if (!free && s.meta.nodules >= slotCost(s)) { buySlot(s); mark(`slot ${slotsOf(s)}`); continue; }
      break;
    }
    const speed = speedOf(s), won = speedsOf(s);
    if (won.includes('fast')) mark('Fast');
    if (won.includes('turbo')) mark('Turbo');
    // A Mulligan throws back anything Common or Uncommon while one is held.
    const wf = winchFactor(s);
    let snd = chooseNumber(s, s.run.depth, dice), windows = 0, used = 0;
    while (s.run.mulls > 0) { windows++; if (snd.r.tier > 1) break; s.run.mulls--; used++; snd = chooseNumber(s, s.run.depth, dice); }
    if (s.run.fever) { fever++; mark('first Fever'); }
    const b = settleRoll(s, snd.r, { dt, rng: dice.rng });
    gap = snd.r.tier >= 4 ? 0 : gap + 1; maxGap = Math.max(maxGap, gap);
    const rollMs = descentRollMs({ speed, reels: reelsAt(snd.r.d), tier: snd.r.tier, badges: snd.r.paid.map(x => b.lic.has(x.name) ? x.tier : 0), outranked: snd.r.outranked.length > 0, events: b.events.map(e => e.type), winch: wf, fires: b.fires.length, picks: b.picks, mullWindows: windows, mullsUsed: used });
    ms += rollMs; dt = rollMs / 1000;
    for (const e of b.events) {
      if (e.type === 'max') { mark(`Lv ${LEVELS} full`); continue; }
      levelMs = ms;
      if (levelAt[e.level] === null) levelAt[e.level] = ms / 60000;
      if (e.type === 'digit') mark(`Reel ${e.depth}`);
    }
    if (o.untilLevel && s.run.level >= o.untilLevel) break;
    const want = Math.max(PACING.bot.minGain, dives.at(-1)?.gain ?? 0);
    if (dives.length < (o.dives ?? 0) && resurfaceGain(s) >= want && (ms - levelMs >= PACING.bot.wall * 60000 || maxed(s.run))) {
      const level = s.run.level, gain = resurface(s);
      dives.push({ min: ms / 60000, level, gain }); mark(`Resurface ${dives.length}`); levelMs = ms;
      for (const id of PACING.bot.order) { if (s.meta.hull.includes(id)) continue; if (!buyHull(s.meta, id)) break; if (id === 'auto') mark('Auto-sounder'); }
    }
  }
  if (!at['Fast']) delete at['Fast'];
  return { at, levelAt, rolls: s.meta.rolls, minutes: ms / 60000, save: s, fever: fever / Math.max(1, s.meta.rolls), crates, maxGap, dives };
}

const median = (v: number[]) => { const a = v.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
/** Several seeded runs, summarised: the median minutes to each milestone and level, among runs that got there. */
export function botReport(seeds: number[], minutes: number, dives = 0) {
  const runs = seeds.map(seed => runBot({ seed, minutes, dives }));
  const keys = [...new Set(runs.flatMap(r => Object.keys(r.at)))].sort((a, b) => (median(runs.map(r => r.at[a]).filter(v => v !== undefined)) ?? 0) - (median(runs.map(r => r.at[b]).filter(v => v !== undefined)) ?? 0));
  const milestones = keys.map(k => { const v = runs.map(r => r.at[k]).filter(x => x !== undefined); return { k, min: median(v)!, got: v.length }; });
  const levels = Array.from({ length: LEVELS + 1 }, (_, l) => { const v = runs.map(r => r.levelAt[l]).filter((x): x is number => x !== null); return { min: median(v), got: v.length }; });
  return { runs: runs.length, minutes, milestones, levels, rolls: median(runs.map(r => r.rolls))!, fever: median(runs.map(r => r.fever))!, crates: median(runs.map(r => r.crates))!, maxGap: Math.max(...runs.map(r => r.maxGap)) };
}
export const fmtMin = (m: number | null) => m === null ? '-' : m < 1 ? `${Math.round(m * 60)} s` : m < 120 ? `${m.toFixed(1)} min` : `${(m / 60).toFixed(1)} h`;
