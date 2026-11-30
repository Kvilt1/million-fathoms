/* Descent's game loop: sound a number, spin, reveal, then climb the level bar with everything the roll
   paid. The rules live in the pure modules (sounding, settle, economy); this file only animates them.
   The controller hands over its engines and helpers once at start through `initFlow`, so nothing here
   imports the controller's values and there is no import cycle. */
import { TIERS, BADGE_TIERS, BY_NAME, fmt, fathoms, badgeColor, type Badge } from '../game/score';
import { highlight } from '../game/highlights';
import { REELS, TENSE, DESCENT, dHold, dCount, dReveal, type DSpeed, type RunSpeed } from '../game/timing';
import { scoreAt, tierAt, rollAt, reelsAt, sizeAt, opensAt, type DResult } from './score';
import { TABLE, LEVELS, bar, maxed, leadU, type LevelEvent, type Progress } from './levels';
import { loadDescent, saveDescent, saveDescentNow, migrated } from './save';
import { freshSave, type DSave, type ShopId } from './state';
import { buyShop, buyLicence, grantLicence, licenceCost, isLicensed, speedOf, speedsOf, winchFactor, luckOf, fmtS } from './economy';
import { chooseNumber, type Dice, type Sounding } from './sounding';
import { settleRoll, multOf, termsFor, typicalXp, type Breakdown, type Term } from './settle';
import { fireText, MOD, type ModId } from './modules';
import { takePick, rerollPick, fillOffers, buyModule, rerollOffers, buySlot, toggleSlot, slotsOf } from './picks';
import { spendHold, toggleLock, lockPos, lockLen, reelOf, holdCap, mullCap } from './holds';
import { isBonus, bonusEvery, luckNow, pityNext, openCrate, nearMiss, CRATE_GLYPH, TONIC_NAME, type CrateKind } from './hooks';
import { TONIC_IDS, type TonicId } from './state';
import { CRATE } from '../game/timing';
import { fillContracts, rerollContract, contractText, contractShort, rewardText } from './contracts';
import { archive } from './perks';
import { PACING } from './pacing';
import type { Stage } from '../game/controller';

/** Descent progress. Reassigned on a reset, so read it through this live binding. */
export let D: DSave = loadDescent();
const saveD = () => saveDescent(D);
let st: Stage;
export function initFlow(stage: Stage) {
  st = stage;
  st.Reel.onReel(i => { if (st.V.mode === 'descent') lockReel(i); });
  if (migrated) setTimeout(() => { st.toast(`Descent 2.0: your old dive became ${migrated} Pressure (+${migrated * 2}% XP for good) and ${D.meta.nodules} Nodules`); st.emit(); }, 900);
}

/** The secure generator, as Dice: Classic's rejection-sampled roll for numbers, and a uniform fraction. */
const u32 = new Uint32Array(1);
const LIVE: Dice = { draw: rollAt, rng: () => { crypto.getRandomValues(u32); return u32[0] / 2 ** 32; } };

