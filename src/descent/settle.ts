/* Settling a Descent roll: everything it pays and changes, in one pure step. The game settles a roll, then
   animates the breakdown; the pacing bot and the tests call the same function.
   EP is the frozen, truthful score: it sets the tier, the percentile and the Salvage. XP is what the
   player builds: XP = paid EP × MULT, where paid EP counts only licensed badges that the family rule paid
   (a licensed badge outranked by an unlicensed one pays nothing) and MULT = (1 + every +mult) × every ×mult. */
import { gain, type LevelEvent, type Progress } from './levels';
import { salvageBase, salvageMult, isLicensed } from './economy';
import { PACING } from './pacing';
import { fireAll, type Fire } from './modules';
import { drawPick, type Rng } from './picks';
import { grantCharges } from './holds';
import { afterRoll, hookSalvage, type HookEvents } from './hooks';
import { perk, masteryMult, hitsOf, CASINO } from './perks';
import { archivistMult, levelCap } from './prestige';
import { currentTerms, currentSalvage, tickCurrent } from './currents';
import { sight } from './bestiary';
import type { CurrentId } from './state';
import { fillContracts, progressContracts } from './contracts';
import type { Contract } from './state';
import { SETS, setDone, completeSets, type BadgeSet } from '../game/sets';
import { badgeAt, type DResult } from './score';
import { diveAt, type DSave } from './state';

const P = PACING;
/** One part of MULT: an addition to the 1 + Σ part, or a factor. */
export interface Term { src: string; kind: 'add' | 'mul'; v: number }
export const multOf = (terms: Term[]) => terms.reduce((m, t) => t.kind === 'mul' ? m * t.v : m, 1 + terms.reduce((a, t) => t.kind === 'add' ? a + t.v : a, 0));

export interface Breakdown {
  r: DResult;
  /** the EP that pays XP, and the MULT parts in the order they fire */ base: number; terms: Term[]; mult: number; xp: number;
  /** paid badges that were licensed; the rest show as unknown signals */ lic: Set<string>;
  /** licensed paid EP before modules, MULT before modules, and every module that fired, in slot order */ paidEp: number; staticMult: number; fires: Fire[];
  /** Nodules from first finds, and picks queued by level-ups */ nodules: number; picks: number;
  salvage: number;
  /** progress before the roll, and every level-up it caused */ before: Progress; events: LevelEvent[];
  fresh: Set<string>; best: boolean; doneSets: BadgeSet[];
  /** bonus sounding, pity, Fever, flotsam and tonics */ hooks: HookEvents;
  /** EP that mastery stars and the Casino perk added to the licensed paid EP */ boost: number;
  /** contracts this roll finished (already paid) */ contracts: Contract[];
  /** a current that started or ended after this roll */ current: { start: CurrentId | null; end: CurrentId | null };
  /** Pressure paid by Trench levels this roll */ trench: number;
  /** the creature this roll showed: a first sighting, and the bestiary zone it completed */ beast: ReturnType<typeof sight>;
}
export interface Env { /** seconds of play since the last press, capped */ dt: number; /** draws pick cards and flotsam */ rng: Rng }

/** MULT's parts for a roll, in the order the reveal shows them firing. */
export function termsFor(s: DSave): Term[] {
  const t: Term[] = [];
  if (s.run.shop.ballast) t.push({ src: 'Ballast Tanks', kind: 'add', v: P.shop.ballast.per * s.run.shop.ballast });
  if (s.run.perks.mult) t.push({ src: 'Pick bonuses', kind: 'add', v: s.run.perks.mult });
  const sp = perk(s.meta, 'mult');
  if (sp) t.push({ src: 'Set perks', kind: 'add', v: sp });
  if (s.meta.pressureEarned) t.push({ src: 'Pressure', kind: 'mul', v: 1 + P.pressureXp * s.meta.pressureEarned });
  const am = archivistMult(s.meta);
  if (am > 1) t.push({ src: 'Archivist', kind: 'mul', v: am });
  if (s.meta.slack > 0) t.push({ src: 'Slack water', kind: 'mul', v: P.slack.mult });
  if (s.run.fever) t.push({ src: 'Fever', kind: 'mul', v: P.fever.mult });
  return t;
}

/** XP a typical roll pays right now, for "~N rolls to Lv X": the mean of the latest rolls at this depth,
    or, before there are enough, about 100 EP for every licensed badge the depth can roll, times MULT. */
export function typicalXp(s: DSave) {
  const recent = s.meta.log.filter(l => l.d === diveAt(s)).slice(0, 20);
  if (recent.length >= 5) return recent.reduce((a, l) => a + l.x, 0) / recent.length;
  return 100 * s.run.licences.filter(n => badgeAt(n, diveAt(s))?.count > 0).length * multOf(termsFor(s));
}

