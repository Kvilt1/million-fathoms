/* The bestiary, under the sets in Descent: each zone's five creatures, drawn once seen, with what brings
   the rest, and the perk the whole zone grants. */
import { useGame } from '../../game/controller';
import { D } from '../../descent/flow';
import { zoneBeasts, zoneDone, BEASTS } from '../../descent/bestiary';
import { PACING } from '../../descent/pacing';
import { TIERS, fmt } from '../../game/score';
import { cssVars } from '../parts';

export function Bestiary() {
  useGame();
  const m = D.meta, seen = BEASTS.filter(b => m.beasts[b.id]).length;
  return <>
    <h3 className="btitle">Bestiary <span id="bestiaryN">{seen}/{BEASTS.length}</span></h3>
    <p>Creatures show up on rolls at their zone's depth. A first sighting pays {PACING.bestiary.nodules} Nodules, and a whole zone grants a perk forever.</p>
    <div className="zones" id="bestiary">
      {[1, 2, 3, 4, 5, 6].map(z => {
        const done = zoneDone(m, z), pk = PACING.bestiary.perks[z - 1];
        return (
          <div key={z} className={'zone' + (done ? ' full' : '')} data-zone={z} style={cssVars({ '--c': TIERS[z - 1].color })}>
            <h4>{TIERS[z - 1].zone}<span>depth {z}</span></h4>
            <p className={'perk' + (done ? ' on' : '')}>{done ? '[x]' : '[ ]'} {pk.text}</p>
            {zoneBeasts(z).map(b => {
              const n = m.beasts[b.id] || 0;
              return n
                ? <div key={b.id} className="beast seen" data-beast={b.id}><pre aria-hidden="true">{b.art.join('\n')}</pre><span className="nm">{b.name}</span><span className="ct">{fmt(n)}×</span></div>
                : <div key={b.id} className="beast" data-beast={b.id}><pre aria-hidden="true">???</pre><span className="nm">on {b.when}</span><span className="ct" /></div>;
            })}
          </div>
        );
      })}
    </div>
  </>;
}