/* ---------- The HUD: shown values, refreshed when the animation reaches them ---------- */
export interface DHud {
  salvage: number; luck: number; mult: number; /** XP of a typical roll now */ per: number;
  nodules: number; /** picks waiting */ picks: number; /** slotted modules, and how many slots there are */ modules: ModId[]; slots: number;
  /** Hold charges, Mulligans, their caps, and reels locked for the next press */ holds: number; holdCap: number; mulls: number; mullCap: number; locked: number;
  /** rolls to the next bonus sounding (0: the next press is one), and the pity count toward a guaranteed Epic+ */ bonusIn: number; pity: number; pityMax: number;
  /** Fever heat and state, crates waiting, and active tonics with rolls left */ heat: number; fever: boolean; crates: number; tonics: { id: TonicId; name: string; left: number }[];
  /** the contract closest to done, and the Archive % */ job: { short: string; have: number; need: number } | null; archive: number;
}
/** The flotsam crate's slot while it's open. */
export interface CrateView { glyphs: string[]; stopped: number; text: string; kind: CrateKind; k: number; key: number }
/** The last roll's XP line: paid EP × MULT = XP. */
export interface XpLine { base: number; mult: number; xp: number }
export function syncHud() {
  st.V.dh = {
    salvage: D.run.salvage, luck: luckOf(D), mult: multOf(termsFor(D)), per: typicalXp(D), nodules: D.meta.nodules, picks: D.run.picks.length, modules: [...D.run.modules], slots: slotsOf(D),
    holds: D.run.holds, holdCap: holdCap(D), mulls: D.run.mulls, mullCap: mullCap(D), locked: D.run.lock.length,
    bonusIn: D.run.bonusIn, pity: Math.max(0, pityNext(D) - 1), pityMax: PACING.pity.hard, heat: D.run.heat, fever: D.run.fever, crates: D.run.crates,
    tonics: TONIC_IDS.filter(id => D.run.tonics[id] > 0).map(id => ({ id, name: TONIC_NAME[id], left: D.run.tonics[id] })),
    job: (() => { const c = D.run.contracts.slice().sort((a, b) => b.have / b.need - a.have / a.need)[0]; return c ? { short: contractShort(c), have: c.have, need: c.need } : null; })(),
    archive: archive(D.meta),
  };
  st.V.dh.luck = luckNow(D);
  document.documentElement.classList.toggle('fever', st.V.mode === 'descent' && D.run.fever);
}
function showLvl(p: Progress, snap: boolean) { st.V.lvl = { ...bar(p), level: p.level, depth: p.depth, maxed: maxed(p), snap }; }
const ghostLine = (s: Sounding) => [s.forced ? 'pity: a guaranteed Epic' : '', s.ghosts.length ? `sonar kept ${fmt(s.n)} over ${s.ghosts.slice(0, 4).map(g => fmt(g.n)).join(', ')}${s.ghosts.length > 4 ? ` +${s.ghosts.length - 4}` : ''}` : ''].filter(Boolean).join(' · ') || null;
/** 1 digit from Palindrome (+50,025): 12_221. Only for licensed Rare+ badges, and honest: the neighbour's true EP. */
function nearLine(b: Breakdown) {
  const m = nearMiss(b.r.n, b.r.d, nm => isLicensed(D, nm), new Set(b.r.paid.map(x => x.name)));
  return m ? `1 digit from ${m.name} (+${fmt(m.ep)}): ${m.pat}` : null;
}
const musicSpeed = (s: DSpeed) => s === 'show' ? 'show' as const : 'fast' as const;
const byEpDesc = (r: DResult) => r.paid.slice().sort((a, b) => b.ep - a.ep);

/* ---------- The roll ---------- */
let lastPress = 0;
/** The last recorded roll's breakdown, for tests and dev. */
export let last: Breakdown | null = null;
/** Play a Descent roll. With `force`, that number is rolled instead of sounding one (tests, replays).
    A preview replays a number at `depth` without recording anything. */
export async function play(force: number | null = null, { preview = false, depth = 0 } = {}) {
  const { V, G, Reel, Scene, Sound } = st;
  if (G.busy) return;
  G.busy = true; G.skip = false; G.preview = preview; Sound.init();
  const d = preview && depth ? depth : D.run.depth;
  if (Reel.count() !== reelsAt(d)) Reel.setCount(reelsAt(d));
  V.reelDepth = d; st.useFloors(d);
  const now = performance.now(), dt = lastPress ? Math.min(30, (now - lastPress) / 1000) : 0;
  if (!preview) lastPress = now;
  const speed: RunSpeed = document.hidden ? 'instant' : speedOf(D);
  // A lock spends its Hold charge on this press: the locked digits stay and only the open reels roll.
  const held = force == null && !preview ? spendHold(D) : null;
  const bonus = force == null && !preview && isBonus(D);
  if (held) Reel.setHeld(held.split('').map((c, i) => [reelOf(d, i), c !== '_'] as const).reduce<boolean[]>((m, [k, v]) => { m[k] = v; return m; }, []));
  else if (!preview) Reel.setHeld([]);
  let snd: Sounding = force != null ? { n: force, r: scoreAt(force, d), ghosts: [], luck: 1 } : chooseNumber(D, d, LIVE, held);
  V.rollLabel = speed === 'instant' ? 'Roll' : 'Skip';
  st.setTier('var(--ink)'); Reel.tint('var(--amber)'); Scene.tierNow = 0;
  V.haulTitle = preview ? 'Replay' : `Roll ${fmt(D.meta.rolls + 1)}`; V.haulCount = '';
  V.stamp = { text: '', mythic: false, hit: 0 }; V.xpline = null; V.ghost = null; V.near = null;
  const top = d - 1;
  if (speed !== 'instant') {
    V.haul = { rows: [], outranked: [] }; st.tweenEP(0, 0);
    V.meta = { text: bonus ? 'Bonus sounding: Luck ×2, Salvage ×2...' : held ? `Holding ${held.replace(/_/g, '?')}...` : 'Sounding...' }; syncHud(); st.emit();
    Scene.sink(top, speed === 'show' ? 7 : 16);
    if (bonus) Sound.sonar(.2, 4);
    if (speed === 'show') Sound.press();
    Sound.music?.cue({ type: 'press', speed: musicSpeed(speed) });
    snd = await spinIn(snd, d, speed, held, force == null && !preview);
  }
  const r = snd.r, n = snd.n;
  // Settle once the number is final, then animate what it paid. A replay settles a throwaway copy so its XP line still shows.
  const b = settleRoll(preview ? structuredClone(D) : D, r, { dt, rng: LIVE.rng });
  if (!preview) last = b;
  // The lead sinks with the XP the roll pays, so unknown signals don't move it.
  const zoneOf = (paid: number) => leadU(b.before.xp + (preview ? 0 : paid * b.mult), d);
  r.u = zoneOf(b.base); r.fm = Math.round(fathoms(r.u));

  if (speed === 'instant') {
    Reel.setNow(n); st.setHex(n); V.haul = { rows: [], outranked: [] };
    Scene.sink(r.u, 30); st.tweenEP(r.total, 0); st.emit();
  } else {
    st.setHex(n); V.ghost = ghostLine(snd);
    Scene.sink(top + .05, 6); if (speed === 'show' && !G.skip) Sound.plunge();
    await reveal(b, speed, zoneOf);
    Reel.highlight(n, null); V.now = null;
    await tick(b, speed);
    if (G.skip) st.tweenEP(r.total, 0);
  }
  return finish(b, speed, preview);
}

