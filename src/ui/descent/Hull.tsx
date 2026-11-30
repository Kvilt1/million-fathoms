/* The Hull: Resurface (with a confirm) and the tree that spends Pressure. Nodes are kept forever; each
   branch's come in order. Owners of the depth selector and the Auto-sounder set them here too. */
import { useState } from 'react';
import { useGame, G } from '../../game/controller';
import { D, resurface, hullBuy, setAt, setAutoShow } from '../../descent/flow';
import { BRANCHES, hullCost, hullState, resurfaceGain, nextPressureAt, keptLicences, keptModule, startDepth, archivistMult, rankOf } from '../../descent/prestige';
import { MOD } from '../../descent/modules';
import { PACING } from '../../descent/pacing';
import { hullHas } from '../../descent/state';
import { TIERS, fmt } from '../../game/score';

const MARK = { own: '[x]', ok: '[ ]', poor: '[ ]', locked: '[-]', soon: '[-]' } as const;

export function PaneHull() {
  useGame();
  const [ask, setAsk] = useState(false);
  const m = D.meta, g = resurfaceGain(D), lic = keptLicences(D), mod = keptModule(D), am = archivistMult(m);
  const rk = rankOf(D);
  const keeps = [lic.length ? `${lic.length} licence${lic.length === 1 ? '' : 's'} (${lic.join(', ')})` : '', mod ? `${MOD[mod].name}` : ''].filter(Boolean);
  return <>
    <p>Resurfacing ends this dive and turns its XP into <b>Pressure</b>: the cube root of its XP in millions. Every Pressure you've earned adds {PACING.pressureXp * 100}% to MULT for good (now ×{(1 + PACING.pressureXp * m.pressureEarned).toFixed(2)}), and Pressure you hold buys Hull nodes, kept forever. You hold <b id="uPres">{fmt(m.pressure)}</b> Pressure{m.dives ? `, after ${m.dives} dive${m.dives === 1 ? '' : 's'}` : ''}.</p>
    <p className="rank" id="uRank">Rank <span className="prompt">{rk.rank}@{rk.host}</span>{rk.next ? `: ${rk.next[0]} at ${fmt(rk.next[1])} Pressure earned (you have ${fmt(m.pressureEarned)}).` : ': the top rank.'}{m.charters > 0 ? ` ${m.charters} Expedition charter${m.charters === 1 ? '' : 's'} (D).` : ''}</p>
    <div className="surface" id="surface">
      <div className="nm">resurface now: <b id="uGain">+{g}</b> Pressure</div>
      <div className="ds">{g < 1 ? `A dive pays its first Pressure at ${fmt(PACING.pressureDiv)} XP; this one has ${fmt(D.run.xp)}.` : `The next Pressure comes at ${fmt(nextPressureAt(D))} XP (this dive has ${fmt(D.run.xp)}).`} Depth, level, XP, Salvage, licences, the Winch Room, modules and the dive's tonics and contracts reset; Nodules, badges, sets and Pressure stay.{keeps.length ? ` The Hull keeps ${keeps.join(' and ')}.` : ''} The next dive starts at depth {startDepth(m)}.</div>
      {ask
        ? <div className="ask"><span>Resurface for +{g} Pressure?</span>
          <button className="btn danger" id="uYes" onClick={() => { setAsk(false); resurface(); }}>Resurface</button>
          <button className="btn ghost" id="uNo" onClick={() => setAsk(false)}>Keep diving</button></div>
        : <button className="btn" id="uRes" disabled={g < 1 || G.busy} onClick={() => setAsk(true)}>Resurface · +{g}</button>}
    </div>
    <div className="hull" id="hull">
      {BRANCHES.map(b => (
        <div key={b.id} className="branch" data-branch={b.id}>
          <h4>{b.name}</h4>
          {b.nodes.map(n => {
            const s = hullState(m, n.id), cost = hullCost(n.id);
            return (
              <div key={n.id} className={'node ' + s} data-node={n.id}>
                <span className="mk" aria-hidden="true">{MARK[s]}</span>
                <span className="nm">{n.name}</span>
                <span className="ds">{n.what}{n.id.startsWith('arch') && s === 'own' && am > 1 ? ` (now ×${am.toFixed(2)})` : ''}{n.soon ? '. Coming soon' : ''}</span>
                {s !== 'own' && !n.soon && <button className="btn ghost" data-hull={n.id} disabled={s !== 'ok'} onClick={() => hullBuy(n.id)}>{cost} P</button>}
              </div>
            );
          })}
        </div>
      ))}
    </div>
    {hullHas(m, 'selector') && D.run.depth > 1 && <div className="opts" id="uAt">
      <span>Roll at depth</span>
      {Array.from({ length: D.run.depth }, (_, i) => i + 1).map(d => {
        const on = (D.run.at || D.run.depth) === d;
        return <button key={d} className={'opt' + (on ? ' on' : '')} data-at={d} aria-pressed={on} onClick={() => setAt(d === D.run.depth ? 0 : d)}>{on ? '(*)' : '( )'} {d}</button>;
      })}
    </div>}
    {hullHas(m, 'auto') && <div className="opts" id="uAuto">
      <span>The Auto-sounder shows in full</span>
      {[2, 3, 4, 5, 6, 7].map(t => {
        const on = D.opts.autoShow === t;
        return <button key={t} className={'opt' + (on ? ' on' : '')} data-show={t} aria-pressed={on} onClick={() => setAutoShow(t)}>{on ? '(*)' : '( )'} {t > 6 ? 'nothing' : `${TIERS[t].name}+`}</button>;
      })}
    </div>}
  </>;
}
