/* Level-up picks and the Rig: drawing cards, taking them, rerolling with Nodules, and buying modules and
   slots. Pure: randomness comes in as `rng` (the secure generator in the game, a seeded one in the bot). */
import { PACING } from './pacing';
import { MODULES, MOD, isModId, type ModId } from './modules';
import { BADGES_AT } from './score';
import { STAT_IDS, type Card, type DSave, type Pick } from './state';
import { grantLicence, isLicensed, licenceCost } from './economy';

const P = PACING;
export type Rng = () => number;
const pickOne = <T,>(list: T[], rng: Rng) => list[Math.floor(rng() * list.length)];
function weighted<T>(list: T[], w: (t: T) => number, rng: Rng) {
  const total = list.reduce((a, t) => a + w(t), 0);
  let x = rng() * total;
  for (const t of list) { x -= w(t); if (x < 0) return t; }
  return list[list.length - 1];
}

/* ---------- The Rig ---------- */
export const slotsOf = (s: DSave) => Math.min(P.rig.max, P.rig.start + s.meta.slots);
/** The Rig's shop and slot sales open at level 2 of each dive. */
export const rigOpen = (s: DSave) => s.run.level >= P.rig.opensAt;
export const owned = (s: DSave): ModId[] => [...s.run.modules, ...s.run.stash];
export const modCost = (id: ModId) => MOD[id].rare ? P.rig.rare : P.rig.common;
export const slotCost = (s: DSave) => slotsOf(s) >= P.rig.max ? Infinity : Math.ceil(P.rig.slotBase * P.rig.slotGrowth ** s.meta.slots);
/** Modules not owned this dive, optionally only rare ones. */
const unowned = (s: DSave, rare?: boolean) => MODULES.filter(m => !owned(s).includes(m.id) && !s.run.offers.includes(m.id) && (rare === undefined || m.rare === rare)).map(m => m.id);
const drawModule = (s: DSave, rng: Rng, taken: ModId[], rareOnly = false): ModId | null => {
  const pool = MODULES.filter(m => !owned(s).includes(m.id) && !taken.includes(m.id) && (!rareOnly || m.rare));
  return pool.length ? weighted(pool, m => m.rare || rareOnly ? 1 : P.picks.commonWeight, rng).id : null;
};
/** Put a module in a free slot, or in the stash when the Rig is full. */
export function addModule(s: DSave, id: ModId) {
  if (owned(s).includes(id)) return;
  if (s.run.modules.length < slotsOf(s)) s.run.modules.push(id); else s.run.stash.push(id);
}
/** Fill the Rig shop up to its offer count with modules not owned. */
export function fillOffers(s: DSave, rng: Rng) {
  s.run.offers = s.run.offers.filter(id => !owned(s).includes(id));
  while (s.run.offers.length < P.rig.offers) {
    const pool = unowned(s);
    if (!pool.length) break;
    s.run.offers.push(weighted(pool, id => MOD[id].rare ? 1 : P.picks.commonWeight, rng));
  }
}
export function buyModule(s: DSave, id: ModId, rng: Rng) {
  if (!rigOpen(s) || !s.run.offers.includes(id) || s.meta.nodules < modCost(id)) return false;
  s.meta.nodules -= modCost(id); s.run.offers = s.run.offers.filter(o => o !== id); addModule(s, id); fillOffers(s, rng);
  return true;
}
export function rerollOffers(s: DSave, rng: Rng) {
  if (!rigOpen(s) || s.meta.nodules < P.rig.reroll) return false;
  s.meta.nodules -= P.rig.reroll; const old = s.run.offers; s.run.offers = []; fillOffers(s, rng);
  // keep the reroll from handing back the same three when other modules are left
  if (old.length && s.run.offers.every(o => old.includes(o)) && unowned(s).length) { s.run.offers = []; fillOffers(s, rng); }
  return true;
}
export function buySlot(s: DSave) {
  const c = slotCost(s);
  if (!rigOpen(s) || s.meta.nodules < c) return false;
  s.meta.nodules -= c; s.meta.slots++;
  while (s.run.stash.length && s.run.modules.length < slotsOf(s)) s.run.modules.push(s.run.stash.shift()!);
  return true;
}
/** Move a module between its slot and the stash. Slotting needs a free slot. */
export function toggleSlot(s: DSave, id: ModId) {
  const r = s.run;
  if (r.modules.includes(id)) { r.modules = r.modules.filter(m => m !== id); r.stash.push(id); return true; }
  if (r.stash.includes(id) && r.modules.length < slotsOf(s)) { r.stash = r.stash.filter(m => m !== id); r.modules.push(id); return true; }
  return false;
}