/* The reels spin to the sounded number. While a Mulligan is held, a short window follows: G throws the
   number back and sounds again (keeping any hold), Space keeps it, and the window closes by itself. */
async function spinIn(snd: Sounding, d: number, speed: DSpeed, held: string | null, canMull: boolean) {
  const { G, Reel, Sound } = st;
  for (;;) {
    const cfg = REELS[speed], tense = speed === 'show' ? TENSE[snd.r.tier] : 0;
    st.scrambleHex(sizeAt(d));
    await Reel.spin(snd.n, { spinMs: cfg.spin, stagger: cfg.stagger, tense, skip: () => G.skip });
    if (!canMull || D.run.mulls <= 0 || G.skip) return snd;
    st.setHex(snd.n);
    if (!await mullWindow(speed)) return snd;
    D.run.mulls--; syncHud(); saveD();
    Sound.plunge(); if (speed === 'show') Sound.press();
    st.V.meta = { text: 'Mulligan: sounding again...' }; st.emit();
    snd = chooseNumber(D, d, LIVE, held);
  }
}
let mullDone: ((use: boolean) => void) | null = null, mullKey = 0;
function mullWindow(speed: DSpeed) {
  return new Promise<boolean>(res => {
    const ms = DESCENT[speed].mull;
    document.documentElement.style.setProperty('--mull-ms', ms + 'ms');
    st.V.mull = { left: D.run.mulls, key: ++mullKey }; st.V.meta = { text: 'Keep it? G throws it back' }; st.emit();
    const t = setTimeout(() => mullDone?.(false), ms);
    mullDone = use => { clearTimeout(t); mullDone = null; st.V.mull = null; st.emit(); res(use); };
  });
}
/** G during the window: throw the number back. */
export function mulligan() { if (!mullDone) return false; mullDone(true); return true; }
/** Space during the window: keep the number. */
export function keep() { mullDone?.(false); }

/* One badge at a time, cheapest first, each lighting the digits that earned it. Common badges flash by
   (and cascade together at Turbo); the Winch shortens every hold. A licensed badge adds to the XP line;
   an unknown signal still counts toward the truthful EP and the tier but pays nothing, so it flashes by
   like a Common badge. Skip ends it. */