/** Settle roll r into save s (changed in place) and return what it paid. */
export function settleRoll(s: DSave, r: DResult, env: Env): Breakdown {
  const run = s.run, meta = s.meta;
  fillContracts(s, env.rng, typicalXp(s));
  run.rolls++; meta.rolls++; meta.life += r.total; meta.tiers[r.tier]++;
  run.play += env.dt; meta.play += env.dt;
  const fresh = new Set<string>(), setsBefore = completeSets(meta.badges);
  for (const b of r.earned) { if (!meta.badges[b.name]) fresh.add(b.name); meta.badges[b.name] = (meta.badges[b.name] || 0) + 1; }
  const doneSets = SETS.filter(x => setDone(meta.badges, x) === x.members.length && !setsBefore.has(x.name));
  const k = String(r.d), had = !!meta.best[k], best = !had || r.total > meta.best[k].total;
  if (best) meta.best[k] = { n: r.n, total: r.total, tier: r.tier };
  meta.last = { n: r.n, d: r.d };

  for (const b of r.earned) if (!run.found.includes(b.name)) run.found.push(b.name);
  run.streak = r.tier >= 2 ? run.streak + 1 : 0;
  const nodules = fresh.size * (P.nodules.perFind + perk(meta, 'findNod')); meta.nodules += nodules;

  // XP: licensed paid EP, plus what base modules add, × MULT (the shop, picks and Pressure, then the modules)
  const licd = (b: { name: string }) => isLicensed(s, b.name), lic = new Set(r.paid.filter(licd).map(b => b.name));
  // mastery stars (lifetime hits, this one included) and the Casino perk boost each licensed badge's EP
  const casino = perk(meta, 'casino'), boosted = (b: { name: string; ep: number }) => b.ep * masteryMult(hitsOf(meta, b.name)) * (CASINO.has(b.name) ? 1 + casino : 1);
  const paid = r.paid.filter(b => lic.has(b.name)), rawEp = paid.reduce((a, b) => a + b.ep, 0), paidEp = Math.round(paid.reduce((a, b) => a + boosted(b), 0));
  const fires = fireAll(run.modules, { r, earned: r.earned.filter(licd), paid, outranked: r.outranked.filter(licd), streak: run.streak, found: run.found.length });
  const statics = [...termsFor(s), ...currentTerms(s, r)], staticMult = multOf(statics);
  const terms: Term[] = [...statics, ...fires.flatMap(f => f.kind === 'base' ? [] : [{ src: f.src, kind: f.kind, v: f.v }])];
  const base = paidEp + fires.reduce((a, f) => a + (f.kind === 'base' ? f.v : 0), 0), mult = multOf(terms), xp = Math.round(base * mult);
  const salvage = salvageBase(r.total, r.d) * salvageMult(s) * hookSalvage(s) * currentSalvage(s);
  run.salvage += salvage;
  const fever = run.fever, hooks = afterRoll(s, r.tier, { dt: env.dt, rng: env.rng });
  const current = tickCurrent(s, env.dt, env.rng), beast = sight(meta, r);
  const before: Progress = { level: run.level, depth: run.depth, xp: run.xp }, g = gain(before, xp, levelCap(meta));
  run.level = g.p.level; run.depth = g.p.depth; run.xp = g.p.xp;
  // each Trench level pays Pressure on the spot
  const trench = g.events.filter(e => e.type === 'trench').length * PACING.trench.pressure;
  meta.pressure += trench; meta.pressureEarned += trench;
  // every level-up queues a pick; the one that adds a reel offers rare modules
  let picks = 0;
  for (const e of g.events) if (e.type !== 'max') { run.picks.push(drawPick(s, e.type === 'digit' ? 'reel' : 'level', e.level, env.rng)); picks++; }
  // and grants a Hold charge and a Mulligan; a new reel clears any lock
  grantCharges(s, picks, g.events.filter(e => e.type === 'digit').length);
  if (g.events.some(e => e.type === 'digit')) run.lock = [];

  if (meta.slack > 0) meta.slack--;
  const contracts = progressContracts(s, { tier: r.tier, earned: r.earned.map(b => b.name), fresh: fresh.size, xp, salvage, fever, roll: run.rolls });
  meta.log.unshift({ n: r.n, d: r.d, t: r.total, k: r.tier, f: fresh.size, x: xp });
  if (meta.log.length > 300) meta.log.length = 300;
  return { r, base, terms, mult, xp, lic, paidEp, staticMult, fires, nodules, picks, salvage, before, events: g.events, fresh, best: best && had, doneSets, hooks, boost: paidEp - rawEp, contracts, current, beast, trench };
}
