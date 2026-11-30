/* Descent's heads-up lines: the currency strip and rig strip under the controls, and the XP line under
   the EP counter. */
import { fmt, TIERS } from '../../game/score';
import { useGame, openDrawer } from '../../game/controller';
import { fmtS } from '../../descent/economy';
import { openPick, mulligan, keep, crate, setAuto, leaveDaily, leaveExp, D } from '../../descent/flow';
import { quotaOf, progressOf, activeBoss, bossOf, BOSS } from '../../descent/expedition';
import { dailyTotal, holdsLeft, TIER_MARK } from '../../descent/daily';
import { MOD } from '../../descent/modules';
import { PACING } from '../../descent/pacing';
import { cssVars } from '../parts';

/** [####......] for a value out of a maximum. */
const meter = (v: number, max: number, n = 8) => { const f = Math.max(0, Math.min(n, Math.round(v / max * n))); return '[' + '#'.repeat(f) + '.'.repeat(n - f) + ']'; };

/** bonus in 3 · pity [####......] · heat [###.......] · crate [c] · tonics: the per-roll hooks under Roll. */
export function Hooks() {
  const { V } = useGame();
  const h = V.dh, F = PACING.fever;
  return (
    <div className="hooks" id="dHooks">
      <span className={'chip' + (h.bonusIn === 0 ? ' gold' : '')} id="hBonus">{h.bonusIn === 0 ? 'BONUS next' : `bonus in ${h.bonusIn}`}</span>
      <span className={'chip' + (h.pity >= PACING.pity.soft - 1 ? ' warm' : '')} id="hPity" title={`Rolls since an Epic or better. From ${PACING.pity.soft}, +Luck every roll; roll ${h.pityMax} is a guaranteed Epic+`}>pity <b>{meter(h.pity, h.pityMax - 1)}</b></span>
      <span className={'chip' + (h.fever ? ' fever' : '')} id="hHeat">{h.fever ? <>FEVER ×{F.mult} <b>{meter(h.heat - F.end, F.start - F.end)}</b></> : <>heat <b>{meter(h.heat, F.start)}</b></>}</span>
      {h.current && <span className="chip cur" id="hCur" data-current={h.current.id} style={cssVars({ '--c': TIERS[h.current.c].color })} title={`Current: ${h.current.what}`}>{h.current.name} <b>{h.current.left}s</b></span>}
      {h.crates > 0 && <button className="chip crate" id="hCrate" onClick={() => crate()}>crate{h.crates > 1 ? ` x${h.crates}` : ''} [c]</button>}
      {h.tonics.map(t => <span key={t.id} className="chip tonic" data-tonic={t.id}>{t.name} <b>{t.left}</b></span>)}
      {h.slack > 0 && <span className="chip gold" id="hSlack" title="Back after a long break: XP ×2">slack water <b>×{PACING.slack.mult}</b> {h.slack}</span>}
      {h.job && <button className="chip jobc" id="hJob" onClick={() => openDrawer('contracts')} title="Your contract closest to done">job <b>{fmt(Math.floor(h.job.have))}/{fmt(h.job.need)}</b> {h.job.short}</button>}
    </div>
  );
}

/** salvage 42 · nodules 7 · luck 1.3 · mult ×1.40, the rig's modules, and Sonar's rejected numbers. */
export function DHud() {
  const { V } = useGame();
  const h = V.dh, f = V.fire;
  if (V.session === 'daily') return <DailyHud />;
  if (V.session === 'exp') return <ExpHud />;
  return (
    <div className="dhud" id="dHud">
      <Hooks />
      <span className="chip" id="hSalv"><b>{fmtS(h.salvage)}</b> salvage</span>
      <span className="chip" id="hNod"><b>{fmt(h.nodules)}</b> nodules</span>
      <span className="chip" id="hLuck">luck <b>{h.luck.toFixed(1)}</b></span>
      <span className="chip" id="hMult">mult <b>×{h.mult.toFixed(2)}</b></span>
      {(h.gain > 0 || h.dives > 0 || h.pressure > 0) && <button className={'chip' + (h.gain > 0 ? ' warm' : '')} id="hRes" onClick={() => openDrawer('hull')} title="Resurface: trade this dive for Pressure (U)">resurface <b>+{h.gain}</b> P{h.pressure > 0 && <> · {fmt(h.pressure)} held</>}</button>}
      {h.autoOwned && <button className={'chip' + (V.auto ? ' gold' : '')} id="hAuto" aria-pressed={V.auto} onClick={() => setAuto(!V.auto)}>[a] auto {V.auto ? 'on' : 'off'}</button>}
      {h.at < h.depth && <button className="chip" id="hAt" onClick={() => openDrawer('hull')} title="The depth selector: change it in the Hull (U)">at depth <b>{h.at}</b></button>}
      {(h.holds > 0 || h.locked > 0) && <span className={'chip' + (h.locked ? ' held' : '')} id="hHold" title="Click a reel or press Shift+1 to Shift+7 to lock it for the next press">holds <b>{h.holds}/{h.holdCap}</b>{h.locked > 0 && <> · {h.locked} locked</>}</span>}
      {h.mulls > 0 && <span className="chip" id="hMull" title="After the reels stop, G throws the number back">mulligans <b>{h.mulls}/{h.mullCap}</b></span>}
      {h.picks > 0 && <button className="chip pickw" id="hPick" onClick={() => openPick()}>{h.picks} pick{h.picks === 1 ? '' : 's'} waiting [p]</button>}
      <div className="rigstrip" id="rigStrip" role="button" tabIndex={-1} onClick={() => openDrawer('rig')} aria-label="Rig">
        <span className="k">rig</span>
        {h.modules.map(id => {
          const on = f?.id === id;
          return <span key={id} className={'rm' + (on ? ' on' : '') + (MOD[id].rare ? ' rare' : '')} data-rm={id}>{MOD[id].name}{on && <b key={f!.key}> {f!.text}</b>}</span>;
        })}
        {Array.from({ length: Math.max(0, h.slots - h.modules.length) }, (_, i) => <span key={'e' + i} className="rm empty">-</span>)}
      </div>
      {V.mull && <span className="mull" id="mull" key={V.mull.key}>
        <button className="chip" id="mUse" onClick={() => mulligan()}>[g] mulligan ({V.mull.left})</button>
        <button className="chip" id="mKeep" onClick={() => keep()}>[space] keep</button>
        <span className="mbar" aria-hidden="true" />
      </span>}
      {V.ghost && <span className="ghost" id="ghost">{V.ghost}</span>}
    </div>
  );
}