async function reveal(b: Breakdown, speed: DSpeed, zoneOf: (paid: number) => number) {
  const { V, G, Reel, Scene, Sound, FX } = st, r = b.r;
  const R = dReveal(speed), show = speed === 'show', order = r.paid.slice().sort((a, c) => a.ep - c.ep);
  const held = (x: Badge) => b.lic.has(x.name) ? x.tier : 0, wf = winchFactor(D), commons = order.filter(x => held(x) === 0).length;
  let running = 0, paid = 0, tierNow = 0, i = 0;
  if (R.lead && !G.skip) await st.wait(R.lead * wf);
  for (const badge of order) {
    if (G.skip) return;
    const lic = b.lic.has(badge.name);
    running += badge.ep; if (lic) paid += badge.ep;
    const isNew = b.fresh.has(badge.name) && !G.preview, color = badgeColor(badge.ep), hl = highlight(badge.name, r.n);
    V.now = { key: st.nowKey(), b: badge, isNew, style: hl.style, ...(lic ? {} : { unknown: true }) };
    V.haul = { rows: [...st.rows([badge], () => isNew, true, () => !lic), ...V.haul!.rows], outranked: [] };
    V.xpline = { base: paid, mult: b.mult, xp: Math.round(paid * b.mult) }; st.emit();
    const at = Reel.highlight(r.n, hl, lic ? color : 'var(--dim)');
    if (!lic) { if (show || i % 2 === 0) Sound.blip(0); }
    else if (show) Sound.ping(i, badge.tier, zoneOf(paid)); else if (i % 2 === 0) Sound.blip(badge.tier);
    Scene.sink(zoneOf(paid), show ? 4 + badge.tier : 12);
    st.tweenEP(running, dCount(speed, held(badge), wf));
    const t = tierAt(running, r.d);
    if (t > tierNow) {
      tierNow = t; st.setTier(TIERS[t].color); Reel.tint(TIERS[t].color); Scene.tierNow = t;
      if (t >= 2 && show) { Scene.ping(); Sound.sonar(zoneOf(running), t); st.flashText(TIERS[t].name, TIERS[t].color); }
    }
    if (show && lic && badge.tier >= 2) { FX.burst(at.x, at.y, color, 8 + badge.tier * 6, 2 + badge.tier); st.shake(badge.tier * 1.1, 200); }
    i++;
    await st.wait(dHold(speed, held(badge), wf, commons));
  }
  if (r.outranked.length && !G.skip) {
    Reel.highlight(r.n, null); V.now = { key: st.nowKey(), outranked: r.outranked }; st.emit();
    await st.wait(R.outranked * wf);
  }
}

/* The modules fire in slot order after the badges: base modules add EP to the paid line, then MULT ticks
   up one module at a time, each lighting its chip in the rig strip. */
let fireKey = 0;
async function tick(b: Breakdown, speed: DSpeed) {
  const { V, G, Sound } = st;
  if (!b.fires.length || G.skip) return;
  const wf = winchFactor(D), statics: Term[] = b.terms.slice(0, b.terms.length - b.fires.filter(f => f.kind !== 'base').length), mods: Term[] = [];
  let base = b.paidEp, i = 0;
  for (const f of b.fires) {
    if (G.skip) break;
    if (f.kind === 'base') base += f.v; else mods.push({ src: f.src, kind: f.kind, v: f.v });
    const mult = multOf([...statics, ...mods]);
    V.fire = { id: f.id, text: fireText(f), key: ++fireKey };
    V.xpline = { base, mult, xp: Math.round(base * mult) }; st.emit();
    if (speed === 'show') Sound.ping(Math.min(6, 2 + i), 1); else if (i % 2 === 0) Sound.blip(1);
    i++;
    await st.wait(DESCENT[speed].tick * wf);
  }
  V.fire = null;
}

async function finish(b: Breakdown, speed: RunSpeed, preview: boolean) {
  const { V, G, Scene, Sound } = st, r = b.r, instant = speed === 'instant';
  if (!instant) Sound.music?.cue({ type: 'result', tier: r.tier, u: r.u, best: !preview && b.best, fresh: preview ? 0 : b.fresh.size, sets: preview ? 0 : b.doneSets.length, firstTier: false, speed: musicSpeed(speed), preview });
  V.haul = { rows: st.rows(byEpDesc(r), x => !preview && b.fresh.has(x.name), false, x => !b.lic.has(x.name)), outranked: r.outranked };
  Scene.sink(r.u, instant ? 30 : 5);
  st.tweenEP(r.total, instant || G.skip ? 0 : 120);
  st.showFinal(r); st.celebrate(r, speed);
  G.lastResult = r;
  V.xpline = { base: b.base, mult: b.mult, xp: b.xp };
  if (!preview && !instant) V.near = nearLine(b);
  if (!preview) { notify(b); saveD(); }
  st.emit();
  if (!preview) await climb(b, speed);
  if (!preview) applyHeld();
  syncHud(); G.busy = false; V.rollLabel = 'Roll';
  st.emit();
  if (r.tier === 6 && !instant && !preview) await st.mythicCard(r);
  if (b.picks && !instant && !preview) openPick();
}

