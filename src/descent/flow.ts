/* Descent's game loop: sound a number, spin, reveal, then climb the level bar with everything the roll
   paid. The rules live in the pure modules (sounding, settle, economy); this file only animates them.
   The controller hands over its engines and helpers once at start through `initFlow`, so nothing here
   imports the controller's values and there is no import cycle. */
import { TIERS, BADGE_TIERS, BY_NAME, fmt, fathoms, badgeColor, type Badge } from '../game/score';
import { highlight } from '../game/highlights';
import { REELS, TENSE, DESCENT, dHold, dCount, dReveal, type DSpeed, type RunSpeed } from '../game/timing';
import { scoreAt, tierAt, rollAt, reelsAt, sizeAt, opensAt, type DResult } from './score';
import { TABLE, LEVELS, bar, maxed, leadU, rowAt, trenchOf, trenchFm, type LevelEvent, type Progress } from './levels';
import { loadDescent, saveDescent, saveDescentNow, migrated } from './save';
import { freshSave, hullHas, diveAt, type DSave, type ShopId, type HullId } from './state';
import { resurface as resurfaceD, resurfaceGain, buyHull, NODE, hullCost, levelCap } from './prestige';
import { startExp, drawExp, recordExp, endExp, buyGear, leaveShop, quotaOf, progressOf, activeBoss, clearedOf, BOSS } from './expedition';
import type { GearId, ExpEnd } from './state';
import { away, autoEvery, type Logbook } from './offline';
import { CURRENTS } from './currents';
import { BEAST } from './bestiary';
import { dayNo, syncDay, drawDaily, recordDaily, toggleDailyLock, dailyDone, dailyTotal, holdsLeft, type DailyReward } from './daily';
import { buyShop, buyLicence, grantLicence, licenceCost, isLicensed, speedOf, speedsOf, winchFactor, luckOf, fmtS } from './economy';
import { chooseNumber, type Dice, type Sounding } from './sounding';
import { settleRoll, multOf, termsFor, typicalXp, type Breakdown, type Term } from './settle';
import { fireText, MOD, type ModId } from './modules';
import { takePick, rerollPick, fillOffers, buyModule, rerollOffers, buySlot, toggleSlot, slotsOf } from './picks';
import { spendHold, toggleLock, lockPos, lockLen, reelOf, holdCap, mullCap } from './holds';
import { isBonus, bonusEvery, luckNow, pityNext, openCrate, nearMiss, CRATE_GLYPH, TONIC_NAME, type CrateKind } from './hooks';
import { TONIC_IDS, type TonicId, type CurrentId } from './state';
import { CRATE, AUTO } from '../game/timing';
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
  // Time away: offline sounding and slack water, settled before the first rest() draws the dive
  const gone = D.meta.seen ? (Date.now() - D.meta.seen) / 1000 : 0, lb = gone > 0 ? away(D, gone, LIVE) : null;
  if (lb) { st.V.logbook = lb; saveDescentNow(D); }
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt) { const s = (Date.now() - hiddenAt) / 1000; hiddenAt = 0; returned(s); }
  });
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
  /** Pressure held and what resurfacing now would pay, dives so far, whether the Auto-sounder is owned, the
      depth rolled at and the deepest opened, and slack-water rolls left */
  pressure: number; gain: number; dives: number; autoOwned: boolean; at: number; depth: number; slack: number;
  /** the current running and its seconds of play left */ current: { id: string; name: string; what: string; left: number; c: number } | null;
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
    current: D.run.current ? { ...CURRENTS[D.run.current], left: Math.ceil(D.run.curLeft) } : null,
    pressure: D.meta.pressure, gain: resurfaceGain(D), dives: D.meta.dives, autoOwned: hullHas(D.meta, 'auto'), at: diveAt(D), depth: D.run.depth, slack: D.meta.slack,
  };
  st.V.dh.luck = luckNow(D);
  document.documentElement.classList.toggle('fever', st.V.mode === 'descent' && D.run.fever);
  const cur = st.V.mode === 'descent' && !st.V.session ? D.run.current : null;
  if (cur) document.documentElement.dataset.current = cur; else delete document.documentElement.dataset.current;
}
const trenchOn = () => hullHas(D.meta, 'trench');
function showLvl(p: Progress, snap: boolean) { st.V.lvl = { ...bar(p), level: p.level, depth: p.depth, maxed: maxed(p, levelCap(D.meta)), snap, trench: trenchOn() }; }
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
  const d = preview && depth ? depth : diveAt(D);
  if (Reel.count() !== reelsAt(d)) Reel.setCount(reelsAt(d));
  V.reelDepth = d; st.useFloors(d);
  const now = performance.now(), dt = lastPress ? Math.min(30, (now - lastPress) / 1000) : 0;
  if (!preview) lastPress = now;
  // A lock spends its Hold charge on this press: the locked digits stay and only the open reels roll.
  const held = force == null && !preview ? spendHold(D) : null;
  const bonus = force == null && !preview && isBonus(D);
  if (held) Reel.setHeld(held.split('').map((c, i) => [reelOf(d, i), c !== '_'] as const).reduce<boolean[]>((m, [k, v]) => { m[k] = v; return m; }, []));
  else if (!preview) Reel.setHeld([]);
  let snd: Sounding = force != null ? { n: force, r: scoreAt(force, d), ghosts: [], luck: 1 } : chooseNumber(D, d, LIVE, held);
  // The Auto-sounder plays fast, except for rolls of the tier it was told to show in full.
  const byAuto = auto && force == null && !preview;
  const speed: RunSpeed = document.hidden ? 'instant' : byAuto ? (snd.r.tier >= D.opts.autoShow ? 'show' : D.run.tonics.tide > 0 ? 'turbo' : speedsOf(D).at(-1)!) : speedOf(D);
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
    snd = await spinIn(snd, d, speed, held, force == null && !preview && !byAuto);
  }
  const r = snd.r, n = snd.n;
  // Settle once the number is final, then animate what it paid. A replay settles a throwaway copy so its XP line still shows.
  const b = settleRoll(preview ? structuredClone(D) : D, r, { dt, rng: LIVE.rng });
  if (!preview) last = b;
  // The lead sinks with the XP the roll pays, so unknown signals don't move it.
  const zoneOf = (paid: number) => leadU(b.before.xp + (preview ? 0 : paid * b.mult), preview ? d : b.before.depth, trenchOn());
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
async function reveal(b: Pick<Breakdown, 'r' | 'lic' | 'fresh'> & { mult?: number; terms?: Term[] }, speed: DSpeed, zoneOf: (paid: number) => number) {
  const { V, G, Reel, Scene, Sound, FX } = st, r = b.r;
  const R = dReveal(speed), show = speed === 'show', order = r.paid.slice().sort((a, c) => a.ep - c.ep);
  const held = (x: Badge) => b.lic.has(x.name) ? x.tier : 0, wf = winchFactor(D), commons = order.filter(x => held(x) === 0).length;
  // Blackout: the badges stay hidden (no name, no lit digits) until the reveal ends
  const dark = !!b.terms?.some(t => t.src === 'Blackout');
  let running = 0, paid = 0, tierNow = 0, i = 0;
  if (R.lead && !G.skip) await st.wait(R.lead * wf);
  for (const badge of order) {
    if (G.skip) return;
    const lic = b.lic.has(badge.name);
    running += badge.ep; if (lic) paid += badge.ep;
    const isNew = b.fresh.has(badge.name) && !G.preview, color = badgeColor(badge.ep), hl = highlight(badge.name, r.n);
    V.now = dark ? null : { key: st.nowKey(), b: badge, isNew, style: hl.style, ...(lic ? {} : { unknown: true }) };
    V.haul = { rows: [...st.rows([badge], () => isNew, true, () => !lic).map(x => dark ? { ...x, hidden: true } : x), ...V.haul!.rows], outranked: [] };
    if (b.mult != null) V.xpline = { base: paid, mult: b.mult, xp: Math.round(paid * b.mult) };
    st.emit();
    const at = dark ? (() => { const q = st.$('reels').getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; })() : Reel.highlight(r.n, hl, lic ? color : 'var(--dim)');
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
  if (!preview && !instant && b.beast) { const bs = BEAST[b.beast.id]; Scene.spawn(bs.art, bs.name, TIERS[Math.min(6, bs.zone)].color, b.beast.first ? 12000 : 8000); }
  if (!preview) { notify(b); saveD(); }
  st.emit();
  if (!preview) await climb(b, speed);
  if (!preview) applyHeld();
  syncHud(); G.busy = false; V.rollLabel = 'Roll';
  st.emit();
  if (r.tier === 6 && !instant && !preview) await st.mythicCard(r);
  if (b.picks && !instant && !preview && !auto) openPick();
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
  if (b.current.end) st.toast(`${CURRENTS[b.current.end].name} has passed`);
  if (b.current.start) { const c = CURRENTS[b.current.start]; st.toast(`Current: ${c.name} for ${PACING.currents.dur} s of play: ${c.what}`); Sound.sonar(.5, 3); st.Scene.ping(); }
  if (b.beast?.first) { st.toast(`Bestiary: ${BEAST[b.beast.id].name} sighted. +${PACING.bestiary.nodules} Nodules`); Sound.ping(5, 3); }
  if (b.beast?.done) { st.toast(`Zone complete: ${TIERS[b.beast.done - 1].zone}. ${PACING.bestiary.perks[b.beast.done - 1].text}, for good`); Sound.fanfareSet(); }
  for (const e of b.events) {
    if (e.type === 'digit') st.toast(`Reel ${e.depth} added: ${TIERS[e.depth - 1].zone}. +${opensAt(e.depth)} badges opened`);
    if (e.type === 'max') st.toast(`Level ${LEVELS}: the dive is as deep as it goes. Resurface (U) to turn it into Pressure${hullHas(D.meta, 'trench') ? '' : ', or open the Trench in the Hull'}`);
    if (e.type === 'trench') st.toast(`Trench ${trenchOf(e.level)}: ${fmt(trenchFm(e.level))} fathoms. +${PACING.trench.pressure} Pressure`);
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
      showLvl({ ...p, xp: rowAt(p.level).end }, false); st.emit();
      await st.wait(T.fill);
      if (G.skip) break;
      if (e.type !== 'max') { p = { level: e.level, depth: e.depth, xp: rowAt(e.level).start }; showLvl(p, true); }
      await levelMoment(e, T);
    }
  }
  const at = diveAt(D);
  if (Reel.count() !== reelsAt(at)) { Reel.setCount(reelsAt(at)); Reel.setNow(G.lastResult?.n ?? 0); }
  V.reelDepth = at;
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
  } else if (e.type === 'trench') {
    const t = TIERS[6];
    st.flashText(`Trench ${trenchOf(e.level)}`, t.color, true); st.bump('lvl');
    Sound.plunge(); Sound.sonar(6.5, 6); FX.burst(x, y, t.color, 40, 5); st.shake(2.5, 400); Scene.ping(); st.emit();
    await st.wait(T.level);
  } else {
    st.flashText(`Level ${LEVELS}`, gold(), true); Sound.fanfareSet(); FX.burst(x, y, gold(), 80, 7); st.shake(4, 500); Scene.ping(); st.emit();
    await st.wait(T.digit);
  }
}

