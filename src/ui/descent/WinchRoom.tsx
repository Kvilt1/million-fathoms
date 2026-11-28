/* The Winch Room: the dive's shop. Everything here is bought with Salvage and resets when you Resurface. */
import { useGame, G } from '../../game/controller';
import { buy, D } from '../../descent/flow';
import { SHOP, shopCost, fmtS } from '../../descent/economy';
import { PACING } from '../../descent/pacing';

export function PaneWinch() {
  useGame();
  const s = D.run.salvage;
  return <>
    <p>Spend Salvage on the dive. Every roll pays Salvage: 1 for a typical roll, 10 for a roll worth 100 typical ones. You hold <b id="wSalv">{fmtS(s)}</b> Salvage.</p>
    <div className="shop" id="shop">
      {SHOP.map(it => {
        const lvl = D.run.shop[it.id], cost = shopCost(it.id, lvl), max = cost === Infinity, ok = !max && s + 1e-9 >= cost;
        return (
          <div key={it.id} className={'item' + (ok ? ' ok' : '')} data-item={it.id}>
            <div className="nm">{it.name} <span className="lv">Lv {lvl}{PACING.shop[it.id].max < 999 ? `/${PACING.shop[it.id].max}` : ''}</span></div>
            <div className="ds">{it.what}. Now: {it.now(lvl)}.</div>
            <button className="btn" data-buy={it.id} disabled={!ok || G.busy} onClick={() => buy(it.id)}>{max ? 'Maxed' : `Buy · ${fmtS(cost)}`}</button>
          </div>
        );
      })}
    </div>
  </>;
}