function notify(b: Breakdown) {
  const r = b.r, { Sound } = st;
  const rares = [...b.fresh].map(nm => r.earned.find(x => x.name === nm)!).filter(x => x.tier >= 2).sort((x, y) => y.ep - x.ep);
  const nod = b.nodules ? ` · +${b.nodules} Nodule${b.nodules === 1 ? '' : 's'}` : '';
  if (rares.length) { st.toast(`New ${BADGE_TIERS[rares[0].tier]} badge: ${rares[0].name}${nod}`); Sound.fresh(); }
  else if (b.fresh.size >= 1) { st.toast((b.fresh.size === 1 ? `New badge: ${[...b.fresh][0]}` : `${b.fresh.size} new badges`) + nod); Sound.fresh(); }
  if (b.best) st.toast(`New best at depth ${r.d}: ${fmt(r.total)} EP`);
  b.doneSets.forEach(x => { st.toast(`Set complete: ${x.name}`); Sound.fanfareSet(); });
  const h = b.hooks;
  if (h.fever === 'start') { st.toast(`FEVER: MULT ×${PACING.fever.mult} while the heat holds`); Sound.stinger(4); }
  if (h.fever === 'end') st.toast('Fever cooled');
  if (h.crate) { st.toast('Flotsam! A crate drifted down: press C to open it'); st.V.drop = (st.V.drop || 0) + 1; Sound.blip(2); }
  h.ended.forEach(id => st.toast(`${TONIC_NAME[id]} wore off`));
  b.contracts.forEach(c => { st.toast(`Contract done: ${contractText(c)}. ${rewardText(c.reward)}`); Sound.fanfareSet(); });
  for (const e of b.events) {
    if (e.type === 'digit') st.toast(`Reel ${e.depth} added: ${TIERS[e.depth - 1].zone}. +${opensAt(e.depth)} badges opened`);
    if (e.type === 'max') st.toast(`Level ${LEVELS}. Resurface is coming: trade this dive for Pressure and dive again faster`);
  }
}

/** The roll's XP climbs into the level bar, then each level-up plays in turn. Skip, or a hidden tab, jumps to the end. */
let gainKey = 0;
async function climb(b: Breakdown, speed: RunSpeed) {
  const { V, G, Reel } = st;
  const T = speed === 'instant' ? null : DESCENT[speed], root = document.documentElement.style;
  if (T) { root.setProperty('--climb-ms', T.climb + 'ms'); root.setProperty('--fill-ms', T.fill + 'ms'); root.setProperty('--enter-ms', T.enter + 'ms'); }
  let p = b.before;
  if (T && !G.skip) {
    V.gain = { key: ++gainKey, xp: b.xp }; st.emit();
    await st.wait(T.climb);
    for (const e of b.events) {
      if (G.skip) break;
      showLvl({ ...p, xp: TABLE[p.level - 1].end }, false); st.emit();
      await st.wait(T.fill);
      if (G.skip) break;
      if (e.type !== 'max') { p = { level: e.level, depth: e.depth, xp: TABLE[e.level - 1].start }; showLvl(p, true); }
      await levelMoment(e, T);
    }
  }
  if (Reel.count() !== reelsAt(D.run.depth)) { Reel.setCount(reelsAt(D.run.depth)); Reel.setNow(G.lastResult?.n ?? 0); }
  V.reelDepth = D.run.depth;
  V.gain = null; showLvl(D.run, !T || G.skip); st.emit();
}
const AMBER = '#ffd277', gold = () => TIERS[6].color;
async function levelMoment(e: LevelEvent, T: (typeof DESCENT)['show']) {
  const { Reel, Scene, Sound, FX } = st;
  const lvl = st.$('lvl').getBoundingClientRect(), x = lvl.left + lvl.width / 2, y = lvl.top + lvl.height / 2;
  if (e.type === 'level') {
    st.flashText(`Level ${e.level}`, AMBER); st.bump('lvl'); Sound.fresh(); Sound.ping(4, 2);
    FX.burst(x, y, AMBER, 24, 3.5); Scene.ping(); st.emit();
    await st.wait(T.level);
  } else if (e.type === 'digit') {
    const t = TIERS[e.depth - 1];
    Reel.setCount(reelsAt(e.depth), true); Reel.setNow(st.G.lastResult?.n ?? 0); st.V.reelDepth = e.depth;
    st.setTier(t.color); Reel.tint(t.color);
    st.flashText(t.zone, t.color, true); st.bump('lvl');
    Sound.plunge(); Sound.sonar(e.depth - .5, Math.min(6, e.depth + 1)); Sound.stinger(Math.min(5, e.depth));
    const q = st.$('reels').getBoundingClientRect();
    FX.burst(q.left + q.width / 2, q.top + q.height / 2, t.color, 50 + e.depth * 12, 5 + e.depth); st.shake(2 + e.depth, 520);
    Scene.sink(e.depth - 1, 4); Scene.ping(); st.emit();
    await st.wait(T.digit);
  } else {
    st.flashText(`Level ${LEVELS}`, gold(), true); Sound.fanfareSet(); FX.burst(x, y, gold(), 80, 7); st.shake(4, 500); Scene.ping(); st.emit();
    await st.wait(T.digit);
  }
}

