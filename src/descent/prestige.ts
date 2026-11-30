/* Resurface and the Hull tree. Resurfacing ends a dive: depth, level, XP, Salvage, licences, the Winch
   Room, modules and the dive's hooks reset, and the dive's XP becomes Pressure, floor(cbrt(XP ÷ 10^6)).
   Every Pressure ever earned adds 2% to MULT forever, and Pressure held buys Hull nodes, which are kept
   forever too. Each branch's nodes come in order. Pure: reads and changes a DSave. */
import { PACING } from './pacing';
import { TABLE, LEVELS } from './levels';
import { archive } from './perks';
import { freshRun, hullHas, HULL_IDS, type DSave, type HullId, type Meta } from './state';

const P = PACING, H = P.hull;

/** Pressure for some dive XP: floor(cbrt(XP ÷ pressureDiv)). Old Descent saves convert with the same rule. */
export const pressureFor = (xp: number) => Math.floor(Math.cbrt(Math.max(0, xp) / P.pressureDiv) + 1e-9);
/** Pressure resurfacing now would pay. */
export const resurfaceGain = (s: DSave) => pressureFor(s.run.xp);
/** XP the dive needs for one more Pressure than it would pay now. */
export const nextPressureAt = (s: DSave) => (resurfaceGain(s) + 1) ** 3 * P.pressureDiv;

export interface HullNode { id: HullId; name: string; what: string; /** not built yet */ soon?: boolean }
export interface Branch { id: string; name: string; nodes: HullNode[] }
const pct = (v: number) => `${Math.round(v * 100)}%`;
export const BRANCHES: Branch[] = [
  { id: 'winch', name: 'Winch', nodes: [
    { id: 'fast', name: 'Fast from the start', what: 'Fast speed in every dive, before the Winch' },
    { id: 'turbo', name: 'Turbo from the start', what: 'Turbo speed in every dive' },
    { id: 'auto', name: 'Auto-sounder', what: 'Rolls on its own, one every 3 s: A turns it on and off' },
    { id: 'auto2', name: 'Faster auto', what: 'The Auto-sounder rolls every 1.5 s' },
    { id: 'offline', name: 'Offline sounding', what: `While you're away the Auto-sounder keeps rolling at ${pct(P.offline.eff)} pace, for up to ${P.offline.capH} hours` },
  ] },
  { id: 'sonar', name: 'Sonar', nodes: [
    { id: 'luck', name: 'Tuned array', what: `Luck +${H.luck} in every dive` },
    { id: 'bonus8', name: 'Long ping', what: `Bonus soundings come ${H.bonus} rolls sooner` },
    { id: 'hold2', name: 'Double Hold', what: `Level-ups grant ${H.holdPer} Hold charges, and you store ${H.holdCap} more` },
    { id: 'carry', name: 'Echo', what: `Each dive starts with ${pct(H.carry)} of the Luck the last one bought and picked` },
  ] },
  { id: 'charter', name: 'Charter', nodes: [
    { id: 'keep3', name: `Keep ${H.keep[0]} licences`, what: `Your first ${H.keep[0]} licences beyond the starting ones carry into the next dive` },
    { id: 'keepMod', name: 'Keep a module', what: 'Your first slotted module carries into the next dive' },
    { id: 'lic20', name: 'Cheaper licences', what: `Licences cost ${pct(H.licence)} less` },
    { id: 'keep10', name: `Keep ${H.keep[1]} licences`, what: `Your first ${H.keep[1]} licences carry into the next dive` },
  ] },
  { id: 'archive', name: 'Archive', nodes: [
    { id: 'arch1', name: 'Archivist I', what: `MULT ×(1 + Archive × ${H.archivist[0]})` },
    { id: 'arch2', name: 'Archivist II', what: `MULT ×(1 + Archive × ${H.archivist[1]})` },
    { id: 'arch3', name: 'Archivist III', what: `MULT ×(1 + Archive × ${H.archivist[2]})` },
    { id: 'mastery2', name: 'Fast mastery', what: 'Every hit counts twice toward mastery stars' },
    { id: 'perks2', name: 'Set perks doubled', what: 'Every completed set\'s perk counts twice' },
  ] },
  { id: 'descent', name: 'Descent', nodes: [
    { id: 'depth2', name: `Start at depth ${H.depth[0]}`, what: `Each dive starts at level ${startLevel(H.depth[0])}, with ${H.depth[0]} reels` },
    { id: 'depth3', name: `Start at depth ${H.depth[1]}`, what: `Each dive starts at level ${startLevel(H.depth[1])}, with ${H.depth[1]} reels` },
    { id: 'selector', name: 'Depth selector', what: 'Roll at any depth this dive has opened, to hunt the badges that are common there' },
    { id: 'trench', name: 'The Trench', what: `Levels go on past 30 (each ×${P.trench.growth} the last) and each pays +${P.trench.pressure} Pressure` },
  ] },
];
function startLevel(d: number) { return (d - 1) * P.levelsPerDepth + 1; }
export const NODE = Object.fromEntries(BRANCHES.flatMap(b => b.nodes.map((n, i) => [n.id, { ...n, branch: b.id, i }]))) as Record<HullId, HullNode & { branch: string; i: number }>;
if (HULL_IDS.some(id => !NODE[id])) throw new Error('every Hull id needs a node');
export const hullCost = (id: HullId) => H.cost[NODE[id].i];
/** A node's state: owned, buyable now, too dear, waiting on the node before it, or not built yet. */
export function hullState(m: Meta, id: HullId): 'own' | 'ok' | 'poor' | 'locked' | 'soon' {
  const n = NODE[id];
  if (hullHas(m, id)) return 'own';
  if (n.soon) return 'soon';
  const prev = BRANCHES.find(b => b.id === n.branch)!.nodes[n.i - 1];
  if (prev && !hullHas(m, prev.id)) return 'locked';
  return m.pressure >= hullCost(id) ? 'ok' : 'poor';
}
export function buyHull(m: Meta, id: HullId) {
  if (hullState(m, id) !== 'ok') return false;
  m.pressure -= hullCost(id); m.hull.push(id);
  return true;
}

