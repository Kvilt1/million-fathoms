/* Dives: the Daily Sounding's page (today's ten rolls, the streak, and the share line to copy). */
import { useRef, useState } from 'react';
import { useGame, G } from '../../game/controller';
import { D, startDaily, today } from '../../descent/flow';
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
  </>;
}
