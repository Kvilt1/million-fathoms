/* Descent's heads-up lines: the currency strip under the controls, and the XP line under the EP counter. */
import { fmt } from '../../game/score';
import { useGame } from '../../game/controller';
import { fmtS } from '../../descent/economy';

/** salvage 42 · luck 1.3 · mult ×1.40, plus Sonar's rejected numbers while a roll plays. */
export function DHud() {
  const { V } = useGame();
  const h = V.dh;
  return (
    <div className="dhud" id="dHud">
      <span className="chip" id="hSalv"><b>{fmtS(h.salvage)}</b> salvage</span>
      <span className="chip" id="hLuck">luck <b>{h.luck.toFixed(1)}</b></span>
      <span className="chip" id="hMult">mult <b>×{h.mult.toFixed(2)}</b></span>
      {V.ghost && <span className="ghost" id="ghost">{V.ghost}</span>}
    </div>
  );
}

/** paid 3,214 EP × 3.40 = 10,928 XP: what the last roll put into the level bar. */
export function XpLine() {
  const { V } = useGame();
  const x = V.xpline;
  return <div className="xpline" id="xpline">{x ? <>paid <b>{fmt(x.base)}</b> EP × <b>{x.mult.toFixed(2)}</b> = <b className="xp">{fmt(x.xp)}</b> XP</> : ' '}</div>;
}
