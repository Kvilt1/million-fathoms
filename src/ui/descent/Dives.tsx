/* Dives: the Daily Sounding's page (today's ten rolls, the streak, and the share line to copy) and the
   Expedition's (charters, the run under way, the gear shop between checkpoints). */
import { useRef, useState } from 'react';
import { useGame, G } from '../../game/controller';
import { D, startDaily, today, startExpedition, surfaceExp, expBuy, expGo } from '../../descent/flow';
import { quotaOf, progressOf, activeBoss, bossOf, clearedOf, gearCost, gearState, BOSS } from '../../descent/expedition';
import { GEAR_IDS } from '../../descent/state';
import { dayDate, dailyTotal, shareLine, untilNext, TIER_MARK } from '../../descent/daily';
import { PACING } from '../../descent/pacing';
import { TIERS, fmt } from '../../game/score';

export function PaneDives() {
  useGame();
  const no = today(), pg = D.meta.daily, P = PACING.daily, rolls = pg.no === no ? pg.rolls : [], done = rolls.length >= P.rolls;
  // a streak is alive if today is done, or every day missed since the last can be covered by a freeze
  const gap = pg.last ? no - pg.last - 1 : -1, alive = pg.last === no || (gap >= 0 && gap <= pg.freezes);
  const streak = alive ? pg.streak : 0, next = done ? streak : streak + 1, wait = untilNext();
  const pays = P.nodules + P.perDay * (Math.min(next, P.week) - 1);
  const pre = useRef<HTMLPreElement>(null), [copied, setCopied] = useState('');
  const line = done ? shareLine(D) : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(line); setCopied('Copied.'); }
    catch {
      const sel = getSelection(), range = document.createRange();
      if (pre.current && sel) { range.selectNodeContents(pre.current); sel.removeAllRanges(); sel.addRange(range); }
      setCopied('Selected: press Ctrl+C or Cmd+C to copy.');
    }
  };
  return <>
    {D.meta.exp && <Expedition />}
    <h3 className="dtitle">Daily Sounding #{no} <span>{dayDate(no)} UTC</span></h3>
    <p>{P.rolls} numbers at depth 6, the same for every player today, with {P.holds} Holds and no modules: every badge counts and the score is plain EP. It pays nothing into your dive, but finishing it keeps a streak: {P.nodules} Nodules or more every day, and every {P.week}th day a rare module and a streak freeze, which covers a missed day.</p>
    <div className="streak" id="dStreak">streak <b>{streak}</b> day{streak === 1 ? '' : 's'} · freezes <b>{pg.freezes}</b> · best <b>{fmt(pg.best)}</b> EP · {done ? `paid +${pays} Nodules` : `finishing pays +${pays} Nodules${next % P.week === 0 ? ' and a rare module' : ''}`}</div>
    <table className="drolls" id="dyRolls">
      <thead><tr><th>#</th><th className="r">Number</th><th className="r">EP</th><th>Tier</th><th>Held</th></tr></thead>
      <tbody>{Array.from({ length: P.rolls }, (_, i) => {
        const r = rolls[i];
        return r ? <tr key={i} data-roll={i}><td>{i + 1}</td><td className="r">{fmt(r.n)}</td><td className="r">{fmt(r.t)}</td><td style={{ color: TIERS[r.k].color }}>{TIER_MARK[r.k]} {TIERS[r.k].name}</td><td>{r.h ? `${r.h} digit${r.h === 1 ? '' : 's'}` : ''}</td></tr>
          : <tr key={i} className="todo"><td>{i + 1}</td><td className="r">.......</td><td /><td /><td /></tr>;
      })}</tbody>
      {rolls.length > 0 && <tfoot><tr><td /><td className="r">Total</td><td className="r" id="dTotal">{fmt(pg.no === no ? dailyTotal(D) : 0)}</td><td colSpan={2} /></tr></tfoot>}
    </table>
    {done
      ? <div className="share">
        <pre ref={pre} id="dShare" tabIndex={0}>{line}</pre>
        <div className="row"><button className="btn" id="dCopy" onClick={copy}>Copy the share line</button><span id="dCopied">{copied}</span></div>
        <p>The next sounding opens in {Math.floor(wait / 3600)} h {Math.floor(wait % 3600 / 60)} min.</p>
      </div>
      : <button className="btn" id="dStart" disabled={G.busy} onClick={() => startDaily()}>{rolls.length ? `Continue: roll ${rolls.length + 1} of ${P.rolls}` : 'Start today\'s sounding'}</button>}
    {!D.meta.exp && <Expedition />}
  </>;
}

