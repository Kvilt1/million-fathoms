/* "Logbook: while you were away": what offline sounding rolled, and slack water. Space, Enter or Esc
   closes it; the best roll can be replayed. */
import { useEffect, useRef } from 'react';
import { useGame, watch } from '../../game/controller';
import { closeLogbook } from '../../descent/flow';
import { fmtS } from '../../descent/economy';
import { PACING } from '../../descent/pacing';
import { TIERS, fmt } from '../../game/score';
import { Box } from '../parts';

const span = (s: number) => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} h ${m} min` : `${Math.max(1, m)} min`; };

export function LogbookModal() {
  const { V } = useGame();
  const lb = V.mode === 'descent' ? V.logbook : null, btn = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (lb) btn.current?.focus({ preventScroll: true }); }, [lb]);
  if (!lb) return <div className="cmodal" id="logbook" hidden />;
  const b = lb.best;
  return (
    <div className="cmodal" id="logbook" role="dialog" aria-modal="true" aria-label="Logbook" onClick={e => { if (e.target === e.currentTarget) closeLogbook(); }}>
      <div className="ck lbook">
        <Box title="logbook" right="while you were away" />
        <p className="away">Away {span(lb.seconds)}.</p>
        {lb.rolls > 0 ? <ul id="lbLines">
          <li>The Auto-sounder made <b id="lbRolls">{fmt(lb.rolls)}</b> rolls at half pace</li>
          <li>+<b>{fmt(Math.round(lb.xp))}</b> XP{lb.levels[1] > lb.levels[0] ? <> · Lv {lb.levels[0]} to <b>{lb.levels[1]}</b></> : ''}</li>
          <li>+{fmtS(lb.salvage)} Salvage{lb.nodules ? ` · +${lb.nodules} Nodules` : ''}</li>
          {lb.fresh.length > 0 && <li>New: {lb.fresh.slice(0, 4).join(', ')}{lb.fresh.length > 4 ? ` +${lb.fresh.length - 4}` : ''}</li>}
          {(lb.picks > 0 || lb.crates > 0) && <li>{[lb.picks ? `${lb.picks} pick${lb.picks === 1 ? '' : 's'}` : '', lb.crates ? `${lb.crates} crate${lb.crates === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ')} waiting</li>}
          {b && <li>Best: <b style={{ color: TIERS[b.tier].color }}>{fmt(b.n)}</b> at depth {b.d} · {fmt(b.total)} EP · {TIERS[b.tier].name}</li>}
        </ul> : <p className="hint">Offline sounding, in the Hull's Winch branch, keeps rolling while you're gone.</p>}
        {lb.slack > 0 && <p className="slack" id="lbSlack">Slack water: your next {lb.slack} rolls pay ×{PACING.slack.mult} XP.</p>}
        <div className="cfoot">
          <button ref={btn} className="chip" id="lbClose" onClick={() => closeLogbook()}>[space] back to the dive</button>
          {b && lb.rolls > 0 && <button className="chip" id="lbReplay" onClick={() => { closeLogbook(); watch(b.n, b.d); }}>replay the best</button>}
        </div>
      </div>
    </div>
  );
}