/* ---------- Picks ---------- */
type Kind = keyof typeof P.picks.weights;
/** Draw a pick's three cards. A level pick always leads with a module; a reel pick offers rare modules. */
export function drawPick(s: DSave, kind: Pick['kind'], level: number, rng: Rng): Pick {
  const cards: Card[] = [], mods: ModId[] = [], names: string[] = [], stats: string[] = [];
  const addMod = (rareOnly: boolean) => { const id = drawModule(s, rng, mods, rareOnly) ?? drawModule(s, rng, mods); if (id) { mods.push(id); cards.push({ t: 'module', id }); return true; } return false; };
  if (kind === 'reel') { for (let i = 0; i < 3; i++) addMod(true); }
  else addMod(false);
  const unlic = BADGES_AT[s.run.depth - 1].filter(b => b.count > 0 && !isLicensed(s, b.name)).map(b => b.name);
  for (let guard = 0; cards.length < 3 && guard < 50; guard++) {
    const k = weighted(Object.keys(P.picks.weights) as Kind[], k => P.picks.weights[k], rng);
    if (k === 'module') addMod(false);
    else if (k === 'licence') { const left = unlic.filter(n => !names.includes(n)); if (left.length) { const name = pickOne(left, rng); names.push(name); cards.push({ t: 'licence', name }); } }
    else if (k === 'salvage') { if (!cards.some(c => c.t === 'salvage')) cards.push({ t: 'salvage', v: salvageBundle(s) }); }
    else { const left = STAT_IDS.filter(x => !stats.includes(x)); if (left.length) { const stat = pickOne(left, rng); stats.push(stat); cards.push({ t: 'stat', stat, v: P.picks.stat[stat] }); } }
  }
  return { kind, level, cards };
}
/** A Salvage bundle: worth 1.5 licences at today's price. */
export const salvageBundle = (s: DSave) => Math.ceil(P.picks.salvage * licenceCost(s, BADGES_AT[s.run.depth - 1].find(b => b.count > 0)!.name));
/** Take card i of the oldest waiting pick. */
export function takePick(s: DSave, i: number) {
  const p = s.run.picks[0], c = p?.cards[i];
  if (!c) return null;
  s.run.picks.shift();
  if (c.t === 'module') addModule(s, c.id);
  else if (c.t === 'licence') grantLicence(s, c.name);
  else if (c.t === 'salvage') s.run.salvage += c.v;
  else s.run.perks[c.stat] += c.v;
  return c;
}
/** Redraw the oldest waiting pick for a Nodule. */
export function rerollPick(s: DSave, rng: Rng) {
  const p = s.run.picks[0];
  if (!p || s.meta.nodules < P.picks.reroll) return false;
  s.meta.nodules -= P.picks.reroll; s.run.picks[0] = drawPick(s, p.kind, p.level, rng);
  return true;
}
export const cardOk = (c: unknown): c is Card => {
  if (!c || typeof c !== 'object') return false;
  const k = c as Record<string, unknown>;
  return k.t === 'module' ? isModId(k.id) : k.t === 'licence' ? typeof k.name === 'string' : k.t === 'salvage' ? typeof k.v === 'number' && k.v >= 0
    : k.t === 'stat' && (STAT_IDS as readonly string[]).includes(k.stat as string) && typeof k.v === 'number';
};
