/* Contracts: three short goals at once, each paying Nodules, a Hold charge or a tonic. A finished one is
   replaced a few rolls later; a reroll costs Salvage. */
import { useGame, G } from '../../game/controller';
import { D, rerollC } from '../../descent/flow';
import { contractText, rewardText } from '../../descent/contracts';
import { PACING } from '../../descent/pacing';
import { fmtS } from '../../descent/economy';
import { fmt } from '../../game/score';

const bar = (have: number, need: number, n = 20) => { const f = Math.min(n, Math.floor(have / need * n)); return '[' + '#'.repeat(f) + '.'.repeat(n - f) + ']'; };

export function PaneContracts() {
  useGame();
  const r = D.run, C = PACING.contracts, can = r.salvage + 1e-9 >= C.reroll && !G.busy;
  return <>
    <p>Three contracts run at once. Each pays when it's done, and a new one arrives {C.delay} rolls later. A reroll swaps one for another and costs {C.reroll} Salvage (you hold <b>{fmtS(r.salvage)}</b>).</p>
    <div className="jobs" id="jobs">
      {r.contracts.map(c => (
        <div key={c.id} className="job" data-job={c.kind}>
          <div className="nm">{contractText(c)}</div>
          <div className="pr"><span className="jbar" aria-hidden="true">{bar(c.have, c.need)}</span> <b>{fmt(Math.floor(c.have))}</b> / {fmt(c.need)}</div>
          <div className="ft"><span className="rw">pays {rewardText(c.reward)}</span><button className="btn ghost" data-reroll={c.id} disabled={!can} onClick={() => rerollC(c.id)}>Reroll · {C.reroll}</button></div>
        </div>
      ))}
      {r.cwait.map((w, i) => <div key={'w' + i} className="job empty">next contract in {Math.max(1, w)} roll{Math.max(1, w) === 1 ? '' : 's'}</div>)}
      {!r.contracts.length && !r.cwait.length && <p className="empty">Contracts arrive with your first roll.</p>}
    </div>
  </>;
}