/* ---------- The resting console ---------- */
export function rest() {
  const { V, Reel, Scene } = st;
  V.now = null; V.gain = null; V.xpline = null; V.ghost = null; V.fire = null; V.mull = null; V.near = null; Reel.highlight(0, null);
  fillContracts(D, LIVE.rng, typicalXp(D));
  Reel.setCount(reelsAt(D.run.depth)); V.reelDepth = D.run.depth; st.refreshStats(); showLvl(D.run, true); syncHud();
  applyHeld();
  const last = D.meta.last;
  if (last) {
    const r = scoreAt(last.n, last.d);
    r.u = leadU(D.run.xp, D.run.depth); r.fm = Math.round(fathoms(r.u));
    st.useFloors(r.d);
    Reel.setNow(r.n); st.setHex(r.n); st.setEP(r.total); Scene.sink(r.u, 8); st.showFinal(r);
    V.haulTitle = 'Last roll';
    V.haul = { rows: st.rows(byEpDesc(r), () => false, false, x => !isLicensed(D, x.name)), outranked: r.outranked };
  } else {
    st.useFloors(D.run.depth);
    Reel.setNow(0); Reel.allOff(); st.setHex(null); st.setEP(0); Scene.sink(leadU(D.run.xp, D.run.depth), 8);
    st.setTier('var(--ink)'); Reel.tint('var(--amber)'); Scene.tierNow = 0;
    V.haulTitle = 'Descent'; V.haulCount = `Depth ${D.run.depth}`; V.haul = null;
    V.stamp = { text: '', mythic: false, hit: 0 }; V.meta = { text: `${D.run.depth === 1 ? 'One reel' : `${D.run.depth} reels`}: 0 to ${fmt(sizeAt(D.run.depth) - 1)}. Level up to add the next.` };
  }
}

/* ---------- Actions ---------- */
/** Buy the next level of a Winch Room upgrade. */
export function buy(id: ShopId) {
  if (st.G.busy || !buyShop(D, id)) return false;
  st.Sound.ui(); syncHud(); saveD(); st.emit();
  return true;
}
/** Buy a badge's licence, so it pays XP from the next roll on. */
export function licence(name: string) {
  if (st.G.busy) return false;
  const cost = licenceCost(D, name);
  if (!buyLicence(D, name)) { if (!isLicensed(D, name)) st.toast(`${name}: a licence costs ${fmtS(cost)} Salvage`); st.emit(); return false; }
  st.Sound.ui(); st.toast(`Licensed: ${name}. It pays XP from your next roll`);
  syncHud(); saveD();
  if (st.V.mode === 'descent') rest();
  st.emit();
  return true;
}
/* ---------- Holds ---------- */
/** Mark the locked reels. */
function applyHeld() { const d = D.run.depth; st.Reel.setHeld(Array.from({ length: reelsAt(d) }, (_, i) => D.run.lock.includes(lockPos(d, i)))); }
/** Lock or unlock reel i (from the left) for the next press. Click a reel, or Shift+1 to Shift+7. */
export function lockReel(i: number) {
  const { G, V, Sound } = st;
  if (G.busy || V.pickOpen || V.mode !== 'descent') return false;
  const d = D.run.depth, pos = lockPos(d, i);
  if (pos < 0) { st.toast('The carry reel never holds'); st.emit(); return false; }
  if (!toggleLock(D, pos)) {
    st.toast(!D.run.holds ? 'No Hold charges. Every level-up grants one; the Clamp stores more'
      : lockLen(d) < 2 ? 'Holds need two reels: one always stays open'
      : D.meta.last?.d !== d ? 'Roll first: a hold keeps digits of your last roll at this depth'
      : 'One reel always stays open');
    st.emit(); return false;
  }
  Sound.ui(); applyHeld(); syncHud(); saveD(); st.emit();
  return true;
}

