/* Descent progress, under its own key so it never touches Classic's save. The chosen mode has a key of
   its own too, so switching modes doesn't change Classic's save either.
   Descent 2.0 saves under v2. A v1 save (Descent before 2.0) is read once and converted: its badges,
   best rolls and stats carry over, and its XP becomes starting Pressure. The v1 key is never deleted. */
import { LEVELS, depthOf, gain } from './levels';
import { PACING } from './pacing';
import { freshSave, HULL_IDS, CURRENT_IDS, GEAR_IDS, type Expedition, type DSave, type DLog, type DBest, type HullId, type CurrentId } from './state';
import { BEAST } from './bestiary';
import { pressureFor, levelCap } from './prestige';
import { BY_NAME } from '../game/score';
import { isModId, type ModId } from './modules';
import { cardOk } from './picks';
import { PACING as P } from './pacing';

export const DESCENT_KEY = 'million-fathoms-descent-v2';
export const V1_KEY = 'million-fathoms-descent-v1';
export const MODE_KEY = 'million-fathoms-mode';
export type Mode = 'classic' | 'descent';
export type { DSave };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Copy `raw` onto a fresh value of the same shape, keeping only values of the right type. Numbers must be
    finite and not negative; a fixed-length number array must keep its length; an empty object or array
    in the fresh value takes the raw one as is, for the field checks below to filter. */
function merge<T>(fresh: T, raw: unknown): T {
  if (typeof fresh === 'number') return (typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, raw) : fresh) as T;
  if (typeof fresh === 'string' || typeof fresh === 'boolean') return (typeof raw === typeof fresh ? raw : fresh) as T;
  if (Array.isArray(fresh)) {
    if (!Array.isArray(raw)) return fresh;
    if (!fresh.length) return raw as T;
    return (raw.length === fresh.length && raw.every(v => typeof v === typeof fresh[0]) ? raw.map((v, i) => merge(fresh[i], v)) : fresh) as T;
  }
  if (fresh === null) return (raw ?? null) as T;
  if (isObj(fresh)) {
    if (!isObj(raw)) return fresh;
    const keys = Object.keys(fresh);
    if (!keys.length) return { ...raw } as T;
    const out: Record<string, unknown> = {};
    for (const k of keys) out[k] = merge((fresh as Record<string, unknown>)[k], raw[k]);
    return out as T;
  }
  return fresh;
}
const isLog = (l: unknown): l is DLog => isObj(l) && ['n', 'd', 't', 'k', 'f'].every(k => typeof l[k] === 'number');
const isBest = (b: unknown): b is DBest => isObj(b) && ['n', 'total', 'tier'].every(k => typeof b[k] === 'number');
const isLast = (l: unknown): l is { n: number; d: number } => isObj(l) && typeof l.n === 'number' && typeof l.d === 'number';

/** Read a stored v2 save, repairing anything out of range. A level the XP has already passed is caught up
    silently; a stored level is never lowered, even if the pacing was retuned since. */