/** The Daily Sounding's strip: daily #3 · 4/10 · 1,234,567 EP · holds 2/3 · the marks so far. */
function DailyHud() {
  const pg = D.meta.daily, P = PACING.daily, left = holdsLeft(D);
  return (
    <div className="dhud daily" id="dHud">
      <span className="chip gold" id="hDaily">daily #{pg.no} · {pg.rolls.length}/{P.rolls} · <b>{fmt(dailyTotal(D))}</b> EP</span>
      <span className={'chip' + (pg.lock.length ? ' held' : '')} id="hDHolds" title="Click a reel or press Shift+1 to Shift+7 to keep its digit for the next number">holds <b>{left}/{P.holds}</b>{pg.lock.length > 0 && <> · {pg.lock.length} locked</>}</span>
      <span className="dmarks" id="hDMarks" aria-label="Tiers so far">{pg.rolls.map((r, i) => <i key={i} style={{ color: TIERS[r.k].color }}>{TIER_MARK[r.k]}</i>)}{Array.from({ length: Math.max(0, P.rolls - pg.rolls.length) }, (_, i) => <i key={'e' + i} className="todo">_</i>)}</span>
      <button className="chip" id="hDLeave" onClick={() => leaveDaily()}>[esc] back to the dive</button>
    </div>
  );
}

/** An Expedition's strip: checkpoint 3 · depth 3 · 41,200 / 110,000 EP, oxygen as a bar, and the boss. */
function ExpHud() {
  const e = D.meta.exp;
  if (!e) return null;
  const q = quotaOf(e.cp, e.depth), have = progressOf(e), boss = activeBoss(e);
  return (
    <div className="dhud daily exp" id="dHud">
      <span className="chip gold" id="hExp">checkpoint {e.cp} · depth {e.depth} · <b>{fmt(have)}</b> / {fmt(q)} EP</span>
      <span className={'chip' + (e.o2 <= 5 ? ' warm' : '')} id="hO2" title="Oxygen: one per roll">O2 <b>{e.o2}</b></span>
      {boss && <span className="chip boss" id="hBoss" title={BOSS[boss].what}>boss: {BOSS[boss].name}</span>}
      {e.gear.harpoon > 0 && bossOf(e.cp) && <span className="chip" id="hHarp">harpoon ready</span>}
      <span className="chip" id="hScrip">scrip <b>{e.scrip}</b></span>
      <button className="chip" id="hXLeave" onClick={() => leaveExp()}>[esc] back to the dive</button>
    </div>
  );
}

/** 1 digit from Palindrome (+50,025): 12_221, under the XP line. */
export function Near() {
  const { V } = useGame();
  return V.near ? <div className="near" id="near">{V.near}</div> : null;
}

/** paid 3,214 EP × 3.40 = 10,928 XP: what the last roll put into the level bar. At MULT 10 it catches fire. */
export function XpLine() {
  const { V } = useGame();
  const x = V.xpline, hot = !!x && x.mult >= PACING.fireAt;
  return <div className={'xpline' + (hot ? ' fire' : '')} id="xpline">{x ? <>paid <b>{fmt(x.base)}</b> EP × <b className="m">{x.mult.toFixed(2)}</b> = <b className="xp">{fmt(x.xp)}</b> XP</> : ' '}</div>;
}
