/* Descent's economy: Salvage, the Winch Room, Luck and unlocked speeds. Pure: reads and changes a DSave. */
import { PACING } from './pacing';
import { STATS, BADGES_AT, badgeAt } from './score';
import { SHOP_IDS, hullHas, type DSave, type DSpeed, type ShopId } from './state';
import { perk } from './perks';

const P = PACING;
export const fmtS = (v: number) => Math.floor(v + 1e-9).toLocaleString('en-US');

/** Salvage a roll pays before multipliers: ceil(sqrt(EP ÷ the depth's median)), at least 1. */
export const salvageBase = (total: number, d: number) => Math.max(P.salvage.min, Math.ceil(Math.sqrt(Math.max(0, total) / STATS[d - 1].median) - 1e-9));
/** The Salvage multiplier from Salvage Nets and run stats. */
export const salvageMult = (s: DSave) => 1 + P.shop.nets.per * s.run.shop.nets + s.run.perks.salvage + perk(s.meta, 'salvage');

/* ---------- The Winch Room ---------- */
export interface ShopItem { id: ShopId; name: string; what: string; now: (lvl: number) => string }
export const SHOP: ShopItem[] = [
  { id: 'ballast', name: 'Ballast Tanks', what: '+10% MULT a level', now: l => `+${Math.round(l * P.shop.ballast.per * 100)}% MULT` },
  { id: 'nets', name: 'Salvage Nets', what: '+10% Salvage a level', now: l => `+${Math.round(l * P.shop.nets.per * 100)}% Salvage` },
  { id: 'winch', name: 'Winch', what: `Reveal 10% faster a level. Level ${P.winch.fastAt} unlocks Fast, level ${P.winch.turboAt} Turbo`, now: l => l ? `reveal ×${winchFactorAt(l).toFixed(2)}` : 'full-length reveal' },
  { id: 'sonar', name: 'Sonar', what: '+0.1 Luck a level: sound more numbers and keep the best', now: l => `Luck ${(P.luck.base + l * P.shop.sonar.per).toFixed(1)}` },
  { id: 'lure', name: 'Lure', what: `Bonus soundings come one roll sooner a level: every ${P.bonus.every}th roll down to every ${P.bonus.every - P.shop.lure.max * P.shop.lure.per}th`, now: l => `bonus every ${P.bonus.every - l * P.shop.lure.per} rolls` },
  { id: 'clamp', name: 'Clamp', what: `Each level stores one more Hold charge, up to ${P.holds.base + P.shop.clamp.max}`, now: l => `${P.holds.base + l} Hold charge${P.holds.base + l === 1 ? '' : 's'} stored` },
];
export const SHOP_BY_ID = Object.fromEntries(SHOP.map(i => [i.id, i])) as Record<ShopId, ShopItem>;
/** Salvage for the next level of an upgrade, or Infinity at its maximum. */
export function shopCost(id: ShopId, owned: number) {
  const c = P.shop[id];
  return owned >= c.max ? Infinity : Math.ceil(c.base * c.growth ** owned);
}
export const canBuy = (s: DSave, id: ShopId) => s.run.salvage + 1e-9 >= shopCost(id, s.run.shop[id]);
export function buyShop(s: DSave, id: ShopId) {
  if (!canBuy(s, id)) return false;
  s.run.salvage = Math.max(0, s.run.salvage - shopCost(id, s.run.shop[id]));
  s.run.shop[id]++;
  return true;
}
/** The cheapest upgrade you can afford right now, for the pacing bot. */
export const cheapestShop = (s: DSave) => SHOP_IDS.filter(id => canBuy(s, id)).sort((a, b) => shopCost(a, s.run.shop[a]) - shopCost(b, s.run.shop[b]))[0] ?? null;

/* ---------- Badge licences ---------- */
export const isLicensed = (s: DSave, name: string) => s.run.licences.includes(name);
/** Salvage for a licence: base × growth^(bought this dive), halved for a badge your depth can't roll yet. */
export function licenceCost(s: DSave, name: string) {
  const L = P.licences, deeper = badgeAt(name, s.run.depth).count === 0;
  return Math.ceil(L.base * L.growth ** s.run.bought * (deeper ? L.deeper : 1) * (1 - perk(s.meta, 'licence') - (hullHas(s.meta, 'lic20') ? P.hull.licence : 0)));
}
export function buyLicence(s: DSave, name: string) {
  if (isLicensed(s, name) || !badgeAt(name, 1)) return false;
  const cost = licenceCost(s, name);
  if (s.run.salvage + 1e-9 < cost) return false;
  s.run.salvage = Math.max(0, s.run.salvage - cost); s.run.licences.push(name); s.run.bought++;
  return true;
}
/** Grant a licence for free (picks, rewards). Doesn't raise the price of the next one. */
export function grantLicence(s: DSave, name: string) { if (!isLicensed(s, name)) s.run.licences.push(name); }
/** The steadiest unlicensed badge at your depth: the one that hits most often. The pacing bot buys these. */
export function steadiestUnlicensed(s: DSave) {
  return BADGES_AT[s.run.depth - 1].filter(b => b.count > 0 && !isLicensed(s, b.name)).sort((a, b) => b.count - a.count)[0]?.name ?? null;
}

/* ---------- Luck, the Winch and speeds ---------- */
export const luckOf = (s: DSave) => Math.min(P.luck.max, P.luck.base + P.shop.sonar.per * s.run.shop.sonar + s.run.perks.luck + perk(s.meta, 'luck') + (hullHas(s.meta, 'luck') ? P.hull.luck : 0) + s.meta.carry);
export const winchFactorAt = (lvl: number) => P.shop.winch.per ** lvl;
export const winchFactor = (s: DSave) => winchFactorAt(s.run.shop.winch);
/** Speeds the Winch (or the Hull) has unlocked, slowest first. */
export function speedsOf(s: DSave): DSpeed[] {
  const w = s.run.shop.winch, turbo = w >= P.winch.turboAt || hullHas(s.meta, 'turbo');
  return ['show', ...(turbo || w >= P.winch.fastAt || hullHas(s.meta, 'fast') ? ['fast' as const] : []), ...(turbo ? ['turbo' as const] : [])];
}
/** The chosen speed if it's unlocked, else the fastest unlocked one below it. */
export function speedOf(s: DSave): DSpeed {
  if (s.run.tonics.tide > 0 || s.run.current === 'vent') return 'turbo';
  const ok = speedsOf(s), order: DSpeed[] = ['show', 'fast', 'turbo'];
  for (let i = order.indexOf(s.opts.speed); i >= 0; i--) if (ok.includes(order[i])) return order[i];
  return 'show';
}
