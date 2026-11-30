/* The level-up pick: 1 of 3 ASCII cards. Keys 1 to 3 take a card, R rerolls for a Nodule, Esc puts it off
   (it waits, and P opens it again). A new reel's pick offers rare modules. */
import { useEffect, useRef } from 'react';
import { useGame } from '../../game/controller';
import { D, choose, reroll, closePick, statText } from '../../descent/flow';
import { MOD } from '../../descent/modules';
import { slotsOf } from '../../descent/picks';
import { badgeAt, sizeAt } from '../../descent/score';
import { PACING } from '../../descent/pacing';
import { fmtS } from '../../descent/economy';
import { fmt } from '../../game/score';
import type { Card } from '../../descent/state';
import { Box } from '../parts';

function face(c: Card): { kind: string; name: string; desc: string } {
  if (c.t === 'module') {
    const m = MOD[c.id], full = D.run.modules.length >= slotsOf(D);
    return { kind: m.rare ? 'rare module' : 'module', name: m.name, desc: m.text + '.' + (full ? ' Your Rig is full: it goes to the stash.' : '') };
  }
  if (c.t === 'licence') {
    const d = D.run.depth, b = badgeAt(c.name, d), odds = sizeAt(d) / b.count;
    return { kind: 'licence', name: c.name, desc: `${b.desc} Pays ${fmt(b.ep)} EP at depth ${d}, 1 in ${odds < 10 ? odds.toFixed(1) : fmt(odds)}. Free.` };
  }
  if (c.t === 'salvage') return { kind: 'salvage', name: `+${fmtS(c.v)} Salvage`, desc: 'Spend it in the Winch Room or on licences.' };
  return { kind: 'run stat', name: statText(c.stat, c.v), desc: 'Lasts until you Resurface.' };
}

export function PickModal() {
  const { V } = useGame();
  const p = D.run.picks[0], first = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (V.pickOpen) first.current?.focus({ preventScroll: true }); }, [V.pickOpen, p]);
  if (!V.pickOpen || !p) return <div className="pick" id="pick" hidden />;
  const more = D.run.picks.length - 1;
  return (
    <div className="pick" id="pick" role="dialog" aria-modal="true" aria-label="Level-up pick" onClick={e => { if (e.target === e.currentTarget) closePick(); }}>
      <div className="pk">
        <Box title={p.kind === 'reel' ? `reel ${D.run.depth}: pick a rare module` : `level ${p.level}: pick 1 of 3`} foot={more ? `${more} more waiting` : undefined} />
        <div className="pcards">
          {p.cards.map((c, i) => {
            const f = face(c);
            return (
              <button key={i} ref={i === 0 ? first : undefined} className={`pcard pc-${c.t}${c.t === 'module' && MOD[c.id].rare ? ' rare' : ''}`} data-card={i} onClick={() => choose(i)}>
                <span className="k">[{i + 1}] {f.kind}</span><span className="nm">{f.name}</span><span className="ds">{f.desc}</span>
              </button>
            );
          })}
        </div>
        <div className="row-btns">
          <button className="btn ghost" id="pReroll" disabled={D.meta.nodules < PACING.picks.reroll} onClick={reroll}>Reroll · {PACING.picks.reroll} Nodule [r]</button>
          <button className="btn ghost" id="pLater" onClick={closePick}>Later [esc]</button>
        </div>
        <p className="pnote">You hold {fmt(D.meta.nodules)} Nodules. A pick you put off waits: press P.</p>
      </div>
    </div>
  );
}
