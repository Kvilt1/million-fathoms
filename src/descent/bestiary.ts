/* The bestiary: five creatures in each zone, each drawn in ASCII and seen when a roll at that zone's depth
   matches its trigger (a prime, a palindrome, a 7, a good tier...). A roll shows at most one creature, the
   rarest it matches. A first sighting pays Nodules; seeing a whole zone grants its perk forever (perks.ts
   reads it). Pure. */
import { PACING } from './pacing';
import type { DResult } from './score';
import type { Meta } from './state';

export interface Beast { id: string; name: string; zone: number; art: string[]; when: string; test: (r: DResult) => boolean }
const str = (r: DResult) => String(r.n);
const isPrime = (n: number) => { if (n < 2) return false; if (n % 2 === 0) return n === 2; for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false; return true; };
const pal = (r: DResult) => { const s = str(r); return s.length > 1 && s === s.split('').reverse().join(''); };
const sevens = (r: DResult) => str(r).split('7').length - 1;
const ofAKind = (r: DResult) => Math.max(...'0123456789'.split('').map(c => str(r).split(c).length - 1));
const prime = (r: DResult) => isPrime(r.n), tier = (t: number) => (r: DResult) => r.tier >= t;

/** In each zone, rarest first: a roll shows the first one it matches. Deep down every palindrome is already
    Epic (depth 5) or Anomaly (depth 6), so there the palindrome creature comes before those tiers. */
export const BEASTS: Beast[] = [
  { id: 'strider', name: 'Water Strider', zone: 1, art: ['_/|_|\\_'], when: 'a 0', test: r => r.n === 0 },
  { id: 'gull', name: 'Gull', zone: 1, art: ['\\_v_/'], when: 'a 7', test: r => r.n === 7 },
  { id: 'moonjelly', name: 'Moon Jelly', zone: 1, art: [' .-. ', '(   )', ' )|( '], when: 'a 9', test: r => r.n === 9 },
  { id: 'crab', name: 'Sargassum Crab', zone: 1, art: ['(\\/)o_o(\\/)'], when: 'a 4', test: r => r.n === 4 },
  { id: 'flyfish', name: 'Flying Fish', zone: 1, art: ['=<^)>'], when: 'a prime', test: prime },
  { id: 'manta', name: 'Manta Ray', zone: 2, art: ['\\__/^\\__/', '    ~'], when: 'an Epic roll or better', test: tier(4) },
  { id: 'sardines', name: 'Sardine Ball', zone: 2, art: ['<><<><', ' <><<>'], when: 'a multiple of 25', test: r => r.n % 25 === 0 },
  { id: 'turtle', name: 'Sea Turtle', zone: 2, art: [' _____', '<(_|_)>'], when: 'a multiple of 11', test: r => r.n > 9 && r.n % 11 === 0 },
  { id: 'dolphin', name: 'Dolphin', zone: 2, art: ['  _/|', '><___)>'], when: 'a 7 anywhere', test: r => sevens(r) > 0 },
  { id: 'sunfish', name: 'Sunfish', zone: 2, art: ['<(O)'], when: 'a prime', test: prime },
  { id: 'gsquid', name: 'Giant Squid', zone: 3, art: ['<===(oo)', '   ))))))'], when: 'three of a kind', test: r => ofAKind(r) >= 3 },
  { id: 'siphon', name: 'Siphonophore', zone: 3, art: ['o-o-o-o-o-o'], when: 'an Epic roll or better', test: tier(4) },
  { id: 'swordfish', name: 'Swordfish', zone: 3, art: ['----<(((*>'], when: 'two 7s', test: r => sevens(r) >= 2 },
  { id: 'hatchet', name: 'Hatchetfish', zone: 3, art: ['<|o>'], when: 'a palindrome', test: pal },
  { id: 'lantern', name: 'Lanternfish', zone: 3, art: ['*<><'], when: 'a prime', test: prime },
  { id: 'angler', name: 'Anglerfish', zone: 4, art: ['   *', '  /', ',--._', '  o  )><', '`--\''], when: 'an Anomaly roll or better', test: tier(5) },
  { id: 'comb', name: 'Comb Jelly', zone: 4, art: [' ,=. ', '(|||)', ' `-\' '], when: 'an Epic roll or better', test: tier(4) },
  { id: 'viper', name: 'Viperfish', zone: 4, art: ['<vVv(o>'], when: 'three of a kind', test: r => ofAKind(r) >= 3 },
  { id: 'vampire', name: 'Vampire Squid', zone: 4, art: ['/(oo)\\', ' VVVV'], when: 'a palindrome', test: pal },
  { id: 'gulper', name: 'Gulper Eel', zone: 4, art: ['<O)~~~~~~'], when: 'a prime', test: prime },
  { id: 'frilled', name: 'Frilled Shark', zone: 5, art: ['<{{{(====<'], when: 'an Anomaly roll or better', test: tier(5) },
  { id: 'spider', name: 'Sea Spider', zone: 5, art: ['/\\(o)/\\', '\\/   \\/'], when: 'three 7s', test: r => sevens(r) >= 3 },
  { id: 'whale', name: 'Sperm Whale', zone: 5, art: ['   ___________', '<=(___________)=<'], when: 'a palindrome', test: pal },
  { id: 'chimaera', name: 'Chimaera', zone: 5, art: ['<(o)==---'], when: 'an Epic roll or better', test: tier(4) },
  { id: 'dumbo', name: 'Dumbo Octopus', zone: 5, art: ['d(oo)b', ' }}}}'], when: 'a prime', test: prime },
  { id: 'ghost', name: 'Ghost Octopus', zone: 6, art: [' .--.', '( oo )', ' ))((('], when: 'a Mythic roll', test: tier(6) },
  { id: 'seapig', name: 'Sea Pig', zone: 6, art: ['(oo)~~', ' |||| '], when: 'a palindrome', test: pal },
  { id: 'isopod', name: 'Giant Isopod', zone: 6, art: ['(=|=|=|=)'], when: 'an Anomaly roll or better', test: tier(5) },
  { id: 'grenadier', name: 'Grenadier', zone: 6, art: ['<o)=-----'], when: 'an Epic roll or better', test: tier(4) },
  { id: 'tripod', name: 'Tripod Fish', zone: 6, art: ['<o)>', ' /|\\'], when: 'a prime', test: prime },
];
export const BEAST = Object.fromEntries(BEASTS.map(b => [b.id, b])) as Record<string, Beast>;
export const zoneBeasts = (zone: number) => BEASTS.filter(b => b.zone === zone);
/** The creature a roll shows, if any: the rarest one of its depth's zone that it matches. */
export const beastFor = (r: DResult) => BEASTS.find(b => b.zone === r.d && b.test(r)) ?? null;
export const zoneDone = (meta: Meta, zone: number) => zoneBeasts(zone).every(b => meta.beasts[b.id]);
export const zonesDone = (meta: Meta) => [1, 2, 3, 4, 5, 6].filter(z => zoneDone(meta, z));
/** Record a roll's creature. Returns it, whether it's a first sighting, and the zone this completed. */
export function sight(meta: Meta, r: DResult) {
  const b = beastFor(r);
  if (!b) return null;
  const first = !meta.beasts[b.id];
  meta.beasts[b.id] = (meta.beasts[b.id] || 0) + 1;
  if (first) meta.nodules += PACING.bestiary.nodules;
  return { id: b.id, first, done: first && zoneDone(meta, b.zone) ? b.zone : null };
}