/** The Archivists: MULT ×(1 + Archive × k), Archive as a fraction (1% a badge found), k from the best one owned. */
export function archivistMult(m: Meta) {
  const k = hullHas(m, 'arch3') ? H.archivist[2] : hullHas(m, 'arch2') ? H.archivist[1] : hullHas(m, 'arch1') ? H.archivist[0] : 0;
  return 1 + archive(m) / 100 * k;
}
/** Licences the Charter keeps: the first ones beyond the starting set. */
export const keptLicences = (s: DSave) => s.run.licences.filter(n => !P.licences.start.includes(n)).slice(0, hullHas(s.meta, 'keep10') ? H.keep[1] : hullHas(s.meta, 'keep3') ? H.keep[0] : 0);
export const keptModule = (s: DSave) => hullHas(s.meta, 'keepMod') ? s.run.modules[0] ?? null : null;
export const startDepth = (m: Meta) => hullHas(m, 'depth3') ? H.depth[1] : hullHas(m, 'depth2') ? H.depth[0] : 1;

/** End the dive for its Pressure and start the next one with what the Hull keeps. Returns the Pressure
    gained, or 0 (and changes nothing) when the dive hasn't earned any yet. */
export function resurface(s: DSave) {
  const g = resurfaceGain(s), m = s.meta, old = s.run;
  if (g < 1) return 0;
  const lic = keptLicences(s), mod = keptModule(s);
  m.carry = hullHas(m, 'carry') ? H.carry * (P.shop.sonar.per * old.shop.sonar + old.perks.luck) : 0;
  m.pressure += g; m.pressureEarned += g; m.dives++; m.last = null;
  m.charters = Math.min(P.expedition.charters.max, m.charters + 1);
  const r = s.run = freshRun(), lv = startLevel(startDepth(m));
  r.level = lv; r.depth = startDepth(m); r.xp = TABLE[lv - 1].start;
  for (const n of lic) if (!r.licences.includes(n)) r.licences.push(n);
  if (mod) r.modules = [mod];
  return g;
}

/** The level cap: 30, or none with the Trench. */
export const levelCap = (m: Meta) => hullHas(m, 'trench') ? Infinity : LEVELS;
/** The shell prompt's title: a rank for Pressure ever earned @ the deepest zone reached. */
export function rankOf(s: DSave) {
  const m = s.meta, R = P.ranks;
  const i = R.reduce((k, [, at], j) => m.pressureEarned >= at ? j : k, 0);
  const deep = Math.max(s.run.depth, ...Object.keys(m.best).map(Number).filter(Number.isFinite));
  return { rank: R[i][0], host: P.hosts[Math.min(P.hosts.length, Math.max(1, deep)) - 1], next: R[i + 1] ?? null };
}