export function parseDescent(raw: string | null): DSave {
  const f = freshSave();
  if (!raw) return f;
  try {
    const p = JSON.parse(raw);
    if (!isObj(p)) return f;
    const s = merge(f, p);
    s.v = 2;
    const r = s.run, m = s.meta;
    const trench = Array.isArray(m.hull) && m.hull.includes('trench');
    r.level = Math.min(trench ? LEVELS + 2000 : LEVELS, Math.max(1, Math.floor(r.level))); r.depth = depthOf(r.level);
    r.xp = Math.floor(r.xp); r.rolls = Math.floor(r.rolls);
    for (const k of Object.keys(r.shop) as (keyof typeof r.shop)[]) r.shop[k] = Math.min(PACING.shop[k].max, Math.floor(r.shop[k]));
    const rawLic = isObj(p.run) && Array.isArray(p.run.licences) ? p.run.licences : r.licences;
    r.licences = [...new Set(rawLic.filter((n: unknown): n is string => typeof n === 'string' && BY_NAME.has(n)))]; r.bought = Math.floor(r.bought);
    // modules: known ids, each owned once, no more slotted than there are slots
    const mods = (v: unknown, seen: Set<ModId>) => (Array.isArray(v) ? v : []).filter((id): id is ModId => isModId(id) && !seen.has(id) && !!seen.add(id));
    const seen = new Set<ModId>(); r.modules = mods(r.modules, seen); r.stash = mods(r.stash, seen); r.offers = mods(r.offers, new Set(seen));
    m.slots = Math.min(P.rig.max - P.rig.start, Math.floor(m.slots)); m.nodules = Math.floor(m.nodules);
    const room = P.rig.start + m.slots; if (r.modules.length > room) { r.stash.unshift(...r.modules.slice(room)); r.modules = r.modules.slice(0, room); }
    r.picks = (Array.isArray(r.picks) ? r.picks : []).filter(p => isObj(p) && (p.kind === 'level' || p.kind === 'reel') && typeof p.level === 'number' && Array.isArray(p.cards) && p.cards.length > 0 && p.cards.every(cardOk)).slice(0, LEVELS);
    r.found = [...new Set((Array.isArray(r.found) ? r.found : []).filter((n: unknown): n is string => typeof n === 'string' && BY_NAME.has(n)))];
    r.streak = Math.floor(r.streak);
    // holds: whole charges within the caps, and a lock of valid digit positions
    r.holds = Math.min(P.holds.base + r.shop.clamp, Math.floor(r.holds)); r.mulls = Math.min(P.mulligans.cap, Math.floor(r.mulls));
    const L = r.depth < 6 ? r.depth : 6;
    r.lock = [...new Set((Array.isArray(r.lock) ? r.lock : []).filter((v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < L))].sort((a, b) => a - b);
    // per-roll hooks: counters in range
    const every = P.bonus.every - P.shop.lure.per * r.shop.lure;
    r.bonusIn = Math.min(every - 1, Math.floor(r.bonusIn)); r.pity = Math.min(P.pity.hard - 1, Math.floor(r.pity));
    r.heat = Math.min(1, r.heat); r.fever = r.fever === true; r.crates = Math.min(P.flotsam.max, Math.floor(r.crates));
    for (const k of Object.keys(r.tonics) as (keyof typeof r.tonics)[]) r.tonics[k] = Math.floor(r.tonics[k]);
    // contracts: well-formed ones only, at most `slots` between active and waiting
    const kinds = ['find', 'tier', 'xp', 'fever', 'fresh', 'salvage'], num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    const rwOk = (w: unknown) => isObj(w) && (w.t === 'hold' || (w.t === 'nodules' && num(w.v)) || (w.t === 'tonic' && ['brine', 'tide', 'magnet'].includes(w.id as string)));
    r.contracts = (Array.isArray(r.contracts) ? r.contracts : []).filter((c: unknown) => isObj(c) && kinds.includes(c.kind as string) && num(c.need) && num(c.have) && num(c.id) && rwOk(c.reward)
      && (c.kind !== 'find' || (typeof c.name === 'string' && BY_NAME.has(c.name))) && (c.kind !== 'tier' || (num(c.tier) && num(c.within) && Array.isArray(c.recent)))).slice(0, P.contracts.slots);
    r.cwait = (Array.isArray(r.cwait) ? r.cwait : []).filter(num).map(Math.floor).slice(0, P.contracts.slots - r.contracts.length);
    r.cseq = Math.max(Math.floor(r.cseq), ...r.contracts.map(c => c.id));
    m.log = m.log.filter(isLog).slice(0, 300).map(l => ({ ...l, x: typeof l.x === 'number' ? l.x : l.t }));
    m.best = Object.fromEntries(Object.entries(m.best).filter(([k, b]) => /^[1-6]$/.test(k) && isBest(b)));
    m.badges = Object.fromEntries(Object.entries(m.badges).filter(([, v]) => typeof v === 'number' && v > 0));
    m.last = isLast(m.last) ? { n: m.last.n, d: m.last.d } : null;
    m.pressure = Math.floor(m.pressure); m.pressureEarned = Math.max(m.pressure, Math.floor(m.pressureEarned));
    if (!['show', 'fast', 'turbo'].includes(s.opts.speed)) s.opts.speed = 'show';
    s.opts.autoShow = Math.min(7, Math.floor(s.opts.autoShow));
    // Resurface and the Hull: known nodes, once each; whole counters
    m.hull = [...new Set((Array.isArray(m.hull) ? m.hull : []).filter((id: unknown): id is HullId => HULL_IDS.includes(id as HullId)))];
    m.dives = Math.floor(m.dives); m.slack = Math.floor(m.slack); m.carry = Math.min(P.luck.max, m.carry);
    r.at = Math.floor(r.at); if (r.at >= r.depth) r.at = 0;
    // currents and the bestiary
    r.current = CURRENT_IDS.includes(r.current as CurrentId) ? r.current : null; r.curLeft = r.current ? Math.min(P.currents.dur, r.curLeft) : 0;
    r.curIn = Math.min(P.currents.every * 2, r.curIn);
    m.beasts = Object.fromEntries(Object.entries(m.beasts).filter(([k, v]) => BEAST[k] && typeof v === 'number' && v > 0).map(([k, v]) => [k, Math.floor(v as number)]));
    // the Daily Sounding: whole counters, at most 10 well-formed rolls, a valid lock
    const dl = m.daily, isRoll = (x: unknown) => isObj(x) && ['n', 't', 'k', 'h'].every(k => typeof x[k] === 'number' && Number.isFinite(x[k] as number));
    for (const k of ['no', 'holds', 'streak', 'last', 'freezes', 'best', 'days'] as const) dl[k] = Math.floor(dl[k]);
    dl.rolls = dl.rolls.filter(isRoll).slice(0, P.daily.rolls); dl.holds = Math.min(P.daily.holds, dl.holds);
    dl.lock = [...new Set(dl.lock.filter(v => Number.isInteger(v) && v >= 0 && v < 6))].sort((a, b) => a - b).slice(0, 5);
    // an Expedition: whole counters within bounds, or none if it's broken
    const e = m.exp;
    if (e && (!isObj(e) || !['cp', 'depth', 'o2', 'ep', 'top', 'scrip', 'rolls'].every(k => typeof (e as unknown as Record<string, unknown>)[k] === 'number'))) m.exp = null;
    else if (e) {
      for (const k of ['cp', 'depth', 'o2', 'ep', 'top', 'scrip', 'rolls'] as const) e[k] = Math.max(0, Math.floor(e[k]));
      e.cp = Math.max(1, e.cp); e.depth = Math.min(6, Math.max(1, e.depth)); e.shop = !!e.shop;
      e.gear = Object.fromEntries(GEAR_IDS.map(g => [g, isObj(e.gear) && typeof e.gear[g] === 'number' ? Math.max(0, Math.floor(e.gear[g])) : 0])) as Expedition['gear'];
      if (e.o2 <= 0 && !e.shop) m.exp = null;
    }
    m.charters = Math.min(P.expedition.charters.max, Math.max(0, Math.floor(m.charters)));
    if (m.expLast && !isObj(m.expLast)) m.expLast = null;
    const caught = gain(r, 0, levelCap(m)).p;
    r.level = caught.level; r.depth = caught.depth;
    return s;
  } catch { return f; }
}
export const serializeDescent = (d: DSave) => JSON.stringify(d);

export { pressureFor };
/** Convert a Descent v1 save: a fresh dive, the old badges, bests and stats kept, the old XP turned into
    starting Pressure (at least 1 for anyone who rolled), and the Nodules those badges' first finds would
    have paid. Null if there's nothing worth converting. */
export function migrateV1(raw: string | null): { save: DSave; pressure: number } | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    if (!isObj(p) || typeof p.rolls !== 'number' || p.rolls <= 0) return null;
    const s = parseDescent(JSON.stringify({ meta: {
      rolls: p.rolls, life: typeof p.life === 'number' ? p.life : p.xp, tiers: p.tiers, log: p.log, best: p.best, badges: p.badges, last: p.last,
    } }));
    const pressure = Math.max(1, pressureFor(typeof p.xp === 'number' ? p.xp : 0));
    s.meta.pressure = s.meta.pressureEarned = pressure;
    s.meta.nodules = Object.keys(s.meta.badges).length * P.nodules.perFind;
    return { save: s, pressure };
  } catch { return null; }
}

const store = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
/** Pressure granted by converting a v1 save on this load, so the game can say so once. */
export let migrated = 0;
export function loadDescent(): DSave {
  migrated = 0;
  try {
    const st = store(), raw = st?.getItem(DESCENT_KEY) ?? null;
    if (raw) return parseDescent(raw);
    const m = migrateV1(st?.getItem(V1_KEY) ?? null);
    if (m) { migrated = m.pressure; saveDescentNow(m.save); return m.save; }
    return freshSave();
  } catch { return freshSave(); }
}
export function saveDescentNow(d: DSave) { try { d.meta.seen = Date.now(); store()?.setItem(DESCENT_KEY, serializeDescent(d)); } catch { /* storage unavailable */ } }
let timer: ReturnType<typeof setTimeout> | undefined;
export function saveDescent(d: DSave) { clearTimeout(timer); timer = setTimeout(() => saveDescentNow(d), 250); }
export function loadMode(): Mode { try { return store()?.getItem(MODE_KEY) === 'descent' ? 'descent' : 'classic'; } catch { return 'classic'; } }
export function saveMode(m: Mode) { try { store()?.setItem(MODE_KEY, m); } catch { /* storage unavailable */ } }