/* ---------- Flotsam crates ---------- */
let crateSeq = 0, crateTimers: number[] = [];
/** Open a waiting crate: it pays at once, and its 3-reel slot lands one reel at a time. C or a click. */
export function crate() {
  const { V, G, Sound } = st;
  if (V.crate) { if (V.crate.stopped >= 3) closeCrate(); return false; }
  if (G.busy || V.pickOpen || V.finish || V.mode !== 'descent') return false;
  if (V.drawer.open) st.closeDrawer();
  const c = openCrate(D, LIVE.rng);
  if (!c) { st.toast('No crates. Flotsam drifts down about one roll in 25'); st.emit(); return false; }
  saveD(); Sound.ui();
  const glyphs = c.reels.map(k => CRATE_GLYPH[k]);
  V.crate = { glyphs, stopped: 0, text: c.text, kind: c.kind, k: c.k, key: ++crateSeq };
  const fast = st.reduced ? 0 : 1;
  crateTimers = [0, 1, 2].map(i => window.setTimeout(() => {
    if (!V.crate) return;
    V.crate = { ...V.crate, stopped: i + 1 }; Sound.blip(i);
    if (i === 2) { (c.k === 3 ? Sound.fresh : Sound.ui)(); syncHud(); }
    st.emit();
  }, fast * (CRATE.spin + i * CRATE.stagger) + i * 60));
  syncHud(); st.emit();
  return true;
}
export function closeCrate() {
  crateTimers.forEach(clearTimeout); crateTimers = [];
  st.V.crate = null; syncHud(); st.emit();
}
/** Keys while the crate is open: any of Space, Enter, Esc or C lands it at once, then closes it. */
export function crateKey(e: KeyboardEvent) {
  const V = st.V;
  if (!V.crate || ![' ', 'Enter', 'Escape', 'c', 'C'].includes(e.key)) return;
  e.preventDefault();
  if (V.crate.stopped < 3) { crateTimers.forEach(clearTimeout); V.crate = { ...V.crate, stopped: 3 }; syncHud(); st.emit(); }
  else closeCrate();
}

/* ---------- Picks and the Rig ---------- */
/** Open the oldest waiting pick, if there is one and nothing else is busy. */
export function openPick() {
  const { V, G } = st;
  if (!D.run.picks.length || G.busy || V.finish || V.mode !== 'descent') return false;
  if (V.drawer.open) st.closeDrawer();
  V.pickOpen = true; st.Sound.ui(); st.emit();
  return true;
}
export function closePick() { st.V.pickOpen = false; st.emit(); }
/** Take card i of the open pick. The next waiting pick opens straight after. */
export function choose(i: number) {
  const c = takePick(D, i);
  if (!c) return false;
  const { Sound } = st;
  Sound.fresh();
  st.toast(c.t === 'module' ? `Module: ${MOD[c.id].name}${D.run.stash.includes(c.id) ? ' (Rig full: it waits in the stash)' : ''}`
    : c.t === 'licence' ? `Licensed: ${c.name}` : c.t === 'salvage' ? `+${fmtS(c.v)} Salvage` : `Run stat: ${statText(c.stat, c.v)}`);
  syncHud(); saveD();
  if (!D.run.picks.length) st.V.pickOpen = false;
  if (st.V.mode === 'descent' && !st.G.busy) rest();
  st.emit();
  return true;
}
export function reroll() {
  if (!rerollPick(D, LIVE.rng)) { st.toast(`A reroll costs ${PACING.picks.reroll} Nodule`); st.emit(); return false; }
  st.Sound.ui(); syncHud(); saveD(); st.emit();
  return true;
}
export const statText = (stat: string, v: number) => stat === 'luck' ? `+${v} Luck` : stat === 'mult' ? `+${v} MULT` : `+${Math.round(v * 100)}% Salvage`;
/** Keys while a pick is open: 1 to 3 take a card, R rerolls, Esc puts it off. */
export function pickKey(e: KeyboardEvent) {
  if (e.key >= '1' && e.key <= '3') { e.preventDefault(); choose(+e.key - 1); }
  else if (e.key === 'r' || e.key === 'R') reroll();
  else if (e.key === 'Escape') closePick();
  else if (e.key === ' ' || e.key === 'Enter') { if ((e.target as HTMLElement).tagName !== 'BUTTON') e.preventDefault(); }
}
/** The Rig shop shows offers once it's opened. */
export function rigOffers() { if (D.run.offers.length < PACING.rig.offers) { fillOffers(D, LIVE.rng); saveD(); st.emit(); } }
function rigDone(ok: boolean, fail: string) {
  if (!ok) { st.toast(fail); st.emit(); return false; }
  st.Sound.ui(); syncHud(); saveD();
  if (st.V.mode === 'descent' && !st.G.busy) rest();
  st.emit();
  return true;
}
export const rigBuy = (id: ModId) => !st.G.busy && rigDone(buyModule(D, id, LIVE.rng), 'Not enough Nodules');
export const rigReroll = () => !st.G.busy && rigDone(rerollOffers(D, LIVE.rng), `A reroll costs ${PACING.rig.reroll} Nodule`);
export const rigSlot = () => !st.G.busy && rigDone(buySlot(D), 'Not enough Nodules');
/** Swap a contract for a new one, for Salvage. */
export const rerollC = (id: number) => !st.G.busy && rigDone(rerollContract(D, id, LIVE.rng, typicalXp(D)), `A contract reroll costs ${PACING.contracts.reroll} Salvage`);
export const rigToggle = (id: ModId) => !st.G.busy && rigDone(toggleSlot(D, id), 'Every slot is full. Unslot a module first');