function Expedition() {
  const { V } = useGame();
  const [ask, setAsk] = useState(false);
  const m = D.meta, e = m.exp, X = PACING.expedition, boss = e ? activeBoss(e) : null, next = e ? bossOf(e.cp) : null;
  return <div className="expd" id="expd">
    <h3 className="dtitle">Expedition <span>{m.charters} charter{m.charters === 1 ? '' : 's'} · best {m.expBest} checkpoint{m.expBest === 1 ? '' : 's'}</span></h3>
    <p>A run of its own from one reel, with every badge licensed and plain EP; your dive waits untouched. You get {X.oxygen} oxygen, one per roll. Each checkpoint needs more EP (×{X.growth}), and clearing one adds a reel, {X.refill} oxygen and Scrip for the gear shop. Every {X.boss}rd checkpoint is a boss: {BOSS.kraken.name} {BOSS.kraken.what}, {BOSS.crush.name}: {BOSS.crush.what}. When the air runs out, every checkpoint cleared pays {X.pressure} Pressure and {X.nodules} Nodules. Each Resurface earns a charter, up to {X.charters.max}.</p>
    {e ? <>
      <div className="streak" id="xState">checkpoint <b>{e.cp}</b> · depth <b>{e.depth}</b> · <b>{fmt(progressOf(e))}</b> / {fmt(quotaOf(e.cp, e.depth))} EP · oxygen <b>{e.o2}</b> · scrip <b>{e.scrip}</b>{boss ? ` · boss: ${BOSS[boss].name}` : ''}</div>
      {e.shop && <div className="xshop" id="xShop">
        <h4>Gear shop <span>checkpoint {e.cp - 1} cleared · next: {fmt(quotaOf(e.cp, e.depth))} EP at depth {e.depth}{next ? `, against ${BOSS[next].name}` : ''}</span></h4>
        {GEAR_IDS.map(id => {
          const g = X.gear[id], s = gearState(e, id);
          return <div key={id} className={'node ' + (s === 'ok' ? 'ok' : s === 'full' ? 'own' : 'poor')}>
            <span className="mk" aria-hidden="true">{e.gear[id] ? `[${e.gear[id]}]` : '[ ]'}</span><span className="nm">{g.name}</span><span className="ds">{g.what}</span>
            <button className="btn ghost" data-gear={id} disabled={s !== 'ok' || G.busy} onClick={() => expBuy(id)}>{s === 'full' ? 'loaded' : `${gearCost(e, id)} scrip`}</button>
          </div>;
        })}
        <button className="btn" id="xGo" disabled={G.busy} onClick={() => expGo()}>Continue to checkpoint {e.cp}</button>
      </div>}
      <div className="row">
        {!e.shop && V.session !== 'exp' && <button className="btn" id="xStart" disabled={G.busy || V.session === 'daily'} onClick={() => startExpedition()}>Resume: checkpoint {e.cp}</button>}
        {ask
          ? <><span>Surface for +{clearedOf(e) * X.pressure} Pressure? It ends the Expedition.</span><button className="btn danger" id="xYes" onClick={() => { setAsk(false); surfaceExp(); }}>Surface</button><button className="btn ghost" id="xNo" onClick={() => setAsk(false)}>Keep going</button></>
          : <button className="btn ghost" id="xEnd" disabled={G.busy} onClick={() => setAsk(true)}>Surface now · +{clearedOf(e) * X.pressure} P</button>}
      </div>
    </> : <>
      {m.expLast && <div className="streak" id="xLast">last expedition: <b>{m.expLast.cleared}</b> checkpoint{m.expLast.cleared === 1 ? '' : 's'} to depth {m.expLast.depth} in {m.expLast.rolls} rolls · paid <b>+{m.expLast.pressure}</b> Pressure, <b>+{m.expLast.nodules}</b> Nodules</div>}
      <button className="btn" id="xStart" disabled={G.busy || m.charters < 1 || V.session === 'daily'} onClick={() => startExpedition()}>{m.charters ? 'Start an Expedition · 1 charter' : 'No charter: Resurface to earn one'}</button>
    </>}
  </div>;
}