/* ---------- The resting console ---------- */
export function rest(): void {
  if (st.V.session === 'daily') return restDaily();
  if (st.V.session === 'exp') return restExp();
  const { V, Reel, Scene } = st;
  V.now = null; V.gain = null; V.xpline = null; V.ghost = null; V.fire = null; V.mull = null; V.near = null; Reel.highlight(0, null);
  fillContracts(D, LIVE.rng, typicalXp(D));
  const at = diveAt(D);
  Reel.setCount(reelsAt(at)); V.reelDepth = at; st.refreshStats(); showLvl(D.run, true); syncHud();
  applyHeld();
  // the last roll, unless the depth selector now rolls fewer reels than it had
  const last = D.meta.last && D.meta.last.d <= at ? D.meta.last : null;
  if (last) {
    const r = scoreAt(last.n, last.d);
    r.u = leadU(D.run.xp, D.run.depth, trenchOn()); r.fm = trenchOf(D.run.level) && trenchOn() ? trenchFm(D.run.level) : Math.round(fathoms(r.u));
    st.useFloors(r.d);
    Reel.setNow(r.n); st.setHex(r.n); st.setEP(r.total); Scene.sink(r.u, 8); st.showFinal(r);
    V.haulTitle = 'Last roll';
    V.haul = { rows: st.rows(byEpDesc(r), () => false, false, x => !isLicensed(D, x.name)), outranked: r.outranked };
  } else {
    st.useFloors(at);
    Reel.setNow(0); Reel.allOff(); st.setHex(null); st.setEP(0); Scene.sink(leadU(D.run.xp, D.run.depth, trenchOn()), 8);
    st.setTier('var(--ink)'); Reel.tint('var(--amber)'); Scene.tierNow = 0;
    V.haulTitle = 'Descent'; V.haulCount = `Depth ${at}`; V.haul = null;
    V.stamp = { text: '', mythic: false, hit: 0 }; V.meta = { text: at < D.run.depth ? `Rolling at depth ${at}: 0 to ${fmt(sizeAt(at) - 1)}.` : `${at === 1 ? 'One reel' : `${at} reels`}: 0 to ${fmt(sizeAt(at) - 1)}. Level up to add the next.` };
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
function applyHeld() { const d = diveAt(D); st.Reel.setHeld(Array.from({ length: reelsAt(d) }, (_, i) => D.run.lock.includes(lockPos(d, i)))); }
/** Lock or unlock reel i (from the left) for the next press. Click a reel, or Shift+1 to Shift+7. */
export function lockReel(i: number) {
  const { G, V, Sound } = st;
  if (G.busy || V.pickOpen || V.mode !== 'descent') return false;
  if (V.session === 'daily') return lockDaily(i);
  if (V.session === 'exp') { st.toast('Expeditions have no Holds'); st.emit(); return false; }
  const d = diveAt(D), pos = lockPos(d, i);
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

/* ---------- Resurface and the Hull ---------- */
/** End the dive for its Pressure. The Hull pane asks first. */
export function resurface() {
  const { G, Sound, Scene, FX } = st;
  if (G.busy) return 0;
  const g = resurfaceD(D);
  if (!g) { st.toast('Not yet: a dive pays its first Pressure at 1,000,000 XP'); st.emit(); return 0; }
  setAuto(false); st.V.pickOpen = false; st.G.lastResult = null; saveDescentNow(D);
  if (st.V.drawer.open) st.closeDrawer();
  st.toast(`Resurfaced: +${g} Pressure. Every Pressure you've earned adds ${PACING.pressureXp * 100}% to MULT for good, and the Hull (U) spends it`);
  Sound.fanfareSet(); Scene.sink(0, 3); Scene.ping();
  if (!st.reduced) { const q = st.$('reels').getBoundingClientRect(); FX.burst(q.left + q.width / 2, q.top + q.height / 2, AMBER, 70, 6); }
  st.flashText('Surface', AMBER, true);
  if (st.V.mode === 'descent') rest();
  st.emit();
  return g;
}
/** Buy a Hull node with Pressure. */
export function hullBuy(id: HullId) {
  if (st.G.busy || !buyHull(D.meta, id)) { st.toast(`${NODE[id].name} costs ${hullCost(id)} Pressure`); st.emit(); return false; }
  st.Sound.fresh(); st.toast(`Hull: ${NODE[id].name}`); syncHud(); saveDescentNow(D);
  if (st.V.mode === 'descent' && !st.G.busy) rest();
  st.emit();
  return true;
}
/** The depth selector: roll at depth `d` (0 or the deepest opened: the deepest). */
export function setAt(d: number) {
  if (st.G.busy || !hullHas(D.meta, 'selector')) return false;
  D.run.at = d >= 1 && d < D.run.depth ? d : 0; D.run.lock = [];
  st.Sound.ui(); saveD();
  if (st.V.mode === 'descent') rest();
  st.emit();
  return true;
}
/** Which tiers the Auto-sounder still shows in full (7: none). */
export function setAutoShow(t: number) { D.opts.autoShow = Math.max(0, Math.min(7, t)); saveD(); st.emit(); }

/* ---------- The Auto-sounder ---------- */
let auto = false, autoT = 0;
export const autoOn = () => auto;
/** Turn the Auto-sounder on or off. It pauses while a panel, pick or crate is open, or the tab is hidden. */
export function setAuto(on: boolean) {
  if (on && !hullHas(D.meta, 'auto')) { st.toast('The Auto-sounder is a Hull node, in the Winch branch (U)'); st.emit(); return false; }
  if (auto === on) return true;
  auto = on; st.V.auto = on; clearTimeout(autoT);
  st.toast(on ? `Auto-sounder on: a roll every ${autoEvery(D)} s. A stops it` : 'Auto-sounder off'); st.Sound.ui();
  if (on) autoTick();
  st.emit();
  return true;
}
function autoLater(ms: number) { clearTimeout(autoT); if (auto) autoT = window.setTimeout(autoTick, ms); }
async function autoTick() {
  const { V, G } = st;
  if (!auto) return;
  if (V.mode !== 'descent') { setAuto(false); return; }
  if (document.hidden || G.busy || V.pickOpen || V.crate || V.finish || V.drawer.open || V.logbook || V.session) { autoLater(AUTO.gap * 2); return; }
  const t0 = performance.now();
  await play();
  autoLater(Math.max(AUTO.gap, autoEvery(D) * 1000 - (performance.now() - t0)));
}

/* ---------- Time away ---------- */
/** Settle time away (offline sounding and slack water) and open the Logbook. Tests pass the seconds. */
export function returned(seconds: number): Logbook | null {
  if (st.G.busy) { setTimeout(() => returned(seconds), 500); return null; }
  const lb = away(D, seconds, LIVE);
  if (!lb) return null;
  saveDescentNow(D); st.V.logbook = lb; syncHud();
  if (st.V.mode === 'descent') rest();
  st.emit();
  return lb;
}
export function closeLogbook() { st.V.logbook = null; st.emit(); }

/* ---------- Sessions: the Daily Sounding and Expeditions ---------- */
/** A session roll: the spin, the full reveal of every badge (all licensed, plain EP) and the result. Nothing
    is paid into the dive. */
async function soundSession(r: DResult, speed: RunSpeed, title: string, text: string) {
  const { V, G, Reel, Scene, Sound } = st, n = r.n, d = r.d;
  st.setTier('var(--ink)'); Reel.tint('var(--amber)'); Scene.tierNow = 0;
  V.rollLabel = speed === 'instant' ? 'Roll' : 'Skip'; V.haulTitle = title; V.haulCount = '';
  V.stamp = { text: '', mythic: false, hit: 0 }; V.xpline = null; V.ghost = null; V.near = null;
  const b = { r, lic: new Set(r.paid.map(x => x.name)), fresh: new Set<string>() };
  if (speed !== 'instant') {
    V.haul = { rows: [], outranked: [] }; st.tweenEP(0, 0);
    V.meta = { text }; st.emit();
    Scene.sink(d - 1, speed === 'show' ? 7 : 16);
    if (speed === 'show') Sound.press();
    Sound.music?.cue({ type: 'press', speed: musicSpeed(speed) });
    const cfg = REELS[speed];
    st.scrambleHex(sizeAt(d));
    await Reel.spin(n, { spinMs: cfg.spin, stagger: cfg.stagger, tense: speed === 'show' ? TENSE[r.tier] : 0, skip: () => G.skip });
    st.setHex(n);
    Scene.sink(d - 1 + .05, 6); if (speed === 'show' && !G.skip) Sound.plunge();
    await reveal(b, speed, () => r.u);
    Reel.highlight(n, null); V.now = null;
    if (G.skip) st.tweenEP(r.total, 0);
  } else { Reel.setNow(n); st.setHex(n); }
  if (speed !== 'instant') Sound.music?.cue({ type: 'result', tier: r.tier, u: r.u, best: false, fresh: 0, sets: 0, firstTier: false, speed: musicSpeed(speed), preview: true });
  V.haul = { rows: st.rows(byEpDesc(r), () => false, false), outranked: r.outranked };
  Scene.sink(r.u, speed === 'instant' ? 30 : 5); st.tweenEP(r.total, speed === 'instant' || G.skip ? 0 : 120);
  st.showFinal(r); st.celebrate(r, speed);
}

/* ---------- The Daily Sounding ---------- */
/** Today's day number; tests can pin it. */
let dayPin: number | null = null;
export const today = () => dayPin ?? dayNo();
export function pinDay(no: number | null) { dayPin = no; syncDay(D, today()); st.emit(); }
/** Open today's page: the console turns to depth 6 and Space sounds the next daily number. A finished day
    shows its results in the Dives tab instead. */
export function startDaily() {
  const { V, G } = st;
  if (G.busy || V.mode !== 'descent') return false;
  syncDay(D, today()); saveD();
  if (dailyDone(D)) { st.openDrawer('dives'); return false; }
  if (V.drawer.open) st.closeDrawer();
  V.session = 'daily'; st.Sound.ui(); rest(); st.emit();
  return true;
}
/** Back to the dive. Today's page keeps its rolls. */
export function leaveDaily() {
  if (st.G.busy || st.V.session !== 'daily') return false;
  st.V.session = null; D.meta.daily.lock = []; st.Reel.setHeld([]); rest(); st.emit();
  return true;
}
function restDaily() {
  const { V, Reel, Scene } = st, dl = D.meta.daily, last = dl.rolls[dl.rolls.length - 1];
  V.now = null; V.gain = null; V.xpline = null; V.ghost = null; V.fire = null; V.mull = null; V.near = null; Reel.highlight(0, null);
  Reel.setCount(reelsAt(6)); V.reelDepth = 6; st.useFloors(6); syncHud();
  Reel.setHeld(Array.from({ length: reelsAt(6) }, (_, i) => dl.lock.includes(lockPos(6, i))));
  V.haulTitle = `Daily #${dl.no}`;
  if (last) {
    const r = scoreAt(last.n, 6);
    Reel.setNow(r.n); st.setHex(r.n); st.setEP(r.total); Scene.sink(r.u, 8); st.showFinal(r);
    V.haul = { rows: st.rows(byEpDesc(r), () => false, false), outranked: r.outranked };
  } else {
    Reel.setNow(0); Reel.allOff(); st.setHex(null); st.setEP(0); Scene.sink(0, 8);
    st.setTier('var(--ink)'); Reel.tint('var(--amber)'); Scene.tierNow = 0; V.haul = null;
    V.stamp = { text: '', mythic: false, hit: 0 };
  }
  V.haulCount = `${dl.rolls.length}/${PACING.daily.rolls} rolled`;
  V.meta = { text: `Daily Sounding #${dl.no}: ${PACING.daily.rolls} numbers, the same for everyone today. ${holdsLeft(D)} Hold${holdsLeft(D) === 1 ? '' : 's'} left; click reels to lock digits. Esc goes back to the dive.` };
}
function lockDaily(i: number) {
  const pos = lockPos(6, i);
  if (pos < 0) { st.toast('The carry reel never holds'); st.emit(); return false; }
  if (!toggleDailyLock(D, pos)) {
    st.toast(!D.meta.daily.rolls.length ? 'Roll first: a hold keeps digits of your last daily number' : holdsLeft(D) <= 0 ? `All ${PACING.daily.holds} of today's Holds are spent` : 'One reel always stays open');
    st.emit(); return false;
  }
  st.Sound.ui(); restDaily(); saveD(); st.emit();
  return true;
}
/** Sound the next daily number with the full reveal. Plain EP, every badge licensed, nothing paid into the dive. */
export async function playDaily() {
  const { V, G, Reel, Sound } = st;
  if (G.busy || V.session !== 'daily') return;
  syncDay(D, today());
  if (dailyDone(D)) { leaveDaily(); st.openDrawer('dives'); return; }
  G.busy = true; G.skip = false; G.preview = true; Sound.init();
  const { n, held } = drawDaily(D), r = scoreAt(n, 6), i = D.meta.daily.rolls.length;
  Reel.setHeld(held ? held.split('').map((c, k) => [reelOf(6, k), c !== '_'] as const).reduce<boolean[]>((m, [k, v]) => { m[k] = v; return m; }, []) : []);
  const speed: RunSpeed = document.hidden ? 'instant' : speedOf(D);
  await soundSession(r, speed, `Daily #${D.meta.daily.no} · ${i + 1}/${PACING.daily.rolls}`, held ? `Holding ${held.replace(/_/g, '?')}...` : `Daily sounding ${i + 1} of ${PACING.daily.rolls}...`);
  const rw = recordDaily(D, r, held, LIVE.rng);
  saveDescentNow(D);
  V.haulTitle = `Daily #${D.meta.daily.no} · ${i + 1}/${PACING.daily.rolls}`;
  G.busy = false; G.preview = false; V.rollLabel = 'Roll'; G.lastResult = r;
  st.emit();
  if (r.tier === 6 && speed !== 'instant') await st.mythicCard(r);
  if (rw) dailyFinished(rw);
}
/** The tenth roll: pay the streak, then show the results and the share line. */
function dailyFinished(rw: DailyReward) {
  const { Sound } = st;
  st.toast(`Daily #${D.meta.daily.no}: ${fmt(dailyTotal(D))} EP. Streak ${rw.streak}${rw.kept ? ' (a freeze kept it)' : ''}: +${rw.nodules} Nodules${rw.module ? `, ${MOD[rw.module].name}` : ''}${rw.freeze ? ', a streak freeze' : ''}`);
  Sound.fanfareSet();
  st.V.session = null; syncHud(); rest();
  st.openDrawer('dives');
}

/* ---------- Expeditions ---------- */
/** Start an Expedition with a charter, or go back to the one under way: the console turns to its depth. */
export function startExpedition() {
  const { V, G } = st;
  if (G.busy || V.mode !== 'descent' || V.session === 'daily') return false;
  if (!D.meta.exp) {
    if (!startExp(D)) { st.toast('No charter: each Resurface earns one'); st.emit(); return false; }
    saveD(); st.Sound.stinger(2);
  }
  if (D.meta.exp!.shop) { st.openDrawer('dives'); return false; }
  if (V.drawer.open) st.closeDrawer();
  V.session = 'exp'; st.Reel.setHeld([]); rest(); st.emit();
  return true;
}
/** Back to the dive; the Expedition waits. */
export function leaveExp() {
  if (st.G.busy || st.V.session !== 'exp') return false;
  st.V.session = null; rest(); st.emit();
  return true;
}
/** Leave whichever session is running (Esc, or switching to Classic). */
export const leaveSession = () => st.V.session === 'exp' ? leaveExp() : leaveDaily();
function restExp(): void {
  const { V, Reel, Scene } = st, e = D.meta.exp;
  if (!e) { V.session = null; rest(); return; }
  V.now = null; V.gain = null; V.xpline = null; V.ghost = null; V.fire = null; V.mull = null; V.near = null; Reel.highlight(0, null);
  Reel.setCount(reelsAt(e.depth)); V.reelDepth = e.depth; st.useFloors(e.depth); syncHud();
  Reel.setNow(0); Reel.allOff(); st.setHex(null); st.setEP(0); Scene.sink(e.depth - 1, 8);
  st.setTier('var(--ink)'); Reel.tint('var(--amber)'); Scene.tierNow = 0; V.haul = null;
  V.stamp = { text: '', mythic: false, hit: 0 };
  V.haulTitle = `Expedition · checkpoint ${e.cp}`; V.haulCount = `${e.o2} O2`;
  const boss = activeBoss(e);
  V.meta = { text: `Checkpoint ${e.cp} at depth ${e.depth}: ${fmt(quotaOf(e.cp, e.depth))} EP with ${e.o2} oxygen.${boss ? ` Boss: ${BOSS[boss].name} ${BOSS[boss].what}.` : ''} Esc goes back to the dive.` };
}
/** Sound the next Expedition number. Clearing a checkpoint opens the gear shop; running out of air ends it. */
export async function playExp() {
  const { V, G, Sound } = st, e = D.meta.exp;
  if (G.busy || V.session !== 'exp') return;
  if (!e) { leaveExp(); return; }
  if (e.shop) { st.toast('The shop is open: buy gear, then Continue'); st.openDrawer('dives'); st.emit(); return; }
  G.busy = true; G.skip = false; G.preview = true; Sound.init();
  const r = drawExp(e, LIVE.rng), cp = e.cp, quota = quotaOf(e.cp, e.depth);
  const speed: RunSpeed = document.hidden ? 'instant' : speedOf(D);
  await soundSession(r, speed, `Expedition · checkpoint ${cp}`, `Checkpoint ${cp}: ${fmt(progressOf(e))} / ${fmt(quota)} EP...`);
  const stp = recordExp(D, r)!;
  saveDescentNow(D);
  G.busy = false; G.preview = false; V.rollLabel = 'Roll'; G.lastResult = r;
  if (stp.boss === 'crush' && !stp.pay) st.toast('Crush Depth: a Trash or Common roll pays nothing');
  const x = D.meta.exp;
  if (x) { V.haulCount = `${x.o2} O2`; V.meta = { text: stp.cleared ? `Checkpoint ${cp} cleared.` : `Checkpoint ${cp}: ${fmt(progressOf(x))} / ${fmt(quota)} EP · ${x.o2} oxygen left.` }; }
  syncHud(); st.emit();
  if (r.tier === 6 && speed !== 'instant') await st.mythicCard(r);
  if (stp.cleared && x) {
    st.toast(`Checkpoint ${cp} cleared: +${stp.scrip} Scrip, +${PACING.expedition.refill} oxygen${x.depth > r.d ? `, reel ${x.depth}` : ''}. The gear shop is open`);
    Sound.fanfareSet(); st.openDrawer('dives');
  } else if (stp.end) expEnded(stp.end);
}
/** Surface early: end the Expedition and collect for the checkpoints cleared. */
export function surfaceExp() {
  if (st.G.busy || !D.meta.exp) return null;
  const end = endExp(D); saveDescentNow(D);
  if (end) expEnded(end);
  return end;
}
function expEnded(end: ExpEnd) {
  st.toast(`Expedition over: ${end.cleared} checkpoint${end.cleared === 1 ? '' : 's'} cleared. +${end.pressure} Pressure, +${end.nodules} Nodules`);
  st.Sound.sonar(.5, 2);
  st.V.session = null; syncHud(); rest();
  st.openDrawer('dives'); st.emit();
}
/** Buy gear in the shop between checkpoints. */
export function expBuy(id: GearId) {
  if (!buyGear(D, id)) { st.toast(D.meta.exp?.shop ? 'Not enough Scrip' : 'The shop opens between checkpoints'); st.emit(); return false; }
  st.Sound.ui(); saveD(); syncHud(); st.emit();
  return true;
}
/** Leave the shop for the next checkpoint. */
export function expGo() {
  if (st.G.busy || !leaveShop(D)) return false;
  saveD();
  if (st.V.drawer.open) st.closeDrawer();
  st.V.session = 'exp'; rest(); st.emit();
  return true;
}
export { clearedOf };

/** Pick a Descent speed; one the Winch hasn't unlocked yet is refused. */
export function setSpeed(v: DSpeed) {
  if (!speedsOf(D).includes(v)) { st.toast(v === 'fast' ? 'Fast unlocks at Winch level 5' : 'Turbo unlocks at Winch level 10'); st.emit(); return; }
  D.opts.speed = v; saveD(); st.emit();
}
export function wipe() {
  if (st.G.busy) return;
  setAuto(false);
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
export function give(o: { hull?: HullId[]; slack?: number; seen?: number; salvage?: number; pressure?: number; nodules?: number; shop?: Partial<Record<ShopId, number>>; licences?: string[] | 'all'; modules?: ModId[]; holds?: number; mulls?: number; bonusIn?: number; pity?: number; heat?: number; fever?: boolean; crates?: number; tonics?: Partial<Record<TonicId, number>>; current?: CurrentId | null; curLeft?: number; curIn?: number; beasts?: Record<string, number>; charters?: number }) {
  if (o.hull) for (const id of o.hull) if (NODE[id] && !D.meta.hull.includes(id)) D.meta.hull.push(id);
  if (o.slack != null) D.meta.slack = o.slack;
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
  if (o.current !== undefined) { D.run.current = o.current; D.run.curLeft = o.current ? (o.curLeft ?? PACING.currents.dur) : 0; }
  if (o.curIn !== undefined) D.run.curIn = o.curIn;
  if (o.beasts) Object.assign(D.meta.beasts, o.beasts);
  if (o.charters != null) D.meta.charters = Math.max(0, Math.min(PACING.expedition.charters.max, o.charters));
  if (o.modules) { D.run.modules = o.modules.filter(id => MOD[id]).slice(0, slotsOf(D)); D.run.stash = D.run.stash.filter(id => !D.run.modules.includes(id)); }
  if (o.licences) (o.licences === 'all' ? [...BY_NAME.keys()] : o.licences).forEach(n => BY_NAME.has(n) && grantLicence(D, n));
  if (o.pressure) { D.meta.pressure += o.pressure; D.meta.pressureEarned += o.pressure; }
  if (o.shop) Object.assign(D.run.shop, o.shop);
  saveDescentNow(D); syncHud();
  if (st.V.mode === 'descent' && !st.G.busy) rest();
  st.emit();
}
export type { Badge };
