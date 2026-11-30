/* Descent's heads-up lines: the currency strip and rig strip under the controls, and the XP line under
   the EP counter. */
import { fmt } from '../../game/score';
import { useGame, openDrawer } from '../../game/controller';
import { fmtS } from '../../descent/economy';
import { openPick, mulligan, keep } from '../../descent/flow';
import { MOD } from '../../descent/modules';
import { PACING } from '../../descent/pacing';

/** salvage 42 · nodules 7 · luck 1.3 · mult ×1.40, the rig's modules, and Sonar's rejected numbers. */
export function DHud() {
  const { V } = useGame();
  const h = V.dh, f = V.fire;
  return (
    <div className="dhud" id="dHud">
      <span className="chip" id="hSalv"><b>{fmtS(h.salvage)}</b> salvage</span>
      <span className="chip" id="hNod"><b>{fmt(h.nodules)}</b> nodules</span>
      <span className="chip" id="hLuck">luck <b>{h.luck.toFixed(1)}</b></span>
      <span className="chip" id="hMult">mult <b>×{h.mult.toFixed(2)}</b></span>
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

/** paid 3,214 EP × 3.40 = 10,928 XP: what the last roll put into the level bar. At MULT 10 it catches fire. */
export function XpLine() {
  const { V } = useGame();
  const x = V.xpline, hot = !!x && x.mult >= PACING.fireAt;
  return <div className={'xpline' + (hot ? ' fire' : '')} id="xpline">{x ? <>paid <b>{fmt(x.base)}</b> EP × <b className="m">{x.mult.toFixed(2)}</b> = <b className="xp">{fmt(x.xp)}</b> XP</> : ' '}</div>;
}