/** Pick a Descent speed; one the Winch hasn't unlocked yet is refused. */
export function setSpeed(v: DSpeed) {
  if (!speedsOf(D).includes(v)) { st.toast(v === 'fast' ? 'Fast unlocks at Winch level 5' : 'Turbo unlocks at Winch level 10'); st.emit(); return; }
  D.opts.speed = v; saveD(); st.emit();
}
export function wipe() {
  if (st.G.busy) return;
  D = freshSave(); saveDescentNow(D);
  if (st.V.mode === 'descent') rest();
  st.toast('Descent progress erased. Classic is untouched.');
  st.emit();
}
/** Dev and tests: put the dive `into` XP into a level. */
export function jump(level: number, into = 0) {
  if (st.G.busy) return;
  const row = TABLE[Math.min(TABLE.length, Math.max(1, level)) - 1];
  D.run.level = row.level; D.run.depth = row.depth; D.run.xp = row.start + Math.min(Math.max(0, into), row.req - 1); D.meta.last = null;
  saveDescentNow(D);
  if (st.V.mode === 'descent') rest();
  st.emit();
}
/** Dev and tests: hand out currencies and upgrades. */
export function give(o: { salvage?: number; pressure?: number; nodules?: number; shop?: Partial<Record<ShopId, number>>; licences?: string[] | 'all'; modules?: ModId[]; holds?: number; mulls?: number; bonusIn?: number; pity?: number; heat?: number; fever?: boolean; crates?: number; tonics?: Partial<Record<TonicId, number>> }) {
  // hook counters set exact values (for tests)
  if (o.bonusIn != null) D.run.bonusIn = Math.max(0, Math.min(bonusEvery(D) - 1, o.bonusIn));
  if (o.pity != null) D.run.pity = Math.max(0, Math.min(PACING.pity.hard - 1, o.pity));
  if (o.heat != null) D.run.heat = o.heat;
  if (o.fever != null) D.run.fever = o.fever;
  if (o.crates != null) D.run.crates = Math.min(PACING.flotsam.max, o.crates);
  if (o.tonics) Object.assign(D.run.tonics, o.tonics);
  if (o.salvage) D.run.salvage += o.salvage;
  // holds and mulls set the count (for tests), within the caps
  if (o.holds != null) D.run.holds = Math.max(0, Math.min(holdCap(D), o.holds));
  if (o.mulls != null) D.run.mulls = Math.max(0, Math.min(mullCap(D), o.mulls));
  if (o.nodules) D.meta.nodules += o.nodules;
  if (o.modules) { D.run.modules = o.modules.filter(id => MOD[id]).slice(0, slotsOf(D)); D.run.stash = D.run.stash.filter(id => !D.run.modules.includes(id)); }
  if (o.licences) (o.licences === 'all' ? [...BY_NAME.keys()] : o.licences).forEach(n => BY_NAME.has(n) && grantLicence(D, n));
  if (o.pressure) { D.meta.pressure += o.pressure; D.meta.pressureEarned += o.pressure; }
  if (o.shop) Object.assign(D.run.shop, o.shop);
  saveDescentNow(D); syncHud();
  if (st.V.mode === 'descent' && !st.G.busy) rest();
  st.emit();
}
export type { Badge };
