/* The Rig: slotted modules (they fire in this order after the badges), the stash, and a shop that sells
   modules for Nodules. Modules reset when you Resurface; Nodules and bought slots stay. */
import { useEffect } from 'react';
import { useGame, G } from '../../game/controller';
import { D, rigOffers, rigBuy, rigReroll, rigSlot, rigToggle } from '../../descent/flow';
import { MOD, type ModId } from '../../descent/modules';
import { slotsOf, slotCost, modCost, rigOpen } from '../../descent/picks';
import { PACING } from '../../descent/pacing';
import { fmt } from '../../game/score';

export function ModCard({ id, children }: { id: ModId; children?: React.ReactNode }) {
  const m = MOD[id];
  return (
    <div className={'mod' + (m.rare ? ' rare' : '')} data-mod={id}>
      <div className="nm">{m.name} <span className="rar">{m.rare ? 'rare' : 'common'}</span></div>
      <div className="ds">{m.text}.</div>
      {children}
    </div>
  );
}

export function PaneRig() {
  useGame();
  useEffect(() => { rigOffers(); }, []);
  const r = D.run, slots = slotsOf(D), n = D.meta.nodules, sc = slotCost(D), busy = G.busy || !rigOpen(D);
  return <>
    <p>Modules fire after the badges, in slot order, and build your MULT. You hold <b id="rNod">{fmt(n)}</b> Nodules: every badge's first find pays one, and they're kept when you Resurface. Modules aren't.</p>
    {!rigOpen(D) && <p className="note" id="rClosed">The Rig's shop opens at level {PACING.rig.opensAt}. Your first module comes from that level-up's pick.</p>}
    <h3>Slots {r.modules.length} / {slots}</h3>
    <div className="mods" id="rigSlots">
      {r.modules.map(id => <ModCard key={id} id={id}><button className="btn ghost" data-unslot={id} disabled={busy} onClick={() => rigToggle(id)}>Unslot</button></ModCard>)}
      {Array.from({ length: slots - r.modules.length }, (_, i) => <div key={i} className="mod empty">[ empty slot ]</div>)}
    </div>
    {slots < PACING.rig.max && <p><button className="btn" id="rSlot" disabled={busy || n < sc} onClick={rigSlot}>Slot {slots + 1} · {fmt(sc)} Nodules</button></p>}
    {r.stash.length > 0 && <>
      <h3>Stash</h3>
      <div className="mods" id="rigStash">
        {r.stash.map(id => <ModCard key={id} id={id}><button className="btn ghost" data-slot={id} disabled={busy || r.modules.length >= slots} onClick={() => rigToggle(id)}>Slot it</button></ModCard>)}
      </div>
    </>}
    <h3>Shop</h3>
    <div className="mods" id="rigShop">
      {r.offers.map(id => <ModCard key={id} id={id}><button className="btn" data-mod-buy={id} disabled={busy || n < modCost(id)} onClick={() => rigBuy(id)}>Buy · {modCost(id)} Nodules</button></ModCard>)}
      {!r.offers.length && <p className="empty">You own every module.</p>}
    </div>
    <p><button className="btn ghost" id="rReroll" disabled={busy || n < PACING.rig.reroll || !r.offers.length} onClick={rigReroll}>Reroll the shop · {PACING.rig.reroll} Nodule</button></p>
  </>;
}
