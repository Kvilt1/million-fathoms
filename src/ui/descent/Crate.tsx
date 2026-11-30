/* Flotsam: a crate drifts down the scene when a roll drops one, and opening it spins a tiny 3-reel slot
   for Salvage ($), Nodules (N), a Hold charge (H) or a tonic (T). Two or three of a kind pay more.
   The crate pays as it opens; the slot only shows what it paid. C, Space, Enter or Esc lands and closes it. */
import { useEffect, useRef } from 'react';
import { useGame } from '../../game/controller';
import { crate, closeCrate } from '../../descent/flow';
import { CRATE_GLYPH } from '../../descent/hooks';
import { Box } from '../parts';

const STRIP = Object.values(CRATE_GLYPH).join('');

/** The crate falling down the scene after a roll drops one. Click it to open. */
export function Drop() {
  const { V } = useGame();
  if (!V.drop || !V.dh.crates || V.mode !== 'descent') return null;
  return <button className="drop" id="drop" key={V.drop} onClick={() => crate()} aria-label="Open the flotsam crate"><span aria-hidden="true">{'.-=-.\n|[#]|\n\'-=-\''}</span></button>;
}

export function CrateModal() {
  const { V } = useGame();
  const c = V.crate, btn = useRef<HTMLButtonElement>(null), done = !!c && c.stopped >= 3;
  useEffect(() => { if (done) btn.current?.focus({ preventScroll: true }); }, [done]);
  if (!c) return <div className="cmodal" id="crate" hidden />;
  return (
    <div className="cmodal" id="crate" role="dialog" aria-modal="true" aria-label="Flotsam crate" onClick={e => { if (e.target === e.currentTarget && done) closeCrate(); }}>
      <div className="ck">
        <Box title="flotsam crate" right={c.k > 1 && done ? `${c.k} of a kind` : undefined} />
        <div className="cslot" aria-hidden="true">
          {c.glyphs.map((g, i) => (
            <span key={i} className={'cr' + (i < c.stopped ? ' stop' : ' spin') + (done && c.glyphs.filter(x => x === g).length === c.k && c.k > 1 ? ' hit' : '')}>
              {i < c.stopped ? g : <span className="cstrip">{STRIP + STRIP}</span>}
            </span>
          ))}
        </div>
        <p className="cprize" id="cPrize">{done ? c.text : 'Spinning...'}</p>
        <div className="cfoot">
          <button ref={btn} className="chip" id="cTake" onClick={() => (done ? closeCrate() : undefined)} disabled={!done}>[space] take it</button>
          <span className="hint">$ Salvage · N Nodules · H Hold · T tonic</span>
        </div>
      </div>
    </div>
  );
}
