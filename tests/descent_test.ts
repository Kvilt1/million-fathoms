/* Descent mode checks (npm run test:descent):
   - each depth's space size, and every badge's count_d recounted by brute force (depths 1 to 5) or
     against Classic's counts (depth 6); counts sum to the badges earned across the space;
   - EP_d follows 100 / p_d, depth 6 uses Classic's table, and depth 6 scores every roll like Classic;
   - depth 6 tier floors equal Classic's;
   - level requirements rise level by level, and reels are added at exactly the right levels;
   - the save round-trips and repairs bad input. */
import { BADGES, context, earnedBadges, ROLLS } from '../src/game/rules.js';
import { scoreRoll, TIERS, fmt } from '../src/game/score';
import CLASSIC from '../src/game/data.json';
import DATA from '../src/descent/data.json';
import { sizeAt, scoreAt, FLOORS, rollsBelowAt, reelsAt, BADGES_AT, STATS, rollAt, sampleTotal, trend, POSSIBLE, opensAt, badgeAt } from '../src/descent/score';
import { DREVEAL, REVEAL, badgeMs, descentBadgeMs } from '../src/game/timing';
import { TABLE, LEVELS, gain, depthOf, bar, maxed, leadU, rowAt, trenchFm } from '../src/descent/levels';
import { PACING } from '../src/descent/pacing';
import { parseDescent, serializeDescent, loadDescent, saveDescentNow, migrateV1, pressureFor, DESCENT_KEY, V1_KEY, loadMode, saveMode } from '../src/descent/save';
import { freshSave, diveAt, HULL_IDS } from '../src/descent/state';
import { resurface, resurfaceGain, buyHull, hullState, hullCost, archivistMult, keptLicences, BRANCHES, NODE, rankOf, levelCap } from '../src/descent/prestige';
import { startExp, quotaOf, bossOf, activeBoss, progressOf, payOf, recordExp, buyGear, gearCost, leaveShop, endExp, drawExp, freshExp } from '../src/descent/expedition';
import { away, awayRolls, slackFor, autoEvery } from '../src/descent/offline';
import { CURRENTS, currentTerms, currentSalvage, currentLuck, tickCurrent } from '../src/descent/currents';
import { BEASTS, beastFor, sight, zoneDone, zoneBeasts } from '../src/descent/bestiary';
import { dayNo, dayDate, untilNext, dailyBase, dailyNumber, syncDay, drawDaily, recordDaily, toggleDailyLock, dailyDone, dailyTotal, holdsLeft, shareLine, TIER_MARK } from '../src/descent/daily';
import { salvageBase, shopCost, buyShop, luckOf, speedsOf, speedOf, winchFactor, licenceCost, buyLicence, grantLicence, isLicensed, steadiestUnlicensed } from '../src/descent/economy';
import { chooseNumber, seededDice, soundings, seeded } from '../src/descent/sounding';
import { settleRoll, multOf, termsFor } from '../src/descent/settle';
import { runBot } from '../src/descent/bot';
import { fireAll, MODULES, MOD_IDS, type ModCtx, type ModId } from '../src/descent/modules';
import { drawPick, takePick, rerollPick, slotsOf, slotCost, buySlot, buyModule, fillOffers, toggleSlot, addModule, salvageBundle } from '../src/descent/picks';
import { descentRollMs, dHold } from '../src/game/timing';
import { isBonus, bonusEvery, luckNow, pityLuck, pityForced, afterRoll, openCrate, neighbours, nearMiss, hookSalvage } from '../src/descent/hooks';
import { perk, setsDone, stars, masteryMult, nextStar, archive, hitsOf, CASINO } from '../src/descent/perks';
import { newContract, fillContracts, progressContracts, rerollContract, contractText } from '../src/descent/contracts';
import { SETS } from '../src/game/sets';
import { holdCap, mullCap, lockLen, lockPos, reelOf, canLock, toggleLock, pattern, spendHold, drawHeld, grantCharges } from '../src/descent/holds';

const fails: string[] = [];
const ok = (cond: boolean, what: string) => { console.log(cond ? '  ok  ' : '  FAIL', what); if (!cond) fails.push(what); };
const counts = DATA.counts as Record<string, number[]>, eps = DATA.eps as Record<string, number[]>;

/* ---------- Spaces and counts ---------- */
ok(DATA.sizes.join() === '10,100,1000,10000,100000,1000001' && sizeAt(6) === ROLLS, `space sizes ${DATA.sizes.join(', ')}`);
ok([1, 2, 3, 4, 5, 6].map(reelsAt).join() === '1,2,3,4,5,7', 'reels per depth: 1 to 5, then 6 plus the carry reel for 1,000,000');
for (let d = 1; d <= 5; d++) {
  const size = sizeAt(d), got = BADGES.map(() => 0);
  let hits = 0;
  for (let n = 0; n < size; n++) { const s = String(n), x = context(s); BADGES.forEach((b, i) => { if (b.rule(n, s, x)) { got[i]++; hits++; } }); }
  const bad = BADGES.filter((b, i) => counts[b.name][d - 1] !== got[i]);
  const sum = BADGES.reduce((a, b) => a + counts[b.name][d - 1], 0);
  ok(!bad.length, `depth ${d}: all ${BADGES.length} counts match a recount of ${size.toLocaleString('en-US')} numbers${bad.length ? ' (' + bad.slice(0, 3).map(b => b.name).join(', ') + ')' : ''}`);
  ok(sum === hits && BADGES.every(b => counts[b.name][d - 1] <= size), `depth ${d}: counts sum to the ${hits.toLocaleString('en-US')} badges earned across the space`);
  ok(rollsBelowAt(Infinity, d) === size, `depth ${d}: total distribution covers exactly ${size.toLocaleString('en-US')} rolls`);
}
const cc = CLASSIC.counts as Record<string, number>, ce = CLASSIC.eps as Record<string, number>;
ok(BADGES.every(b => counts[b.name][5] === cc[b.name]), 'depth 6: counts equal Classic\'s for all 233 badges');
ok(rollsBelowAt(Infinity, 6) === ROLLS, 'depth 6: distribution covers 1,000,001 rolls');
ok(BADGES.every(b => eps[b.name].every((e, i) => i === 5 || (counts[b.name][i] ? e === Math.round(100 * sizeAt(i + 1) / counts[b.name][i]) : e === 0))), 'depths 1 to 5: EP_d = round(100 / p_d), and 0 where the badge can\'t happen');
ok(BADGES.every(b => eps[b.name][5] === ce[b.name]), 'depth 6: EP table is Classic\'s, quirks included');
ok(BADGES_AT[0].some(b => b.count === 0) && BADGES_AT[5].every(b => b.count > 0), 'some badges are locked by depth at depth 1; none at depth 6');
ok(trend('Six Digits', 6) === 'new' && trend('Seven', 3) === 'up' && trend('Even', 2) === 'same' && trend('Pair', 1) === null, 'value trend vs the depth above');

ok(POSSIBLE.join() === '61,98,139,182,210,233' && [2, 3, 4, 5, 6].map(opensAt).join() === '37,41,43,28,23', `each new reel opens badges: ${[2, 3, 4, 5, 6].map(opensAt).join(', ')}`);

/* ---------- Reveal timing ---------- */
ok(descentBadgeMs('show', 0) === 150 && [1, 2, 3, 4, 5].every(t => descentBadgeMs('show', t) === badgeMs('show', t)), 'Descent Normal: Common badges hold 150 ms, Uncommon and up keep the full hold');
ok(REVEAL.show.badge === 1000 && badgeMs('show', 0) === 1000, 'Classic reveal timing is unchanged');
ok(DREVEAL.fast.hold.every((v, t) => v <= badgeMs('fast', t)) && DREVEAL.show.count[0] < DREVEAL.show.hold[0], 'Descent Fast is never slower than Classic Fast; a Common badge counts up inside its hold');

/* ---------- Depth 6 is Classic ---------- */
const PROTECTED: [number, number][] = [[61287, 4634], [142857, 8131], [420420, 100133055], [1000000, 131081274], [403602, 1759]];
for (const [n, want] of PROTECTED) { const r = scoreAt(n, 6); ok(r.total === want && r.tier === scoreRoll(n).tier, `depth 6: ${n} = ${r.total.toLocaleString('en-US')} EP, ${TIERS[r.tier].name} (Classic ${want.toLocaleString('en-US')})`); }
ok(FLOORS[5].join() === TIERS.map(t => t.floor).join(), `depth 6 tier floors equal Classic's (${FLOORS[5].join(', ')})`);
{
  // every 11th roll by default (about 6 s); FULL=1 checks all 1,000,001 (about 70 s)
  const step = process.env.FULL ? 1 : 11, what = step === 1 ? 'all 1,000,001 rolls' : `every ${step}th roll`;
  let diff = -1; const t = Date.now();
  for (let n = 0; n < ROLLS && diff < 0; n += step) { const a = scoreAt(n, 6), b = scoreRoll(n); if (a.total !== b.total || a.tier !== b.tier || a.pct !== b.pct || a.paid.length !== b.paid.length) diff = n; }
  ok(diff < 0, `depth 6 scores ${what} exactly like Classic (total, tier, rank, paid) in ${((Date.now() - t) / 1000).toFixed(1)}s${diff >= 0 ? `; first difference at ${diff}` : ''}`);
}
{
  // a shallow roll is scored on its own unpadded string: 7 at depth 3 is "7", not "007"
  const r = scoreAt(7, 3);
  ok(r.earned.some(b => b.name === 'Single Digit') && !r.earned.some(b => b.name === 'Three Digits') && r.paid.every(b => b.ep === eps[b.name][2]), 'depth 3: 7 scores as "7" with depth 3 EP');
  ok(earnedBadges(7).length === r.earned.length, 'Descent uses the same rule results as Classic');
}
{
  let inRange = true; for (let d = 1; d <= 6; d++) for (let i = 0; i < 2000; i++) { const n = rollAt(d); if (n < 0 || n >= sizeAt(d) || !Number.isInteger(n)) inRange = false; }
  ok(inRange, 'rolls stay inside each depth\'s space');
  ok(sampleTotal(6, 0) === STATS[5].min && sampleTotal(6, .999999999) === STATS[5].max && sampleTotal(1, .5) >= STATS[0].min, 'distribution sampling spans min to max');
}

/* ---------- Levels ---------- */
ok(TABLE.length === 30 && LEVELS === 30, '30 levels, 5 per depth');
ok(TABLE.every((r, i) => i === 0 || r.req > TABLE[i - 1].req), `requirements rise level by level (${TABLE[0].req.toLocaleString('en-US')} to ${TABLE[29].req.toLocaleString('en-US')})`);
ok(TABLE.every((r, i) => r.start === (i ? TABLE[i - 1].end : 0) && r.end === r.start + r.req), 'levels are back to back in lifetime XP');
ok(TABLE.every((r, i) => Math.abs(r.req / (PACING.levelBase * PACING.levelGrowth ** i) - 1) < .05), `each level needs about ×${PACING.levelGrowth} the last (within rounding to ${PACING.sigFigs} figures)`);
ok(TABLE.every(r => r.depth === depthOf(r.level) && r.step >= 1 && r.step <= 5), 'levels 1 to 5 are depth 1, 6 to 10 depth 2, and so on');
{
  // walk from nothing to the cap one level at a time: reels are added only on the 5th level-up of a depth
  let p = { level: 1, depth: 1, xp: 0 }, quiet = true; const seen: string[] = [];
  for (const row of TABLE) {
    const short = gain(p, row.end - 1 - p.xp); if (short.events.length) quiet = false;
    const g = gain(short.p, 1); p = g.p;
    seen.push(g.events.map(e => e.type === 'max' ? 'max' : `${e.type}:${e.level}/${e.depth}`).join('+'));
  }
  ok(quiet, '1 EP short of filling a bar never levels up');
  const want = TABLE.map(r => r.level === 30 ? 'max' : (r.level % 5 === 0 ? 'digit' : 'level') + `:${r.level + 1}/${depthOf(r.level + 1)}`);
  ok(seen.join() === want.join(), 'digit-up exactly when leaving levels 5, 10, 15, 20 and 25; the cap after level 30');
  ok(seen.filter(s => s.startsWith('digit')).map(s => s.split('/')[1]).join() === '2,3,4,5,6', 'each digit-up opens the next depth, 2 to 6');
  ok(maxed(p) && p.level === 30 && p.depth === 6 && gain(p, 1e9).events.length === 0, 'the cap holds: level 30, depth 6, no more level-ups');
  ok(bar(p).have === bar(p).need, 'the capped bar stays full');
}
{
  const g = gain({ level: 1, depth: 1, xp: 0 }, TABLE[6].start + 5);
  ok(g.p.level === 7 && g.p.depth === 2 && g.events.map(e => e.type).join() === 'level,level,level,level,digit,level', 'one huge roll chains level-ups through a digit-up in order');
  ok(bar(g.p).have === 5, 'XP carries over into the next bar');
  ok(leadU(0, 1) === 0 && leadU(TABLE[4].end, 1) < 1 && leadU(TABLE[5].start, 2) >= 1, 'the lead hangs inside the current depth\'s zone');
}

/* ---------- Economy ---------- */
{
  const med = (d: number) => STATS[d - 1].median;
  ok(salvageBase(med(3), 3) === 1 && salvageBase(med(3) * 100, 3) === 10 && salvageBase(med(3) * 10000, 3) === 100 && salvageBase(0, 2) === 1, 'Salvage: a median roll pays 1, a 100× roll 10, a 10,000× jackpot 100, never less than 1');
  ok(shopCost('ballast', 0) === 15 && shopCost('ballast', 2) === Math.ceil(15 * 1.15 ** 2) && shopCost('winch', 10) === Infinity, 'shop costs grow by their factor, and the Winch stops at 10');
  const s = freshSave(); s.run.salvage = 40;
  ok(buyShop(s, 'winch') && s.run.shop.winch === 1 && s.run.salvage === 15 && !buyShop(s, 'sonar') && s.run.shop.sonar === 0, 'buying spends Salvage, and nothing is bought on credit');
  ok(speedsOf(s).join() === 'show' && (s.opts.speed = 'turbo', speedOf(s)) === 'show', 'a fresh dive plays at Normal only');
  s.run.shop.winch = 5; ok(speedsOf(s).join() === 'show,fast' && speedOf(s) === 'fast', 'Winch 5 unlocks Fast');
  s.run.shop.winch = 10; ok(speedOf(s) === 'turbo' && Math.abs(winchFactor(s) - .9 ** 10) < 1e-12, 'Winch 10 unlocks Turbo, and each level shortens the reveal by 10%');
  ok(dHold('turbo', 0, 1, 8) === 10 && dHold('show', 1, .5) === 500, 'Turbo shares one 80 ms cascade between Common badges; the Winch scales holds');
  s.run.shop.sonar = 3; ok(Math.abs(luckOf(s) - 1.3) < 1e-9, 'Sonar adds 0.1 Luck a level');
}
/* ---------- Licences ---------- */
{
  const s = freshSave();
  ok(['Even', 'Odd', 'Single Digit', 'Zero', 'Nine'].every(n => isLicensed(s, n)) && s.run.licences.length === 13 && s.run.bought === 0, 'a dive starts with Even, Odd and the Single Digit family (Zero to Nine) licensed');
  ok(licenceCost(s, 'Palindrome') === 10 && licenceCost(s, 'Pair') === 5, 'a licence costs 10 Salvage, and a badge depth 1 can\'t roll (Pair) half');
  ok(!buyLicence(s, 'Palindrome') && !isLicensed(s, 'Palindrome'), 'no licence on credit');
  s.run.salvage = 30;
  ok(buyLicence(s, 'Palindrome') && isLicensed(s, 'Palindrome') && s.run.salvage === 20 && licenceCost(s, 'Flush') === 13 && !buyLicence(s, 'Palindrome') && !buyLicence(s, 'Not a badge'), 'buying spends Salvage, the next costs ×1.25, and a badge is licensed once');
  grantLicence(s, 'Flush'); ok(isLicensed(s, 'Flush') && s.run.bought === 1, 'a granted licence is free and doesn\'t raise the price');
  ok(['Heterogeneous', 'Feather', 'Void'].includes(steadiestUnlicensed(s)!), `the bot licenses the steadiest badge first (${steadiestUnlicensed(s)})`);
}
/* ---------- Luck ---------- */
{
  const rng = seeded(7); let two = 0; for (let i = 0; i < 20000; i++) if (soundings(1.5, rng) === 2) two++;
  ok(Math.abs(two / 20000 - .5) < .02 && soundings(1, rng) === 1 && soundings(3, rng) === 3, `Luck 1.5 sounds two numbers half the time (${(two / 200).toFixed(1)}%)`);
  // best of 2 roughly doubles the odds of a top-10% roll at depth 3
  const s = freshSave(); s.run.shop.sonar = 10; const dice = seededDice(11); let epic = 0, epic1 = 0; const N = 20000;
  for (let i = 0; i < N; i++) { if (chooseNumber(s, 3, dice).r.tier >= 4) epic++; }
  const one = freshSave(); for (let i = 0; i < N; i++) { if (chooseNumber(one, 3, dice).r.tier >= 4) epic1++; }
  ok(epic1 / N > .08 && epic1 / N < .12 && Math.abs(epic / epic1 - (1 - .9 ** 2) / .1) < .25, `Luck 2 takes Epic+ rolls from ${(100 * epic1 / N).toFixed(1)}% to ${(100 * epic / N).toFixed(1)}% (1 - 0.9² = 19%)`);
  const snd = chooseNumber(s, 2, seededDice(3));
  ok(snd.ghosts.length === 1 && snd.ghosts[0].total <= snd.r.total && snd.luck === 2, 'Sonar keeps the higher-EP number and shows the other as a ghost');
}
/* ---------- Settling a roll ---------- */
{
  const s = freshSave(), r = scoreAt(7, 1);
  const b = settleRoll(s, r, { dt: 5, rng: seeded(1) }), ep = (nm: string) => r.paid.find(x => x.name === nm)!.ep;
  ok(b.base === ep('Odd') + ep('Seven') && [...b.lic].sort().join() === 'Odd,Seven' && r.total > b.base, `only licensed badges pay: 7 at depth 1 is ${r.total} EP, ${b.base} of it licensed (Odd and Seven)`);
  ok(b.mult === 1 && b.xp === b.base && s.run.xp === b.xp && s.meta.rolls === 1 && s.run.rolls === 1, `a roll pays its licensed EP as XP at MULT 1 (${b.xp})`);
  // a licensed badge outranked by an unlicensed one in its family pays nothing
  let n = 0; while (!scoreAt(n, 3).outranked.length) n++;
  const ro = scoreAt(n, 3), lo = freshSave(); lo.run.licences = [ro.outranked[0].name];
  const bo = settleRoll(lo, ro, { dt: 0, rng: seeded(1) });
  ok(bo.base === 0 && bo.xp === 0 && !bo.lic.size && bo.salvage >= 1, `${ro.outranked[0].name} on ${n} is outranked in its family, so licensing it pays nothing (Salvage still does)`);
  const all = freshSave(); all.run.licences = BADGES_AT[0].map(x => x.name);
  ok(settleRoll(all, scoreAt(7, 1), { dt: 0, rng: seeded(1) }).base === r.total, 'with every badge licensed, XP is the full EP');
  s.run.licences = BADGES_AT[0].map(x => x.name);
  ok(b.salvage === salvageBase(r.total, 1) && s.run.salvage === b.salvage && s.meta.log[0].x === b.xp && s.meta.badges['Single Digit'] === 1 && b.fresh.has('Single Digit'), 'it pays Salvage, logs the XP and records badges');
  s.run.shop.ballast = 5; s.meta.pressureEarned = 10;
  ok(Math.abs(multOf(termsFor(s)) - 1.5 * 1.2) < 1e-9, 'MULT = (1 + 0.1 × Ballast) × (1 + 0.02 × Pressure)');
  const b2 = settleRoll(s, scoreAt(7, 1), { dt: 1, rng: seeded(1) });
  ok(b2.xp === Math.round(r.total * 1.8) && !b2.fresh.size && s.run.play === 6, 'XP is EP × MULT, and play time adds up');
  const huge = scoreAt(7, 1), one = { ...huge.paid.find(x => x.name === 'Seven')!, ep: TABLE[6].start + 5 };
  const big = freshSave(); const g = settleRoll(big, { ...huge, paid: [one], total: one.ep } as ReturnType<typeof scoreAt>, { dt: 0, rng: seeded(1) });
  ok(g.events.map(e => e.type).join() === 'level,level,level,level,digit,level' && big.run.depth === 2, 'a huge roll chains level-ups through a digit-up');
}
/* ---------- Modules ---------- */
{
  ok(MODULES.length === 13 && MODULES.filter(m => m.rare).length === 6, '13 modules, 6 of them rare');
  const ctx = (n: number, d: number, lic: string[] | 'all', more: Partial<ModCtx> = {}): ModCtx => {
    const r = scoreAt(n, d), L = (b: { name: string }) => lic === 'all' || lic.includes(b.name);
    return { r, earned: r.earned.filter(L), paid: r.paid.filter(L), outranked: r.outranked.filter(L), streak: 0, found: 0, ...more };
  };
  const one = (id: ModId, c: ModCtx) => fireAll([id], c)[0] ?? null;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  ok(near(one('luckyCharm', ctx(777, 3, []))!.v, 1.25 ** 3) && one('luckyCharm', ctx(42, 3, [])) === null, 'Lucky Charm: ×1.25 for each 7 (777 is ×1.95), nothing without one');
  ok(one('hotHand', ctx(5, 1, [], { streak: 3 }))!.v === 1.5 && one('hotHand', ctx(5, 1, [])) === null, 'Hot Hand: +0.5 per roll in the streak');
  const o = ctx(0, 1, 'all'), reunion = one('reunion', o)!;
  ok(reunion.kind === 'base' && reunion.v === Math.round(o.outranked.reduce((a, b) => a + b.ep, 0) * .25) && one('reunion', ctx(0, 1, [])) === null, `Family Reunion: licensed outranked badges pay 25% (${reunion.v} EP on 0)`);
  const echo = one('echo', ctx(7, 1, ['Odd', 'Seven']))!;
  ok(echo.kind === 'base' && echo.v === 1000 && echo.note === 'Seven', 'Echo Chamber: the top licensed badge (Seven, 1,000) pays twice');
  ok(near(one('collector', ctx(5, 1, [], { found: 40 }))!.v, .4), 'Collector: +1% per badge found this dive');
  const lowN = (() => { let n = 100; while (scoreAt(n, 3).tier > 1) n++; return n; })();
  const lo = ctx(lowN, 3, []), hi = (() => { let n = 0; while (scoreAt(n, 3).tier < 4) n++; return ctx(n, 3, []); })();
  ok(one('highRoller', lo)!.v === .5 && lo.r.tier < 4 && one('highRoller', hi)!.v === 8, 'High Roller: ×0.5 below Epic, ×8 at Epic and up');
  ok(one('zeroPoint', ctx(0, 1, ['Clean']))!.v === 3 && one('zeroPoint', ctx(0, 1, [])) === null, 'Zero Point: +3 per licensed Void Depth badge (Clean on 0), nothing unlicensed');
  ok(one('prime', ctx(7, 1, []))!.v === 3 && one('prime', ctx(8, 1, [])) === null, 'Prime Directive: ×3 on a prime, licence or not');
  ok(one('mirror', ctx(7, 1, ['Palindrome']))!.v === 4 && one('mirror', ctx(7, 1, [])) === null, 'Mirror Mind: ×4 on a licensed Palindrome');
  const nice = scoreAt(69, 2).earned.find(b => b.name === 'Nice');
  ok(!!nice && one('meme', ctx(69, 2, ['Nice']))!.v === 5 && one('meme', ctx(69, 2, [])) === null, 'Meme Lord: ×5 on a licensed Meme Culture badge (69 is Nice)');
  ok(near(one('ascender', ctx(1357, 4, []))!.v, .9) && one('ascender', ctx(9531, 4, [])) === null, 'Ascender: +0.3 per reel higher than the last (1357: three)');
  const pc = ctx(7, 1, ['Odd', 'Seven', 'Heterogeneous']);
  ok(one('penny', pc)!.v === pc.paid.filter(b => b.tier === 0).length && pc.paid.filter(b => b.tier === 0).length === 2, 'Penny Pincher: +1 per licensed Common badge that pays (Odd, Heterogeneous)');
  ok(one('ballast', lo)!.v === 1.5 && one('ballast', hi) === null, `Ballast: ×1.5 on Trash and Common rolls only (${lowN} at depth 3)`);
  // in a settled roll: MULT = (1 + adds) × muls, and base modules add to the paid EP
  const s = freshSave(); s.run.shop.ballast = 2; s.run.modules = ['prime', 'echo', 'hotHand']; s.run.streak = 1; s.run.cwait = [99, 99, 99]; s.meta.beasts.gull = 1;
  const r = scoreAt(7, 1), b = settleRoll(s, r, { dt: 0, rng: seeded(1) });
  const hot = r.tier >= 2 ? .5 * 2 : 0;
  ok(b.paidEp === 1200 && b.base === 2200 && near(b.mult, (1 + .2 + hot) * 3) && b.xp === Math.round(2200 * b.mult) && b.fires.map(f => f.id).join() === (hot ? 'prime,echo,hotHand' : 'prime,echo'), `a roll of 7 with Prime Directive, Echo Chamber and Hot Hand: ${b.base} EP × ${b.mult.toFixed(2)} = ${b.xp} XP`);
  ok(b.nodules === r.earned.length && s.meta.nodules === b.nodules && settleRoll(s, r, { dt: 0, rng: seeded(1) }).nodules === 0, `every badge's first find pays a Nodule (${b.nodules}), the second find nothing`);
}
/* ---------- Picks and the Rig ---------- */
{
  const s = freshSave();
  const big = { ...scoreAt(7, 1) }; big.paid = [{ ...big.paid.find(x => x.name === 'Seven')!, ep: TABLE[5].start + 1 }];
  const b = settleRoll(s, big as ReturnType<typeof scoreAt>, { dt: 0, rng: seeded(3) });
  ok(b.picks === 5 && s.run.picks.length === 5 && s.run.picks.map(p => p.kind).join() === 'level,level,level,level,reel', 'every level-up queues a pick, and the one that adds a reel is a reel pick');
  ok(s.run.picks.slice(0, 4).every(p => p.cards.length === 3 && p.cards[0].t === 'module') && s.run.picks[4].cards.every(c => c.t === 'module' && MODULES.find(m => m.id === c.id)!.rare), 'a level pick leads with a module; a reel pick offers three rare modules');
  const a1 = JSON.stringify(drawPick(s, 'level', 2, seeded(9))), a2 = JSON.stringify(drawPick(s, 'level', 2, seeded(9)));
  ok(a1 === a2, 'picks are drawn from the generator they are given');
  const ids = new Set<string>(); let n = 0; for (let i = 0; i < 300; i++) for (const c of drawPick(s, 'level', 2, seeded(100 + i)).cards) { ids.add(c.t); if (c.t === 'module') n++; }
  ok(['module', 'licence', 'salvage', 'stat'].every(t => ids.has(t)), 'level picks offer modules, licences, Salvage bundles and run stats');
  const first = s.run.picks[0].cards[0] as { t: 'module'; id: ModId };
  ok(takePick(s, 0)!.t === 'module' && s.run.modules.includes(first.id) && s.run.picks.length === 4, 'taking a module card slots it');
  s.run.picks[0] = { kind: 'level', level: 3, cards: [{ t: 'licence', name: 'Palindrome' }, { t: 'salvage', v: salvageBundle(s) }, { t: 'stat', stat: 'luck', v: .1 }] };
  takePick(s, 0); ok(s.run.licences.includes('Palindrome') && s.run.bought === 0, 'a licence card is free');
  s.run.picks[0] = { kind: 'level', level: 4, cards: [{ t: 'stat', stat: 'luck', v: .1 }, { t: 'salvage', v: 15 }] };
  takePick(s, 0); ok(Math.abs(luckOf(s) - 1.1) < 1e-9, 'a run stat card adds to the dive (+0.1 Luck)');
  const sv = s.run.salvage; s.run.picks[0] = { kind: 'level', level: 5, cards: [{ t: 'salvage', v: 15 }] }; takePick(s, 0); ok(s.run.salvage === sv + 15, 'a Salvage card pays its bundle');
  s.meta.nodules = 0; ok(!rerollPick(s, seeded(1)), 'a reroll needs a Nodule');
  s.meta.nodules = 2; const before = JSON.stringify(s.run.picks[0]); ok(rerollPick(s, seeded(77)) && s.meta.nodules === 1 && JSON.stringify(s.run.picks[0]) !== before, 'a reroll costs one Nodule and redraws the pick');
  // the Rig
  const g = freshSave();
  ok(slotsOf(g) === 3 && slotCost(g) === 30, 'the Rig starts with 3 slots; the 4th costs 30 Nodules');
  g.meta.nodules = 100; ok(!buySlot(g) && g.meta.nodules === 100, 'the Rig opens at level 2 of a dive');
  g.run.level = 2; ok(buySlot(g) && slotsOf(g) === 4 && slotCost(g) === 60 && g.meta.nodules === 70, 'slots cost ×2 each');
  g.meta.slots = 5; ok(slotsOf(g) === 8 && slotCost(g) === Infinity && !buySlot(g), 'eight slots at most');
  const h = freshSave(); h.meta.nodules = 80; h.run.level = 2; fillOffers(h, seeded(5));
  ok(h.run.offers.length === 3 && new Set(h.run.offers).size === 3, 'the Rig shop offers three different modules');
  const pick = h.run.offers[0], cost = MODULES.find(m => m.id === pick)!.rare ? 50 : 25;
  ok(buyModule(h, pick, seeded(6)) && h.run.modules.includes(pick) && h.meta.nodules === 80 - cost && h.run.offers.length === 3 && !h.run.offers.includes(pick), `buying a module costs ${cost} Nodules and restocks the shop`);
  h.run.modules = ['prime', 'echo', 'meme']; addModule(h, 'ballast');
  ok(h.run.stash.includes('ballast') && h.run.modules.length === 3, 'a module that doesn\'t fit waits in the stash');
  ok(!toggleSlot(h, 'ballast') && toggleSlot(h, 'echo') && toggleSlot(h, 'ballast') && h.run.modules.join() === 'prime,meme,ballast' && h.run.stash.join() === 'echo', 'unslot one to slot another');
  ok(MOD_IDS.length === 13, 'every module has an id');
}
/* ---------- Holds and Mulligans ---------- */
{
  ok(lockLen(1) === 1 && lockLen(5) === 5 && lockLen(6) === 6 && lockPos(6, 0) === -1 && lockPos(6, 3) === 2 && reelOf(6, 2) === 3 && lockPos(4, 2) === 2 && reelOf(4, 2) === 2, 'lock positions skip the carry reel at depth 6');
  const s = freshSave(); s.run.depth = 4;
  ok(!canLock(s) && !toggleLock(s, 0), 'nothing locks before a roll at this depth, or without a charge');
  s.meta.last = { n: 4729, d: 4 }; ok(!toggleLock(s, 0), 'no Hold charge, no lock');
  s.run.holds = 1;
  ok(toggleLock(s, 0) && toggleLock(s, 2) && toggleLock(s, 1) && !toggleLock(s, 3) && pattern(s) === '472_', 'locks keep the last roll\'s digits, and one reel always stays open (472_)');
  ok(toggleLock(s, 1) && pattern(s) === '4_2_' && !toggleLock(s, 7), 'a second click unlocks; positions past the reels are refused');
  const d = seeded(3), xs = Array.from({ length: 3000 }, () => drawHeld('4_2_', d));
  ok(xs.every(x => Math.floor(x / 1000) === 4 && Math.floor(x / 10) % 10 === 2) && new Set(xs).size === 100, 'a held roll keeps its locked digits and draws the open ones (all 100 of 4?2?)');
  const p = spendHold(s);
  ok(p === '4_2_' && s.run.holds === 0 && !s.run.lock.length && spendHold(s) === null, 'pressing spends the charge and clears the lock');
  s.meta.last = { n: 37, d: 4 }; s.run.holds = 1; toggleLock(s, 0); toggleLock(s, 1);
  ok(pattern(s) === '00__', 'short numbers lock as their leading zeros (37 at depth 4 is 0037)');
  const six = freshSave(); six.run.depth = 6; six.run.holds = 1; six.meta.last = { n: 1000000, d: 6 };
  ok(toggleLock(six, 0) && pattern(six) === '0_____' && Array.from({ length: 200 }, () => drawHeld(pattern(six)!, d)).every(x => x < 100000), 'depth 6: 1,000,000 locks as 000000 under the carry reel, and a held roll lands under 1,000,000');
  const one = freshSave(); one.run.holds = 1; one.meta.last = { n: 7, d: 1 };
  ok(!toggleLock(one, 0), 'one reel can\'t be held');
  ok(chooseNumber(s, 4, seededDice(9), '4_2_').n.toString().match(/^4\d2\d$/) !== null, 'chooseNumber rolls only the open reels of a held pattern');
  const g = freshSave();
  ok(holdCap(g) === 1 && mullCap(g) === 3, 'you store 1 Hold and 3 Mulligans');
  grantCharges(g, 2); ok(g.run.holds === 1 && g.run.mulls === 2, 'each level-up grants a Hold and a Mulligan, up to the caps');
  g.run.shop.clamp = 4; grantCharges(g, 9); ok(holdCap(g) === 5 && g.run.holds === 5 && g.run.mulls === 3, 'the Clamp stores up to 5 Holds');
  const lv = freshSave(), top = scoreAt(7, 1), big = { ...top.paid.find(x => x.name === 'Seven')!, ep: TABLE[1].start + 5 };
  settleRoll(lv, { ...top, paid: [big], total: big.ep } as ReturnType<typeof scoreAt>, { dt: 0, rng: seeded(1) });
  ok(lv.run.level === 2 && lv.run.holds === 1 && lv.run.mulls === 1, 'settling a level-up grants the charges');
  const dg = freshSave(); dg.run.lock = [0]; const big2 = { ...big, ep: TABLE[6].start + 5 };
  settleRoll(dg, { ...top, paid: [big2], total: big2.ep } as ReturnType<typeof scoreAt>, { dt: 0, rng: seeded(1) });
  ok(dg.run.depth === 2 && !dg.run.lock.length, 'a new reel clears any lock');
  const bad = JSON.parse(serializeDescent(freshSave())); bad.run.holds = -4; bad.run.mulls = 'x'; bad.run.lock = [9, 'a', 1];
  const fixed = parseDescent(JSON.stringify(bad));
  ok(fixed.run.holds === 0 && fixed.run.mulls === 0 && Array.isArray(fixed.run.lock), 'save repair fixes bad holds, Mulligans and locks');
  const o = { speed: 'show' as const, reels: 3, tier: 1, badges: [0], outranked: false, events: [], winch: 1 };
  ok(descentRollMs({ ...o, mullWindows: 1 }) > descentRollMs(o) && descentRollMs({ ...o, mullWindows: 2, mullsUsed: 1 }) > descentRollMs({ ...o, mullWindows: 1 }), 'Mulligan windows and re-spins add play time');
}
/* ---------- Per-roll hooks ---------- */
{
  const P = PACING, rng = seeded(5);
  // bonus soundings
  const s = freshSave();
  ok(s.run.bonusIn === 9 && !isBonus(s) && bonusEvery(s) === 10, 'a dive starts 9 rolls from its first bonus sounding');
  for (let i = 0; i < 9; i++) afterRoll(s, 1, { dt: 1, rng: () => .9 });
  const l0 = luckNow(s), sv = hookSalvage(s);
  ok(isBonus(s) && l0 === 2 && sv === 2, 'the 10th roll is a bonus sounding: Luck ×2, Salvage ×2');
  const h = afterRoll(s, 1, { dt: 1, rng: () => .9 });
  ok(h.bonus && s.run.bonusIn === 9 && !isBonus(s), 'after a bonus sounding the countdown restarts');
  s.run.shop.lure = 5; ok(bonusEvery(s) === 5, 'the Lure brings it down to every 5th roll');
  const sb = freshSave(); sb.run.bonusIn = 0; const rb = scoreAt(42, 2), bb = settleRoll(sb, rb, { dt: 1, rng: () => .9 });
  ok(bb.salvage === salvageBase(rb.total, 2) * 2 && bb.hooks.bonus, 'settling a bonus sounding pays Salvage ×2');
  // pity
  const p = freshSave();
  ok(pityLuck(p) === 0 && !pityForced(p), 'no pity on a fresh dive');
  p.run.pity = 18; ok(pityLuck(p) === 0, 'roll 19 has no pity Luck');
  p.run.pity = 19; ok(Math.abs(pityLuck(p) - .2) < 1e-9 && Math.abs(luckNow(p) - 1.2) < 1e-9, 'roll 20 adds 0.2 Luck');
  p.run.pity = 33; ok(Math.abs(pityLuck(p) - 3) < 1e-9 && !pityForced(p), 'roll 34 adds 3 Luck');
  p.run.pity = 34; ok(pityForced(p), 'roll 35 is forced');
  let forcedOk = true;
  for (const d of [1, 2, 3, 4, 6]) for (let seed = 1; seed <= 15; seed++) { const q = freshSave(); q.run.depth = d; q.run.pity = 34; const c = chooseNumber(q, d, seededDice(seed)); if (c.r.tier < P.pity.tier || !(c.forced || c.r.tier >= 4)) forcedOk = false; }
  ok(forcedOk, 'a forced roll is Epic or better at every depth');
  afterRoll(p, 2, { dt: 1, rng: () => .9 }); ok(p.run.pity === 34, 'a roll under Epic counts up (to the cap)');
  const ph = afterRoll(p, 4, { dt: 1, rng: () => .9 }); ok(p.run.pity === 0 && ph.pityHit, 'an Epic+ resets pity');
  // with pity, no gap passes 35 rolls: 3,000 rolls at depth 3
  const g = freshSave(); g.run.depth = 3; const dice = seededDice(11); let gap = 0, maxGap = 0;
  for (let i = 0; i < 3000; i++) { const c = chooseNumber(g, 3, dice); afterRoll(g, c.r.tier, { dt: 1, rng: dice.rng }); gap = c.r.tier >= 4 ? 0 : gap + 1; maxGap = Math.max(maxGap, gap); g.run.crates = 0; }
  ok(maxGap < P.pity.hard, `pity: the longest wait for an Epic+ in 3,000 rolls is ${maxGap} (under ${P.pity.hard})`);
  // Fever
  const f = freshSave();
  for (let i = 0; i < 40 && !f.run.fever; i++) afterRoll(f, 5, { dt: 1, rng: () => .9 });
  ok(f.run.fever && f.run.heat >= P.fever.start, `Anomaly rolls heat up to Fever (heat ${f.run.heat.toFixed(2)})`);
  ok(termsFor(f).some(t => t.src === 'Fever' && t.kind === 'mul' && t.v === 2), 'Fever multiplies MULT by 2');
  const before = f.run.heat; afterRoll(f, 1, { dt: 1, rng: () => .9 });
  ok(Math.abs(f.run.heat - (before - P.fever.burn)) < 1e-9, 'in Fever a Common roll adds no heat and burns some');
  let end = null; for (let i = 0; i < 40 && !end; i++) end = afterRoll(f, 1, { dt: 1, rng: () => .9 }).fever;
  ok(end === 'end' && !f.run.fever && f.run.heat === P.fever.after, 'Fever ends when heat burns down, and heat falls back');
  const idle = freshSave(); idle.run.heat = .5; afterRoll(idle, 1, { dt: P.fever.grace + 10, rng: () => .9 });
  ok(Math.abs(idle.run.heat - (.5 - P.fever.cool - P.fever.idle * 10 + P.fever.steps[1])) < 1e-9, 'heat cools for time past the grace between presses');
  // flotsam and tonics
  const c = freshSave();
  ok(afterRoll(c, 1, { dt: 1, rng: () => .01 }).crate && c.run.crates === 1 && !afterRoll(c, 1, { dt: 1, rng: () => .5 }).crate, 'a crate drops with chance 1 in 25');
  c.run.crates = P.flotsam.max; ok(!afterRoll(c, 1, { dt: 1, rng: () => .01 }).crate && c.run.crates === P.flotsam.max, 'crates wait up to a cap');
  const seq = (xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };
  const w = P.flotsam.weights, tot = w.salvage + w.nodules + w.hold + w.tonic, at = (k: number) => (k + .5) / tot;
  const o1 = freshSave(); o1.run.crates = 1; o1.run.depth = 3;
  const x1 = openCrate(o1, seq([at(0), at(0), at(0)]))!;
  ok(x1.kind === 'salvage' && x1.k === 3 && x1.amount === 80 && o1.run.salvage === 80 && o1.run.crates === 0, `three $ at depth 3 pay ${x1.amount} Salvage`);
  ok(openCrate(o1, rng) === null, 'no crate, nothing to open');
  const o2 = freshSave(); o2.run.crates = 1; const x2 = openCrate(o2, seq([at(w.salvage), at(w.salvage), at(0)]))!;
  ok(x2.kind === 'nodules' && x2.k === 2 && o2.meta.nodules === P.flotsam.nodules[1], 'two N pay 3 Nodules');
  const o3 = freshSave(); o3.run.crates = 1; o3.run.holds = holdCap(o3); const hi = w.salvage + w.nodules;
  const x3 = openCrate(o3, seq([at(hi), at(hi), at(0)]))!;
  ok(x3.kind === 'salvage' && o3.run.holds === holdCap(o3), 'a Hold past the cap pays Salvage instead');
  const o4 = freshSave(); o4.run.crates = 1; const tn = tot - .5;
  const x4 = openCrate(o4, seq([tn / tot, tn / tot, tn / tot, 0]))!;
  ok(x4.kind === 'tonic' && x4.tonic === 'brine' && o4.run.tonics.brine === P.tonics.brine.rolls * 2 && Math.abs(luckNow(o4) - 2) < 1e-9, 'three T: Lucky Brine for 40 rolls, Luck +1');
  const t = freshSave(); t.run.tonics = { brine: 1, tide: 2, magnet: 3 }; t.run.shop.winch = 0;
  ok(speedOf(t) === 'turbo' && hookSalvage(t) === 2, 'Quick Tide plays at Turbo, the Magnet doubles Salvage');
  const te = afterRoll(t, 1, { dt: 1, rng: () => .9 });
  ok(te.ended.join() === 'brine' && t.run.tonics.tide === 1 && t.run.tonics.magnet === 2, 'tonics count down in rolls');
  // near miss
  ok(neighbours(123456, 6).length === 54 && neighbours(1000000, 6).length === 0 && neighbours(7, 1).length === 9 && neighbours(7, 3).every(x => x.pat.length === 3), 'neighbours: 54 at depth 6, none past 999,999, padded patterns');
  const nm = nearMiss(12321 + 1, 5, () => true, new Set(scoreAt(12322, 5).paid.map(b => b.name)));
  ok(!!nm && nm.pat.split('_').length === 2 && neighbours(12322, 5).some(x => x.n === nm.n) && scoreAt(nm.n, 5).paid.some(b => b.name === nm.name && b.ep === nm.ep && b.tier >= 2), `near miss on 12,322: ${nm?.name} (+${nm?.ep}) at ${nm?.pat}`);
  ok(nearMiss(12322, 5, () => false, new Set()) === null, 'unlicensed badges are never near misses');
}
/* ---------- Set perks, mastery and the Archive ---------- */
{
  const P = PACING, all = (name: string) => Object.fromEntries(SETS.find(x => x.name === name)!.members.map(m => [m, 1]));
  ok(SETS.every(x => P.setPerks[x.name]) && Object.keys(P.setPerks).length === 16, 'all 16 sets have a perk');
  const s = freshSave();
  ok(!setsDone(s.meta).length && perk(s.meta, 'luck') === 0, 'no sets, no perks');
  s.meta.badges = { ...all('Lucky Sevens') };
  ok(setsDone(s.meta).join() === 'Lucky Sevens' && Math.abs(luckOf(s) - 1.1) < 1e-9, 'Lucky Sevens: Luck +0.1');
  s.meta.badges = { ...s.meta.badges, ...all('Deep Space'), ...all('Mathematical Constants') };
  ok(Math.abs(perk(s.meta, 'mult') - .2) < 1e-9 && termsFor(s).some(t => t.src === 'Set perks' && Math.abs(t.v - .2) < 1e-9), 'Deep Space and Mathematical Constants: +20% MULT');
  const h = freshSave(); h.meta.badges = all('Sacred Geometry'); ok(holdCap(h) === 2, 'Sacred Geometry: store 1 more Hold');
  const m = freshSave(); m.meta.badges = all('Meme Culture'); ok(bonusEvery(m) === 9, 'Meme Culture: bonus soundings 1 roll sooner');
  const v = freshSave(); v.meta.badges = all('The Void'); v.run.pity = 29; ok(pityForced(v), 'The Void: pity guarantees an Epic at roll 30');
  const c = freshSave(); c.meta.badges = all('Counting'); c.run.pity = 19; ok(Math.abs(pityLuck(c) - .4) < 1e-9, 'Counting: pity Luck builds twice as fast');
  const l = freshSave(); const base = licenceCost(l, 'Pair'); l.meta.badges = all('Digit Counts'); ok(licenceCost(l, 'Pair') === Math.ceil(base * .9 - 1e-9) || licenceCost(l, 'Pair') < base, 'Digit Counts: licences cost 10% less');
  const e = freshSave(); e.meta.badges = all('Emergency Services'); ok(mullCap(e) === 4, 'Emergency Services: store 1 more Mulligan');
  grantCharges(e, 1, 1); ok(e.run.mulls === 2, 'Emergency Services: a new reel grants an extra Mulligan');
  const o = freshSave(); o.meta.badges = all('On the Clock'); o.run.crates = 1;
  const w = P.flotsam.weights, tot = w.salvage + w.nodules + w.hold + w.tonic, tn = (tot - .5) / tot;
  openCrate(o, (() => { const xs = [tn, tn, tn, 0]; let i = 0; return () => xs[i++ % 4]; })());
  ok(o.run.tonics.brine === Math.round(P.tonics.brine.rolls * 2 * 1.25), 'On the Clock: tonics last 25% longer');
  const pt = freshSave(); pt.meta.badges = all('Periodic Table');
  const pb = settleRoll(pt, scoreAt(42, 2), { dt: 0, rng: seeded(1) });
  ok(pb.nodules === pb.fresh.size * 2, 'Periodic Table: 2 Nodules for every first find');
  // mastery
  ok(stars(9) === 0 && stars(10) === 1 && stars(50) === 2 && stars(250) === 3 && stars(1000) === 4 && masteryMult(9) === 1 && masteryMult(10) === 1.5 && masteryMult(1000) === 5 && nextStar(12) === 50 && nextStar(1000) === null, 'mastery: stars at 10, 50, 250 and 1,000 hits pay ×1.5, ×2, ×3, ×5');
  const ms = freshSave(), r7 = scoreAt(7, 1), b0 = settleRoll(structuredClone(ms), r7, { dt: 0, rng: seeded(1) });
  ms.meta.badges = { Odd: 49, Seven: 9 };
  const b1 = settleRoll(ms, r7, { dt: 0, rng: seeded(1) }), ep = (nm: string) => r7.paid.find(x => x.name === nm)!.ep;
  ok(b1.paidEp === Math.round(ep('Odd') * 2 + ep('Seven') * 1.5) && b1.boost === b1.paidEp - b0.paidEp && b1.r.total === b0.r.total, `mastery: Odd's 50th hit pays ×2 and Seven's 10th ×1.5 (paid EP ${b0.paidEp} → ${b1.paidEp}), while EP stays ${r7.total}`);
  const cs = freshSave(); cs.meta.badges = all('The Casino'); cs.run.licences = BADGES_AT[2].map(x => x.name);
  let pn = 100; while (!scoreAt(pn, 3).paid.some(x => CASINO.has(x.name))) pn++;
  const rc = scoreAt(pn, 3), bc = settleRoll(cs, rc, { dt: 0, rng: seeded(1) });
  const exp = rc.paid.reduce((a, x) => a + x.ep * masteryMult(cs.meta.badges[x.name]) * (CASINO.has(x.name) ? 1.25 : 1), 0);
  ok(bc.paidEp === Math.round(exp), `The Casino: Casino badges pay +25% XP (${pn} at depth 3)`);
  const ar = freshSave(); ar.meta.badges = { Even: 3, Odd: 1, Pair: 9 }; ok(archive(ar.meta) === 3, 'the Archive is 1% per distinct badge found');
}
/* ---------- Contracts ---------- */
{
  const C = PACING.contracts, s = freshSave(), rng = seeded(21);
  fillContracts(s, rng, 5000);
  ok(s.run.contracts.length === 3 && !s.run.cwait.length && new Set(s.run.contracts.map(c => c.id)).size === 3, 'a dive fills three contract slots');
  ok(s.run.contracts.every(c => c.need > 0 && c.have === 0 && contractText(c).length > 5), `contracts read: ${s.run.contracts.map(contractText).join('; ')}`);
  let finds = 0, kinds = new Set<string>();
  for (let i = 0; i < 300; i++) { const t = freshSave(); t.run.depth = 3; const c = newContract(t, seeded(i), 8000); kinds.add(c.kind); if (c.kind === 'find') { finds++; const b = badgeAt(c.name!, 3); if (!(b.count > 0 && c.need >= 1 && c.need <= C.maxFind)) finds = -999; } }
  ok(finds > 0 && ['find', 'tier', 'xp', 'salvage', 'fresh'].every(k => kinds.has(k)), `contract kinds at depth 3: ${[...kinds].join(', ')}`);
  // progress and pay: a find contract for Even
  const p = freshSave(); p.run.contracts = [{ id: 1, kind: 'find', name: 'Even', need: 2, have: 0, reward: { t: 'nodules', v: 3 } }, { id: 2, kind: 'tier', tier: 4, need: 2, within: 3, have: 0, recent: [], reward: { t: 'hold' } }, { id: 3, kind: 'xp', need: 1000, have: 0, reward: { t: 'tonic', id: 'magnet' } }];
  const f = (o: Partial<{ tier: number; earned: string[]; xp: number; roll: number }>) => progressContracts(p, { tier: 1, earned: [], fresh: 0, xp: 0, salvage: 0, fever: false, roll: 1, ...o });
  ok(!f({ earned: ['Even'], roll: 1 }).length && p.run.contracts[0].have === 1, 'a find contract counts hits');
  ok(!f({ tier: 4, roll: 2 }).length && !f({ tier: 1, roll: 3 }).length && !f({ tier: 1, roll: 4 }).length && !f({ tier: 4, roll: 5 }).length, 'tier contracts need their rolls inside the window');
  const d1 = f({ tier: 4, earned: ['Even'], xp: 1200, roll: 6 });
  ok(d1.map(c => c.id).join() === '1,2,3' && p.meta.nodules === 3 && p.run.holds === 1 && p.run.tonics.magnet === 30 && !p.run.contracts.length && p.run.cwait.join() === '5,5,5', 'finished contracts pay Nodules, a Hold and a tonic, and new ones wait 5 rolls');
  for (let i = 0; i < 5; i++) f({ roll: 7 + i });
  fillContracts(p, rng, 5000); ok(p.run.contracts.length === 3, 'replacements arrive after the wait');
  const rr = freshSave(); fillContracts(rr, rng, 5000); const before = rr.run.contracts[1].id;
  ok(!rerollContract(rr, before, rng, 5000), 'a reroll needs Salvage');
  rr.run.salvage = 7; ok(rerollContract(rr, before, rng, 5000) && rr.run.salvage === 2 && rr.run.contracts[1].id !== before && rr.run.contracts.length === 3, 'a reroll costs 5 Salvage and replaces the contract in place');
  // settle fills and progresses them
  const st2 = freshSave(); settleRoll(st2, scoreAt(4, 1), { dt: 1, rng: seeded(2) });
  ok(st2.run.contracts.length === 3, 'the first roll brings three contracts');
  const bad = JSON.parse(serializeDescent(st2)); bad.run.contracts.push({ kind: 'nope' }, { id: 9, kind: 'find', name: 'No Such Badge', need: 1, have: 0, reward: { t: 'hold' } }); bad.run.cwait = [-1, 'x', 4, 4, 4];
  const fx = parseDescent(JSON.stringify(bad));
  ok(fx.run.contracts.length === 3 && fx.run.cwait.length === 0, 'save repair drops broken contracts and extra waits');
}
/* ---------- Resurface and the Hull ---------- */
{
  ok(HULL_IDS.every(id => NODE[id]) && BRANCHES.length === 5 && BRANCHES.map(b => b.nodes.length).join() === '5,4,4,5,4', 'the Hull: 5 branches (Winch, Sonar, Charter, Archive, Descent), 22 nodes');
  const s = freshSave();
  ok(resurfaceGain(s) === 0 && resurface(s) === 0 && s.meta.dives === 0, 'a dive under 1,000,000 XP pays no Pressure and can\'t resurface');
  Object.assign(s.run, { level: 17, depth: 4, xp: 64e6 + 5, salvage: 300, rolls: 999, shop: { ...s.run.shop, sonar: 4 }, perks: { salvage: 0, luck: .3, mult: .2 }, modules: ['hotHand', 'prime'] as ModId[], at: 2 });
  s.run.licences.push('Pair', 'Palindrome', 'Flush', 'Repdigit'); s.meta.last = { n: 1234, d: 4 }; s.meta.badges = { Pair: 5 }; s.meta.nodules = 9;
  ok(resurfaceGain(s) === 4, 'resurfacing at 64M XP pays 4 Pressure');
  const g = resurface(s);
  ok(g === 4 && s.meta.pressure === 4 && s.meta.pressureEarned === 4 && s.meta.dives === 1 && s.run.level === 1 && s.run.depth === 1 && s.run.xp === 0 && s.run.salvage === 0 && s.run.modules.length === 0 && s.run.licences.length === PACING.licences.start.length && s.run.at === 0, 'Resurface: +4 Pressure, and the dive starts over at level 1 with nothing bought');
  ok(s.meta.badges.Pair === 5 && s.meta.nodules === 9 && s.meta.last === null && s.meta.carry === 0, 'Resurface keeps badges and Nodules, and forgets the last roll');
  // buying nodes: in order, for Pressure
  ok(hullState(s.meta, 'turbo') === 'locked' && !buyHull(s.meta, 'turbo') && hullState(s.meta, 'fast') === 'ok', 'a branch\'s nodes come in order');
  const P0 = () => s.meta.pressure;
  ok(buyHull(s.meta, 'fast') && P0() === 3 && hullState(s.meta, 'fast') === 'own' && !buyHull(s.meta, 'fast') && hullCost('turbo') === 3 && buyHull(s.meta, 'turbo') && P0() === 0, 'nodes cost 1, 3, 6, 12, 20 Pressure by position, once each');
  ok(hullState(s.meta, 'trench') === 'locked', 'the Trench waits for the rest of its branch');
  ok(speedsOf(s).join() === 'show,fast,turbo' && s.run.shop.winch === 0, 'Fast and Turbo from the start unlock both speeds without the Winch');
  // every other node's effect
  const h = freshSave(), base = { luck: luckOf(h), every: bonusEvery(h), cap: holdCap(h), lic: licenceCost(h, 'Pair') };
  h.meta.hull = ['luck', 'bonus8', 'hold2', 'lic20', 'mastery2'];
  ok(Math.abs(luckOf(h) - base.luck - .2) < 1e-9 && bonusEvery(h) === base.every - 2 && holdCap(h) === base.cap + 1 && licenceCost(h, 'Pair') === Math.ceil(base.lic * .8), 'Sonar and Charter nodes: Luck +0.2, bonus every 8th roll, +1 Hold stored, licences 20% cheaper');
  h.run.depth = 2; h.run.holds = 0; grantCharges(h, 1); ok(h.run.holds === 2, 'Double Hold: a level-up grants 2 Hold charges');
  h.meta.badges = { Pair: 30 }; ok(hitsOf(h.meta, 'Pair') === 60 && stars(hitsOf(h.meta, 'Pair')) === 2, 'Fast mastery: every hit counts twice toward stars');
  const a = freshSave(); a.meta.badges = Object.fromEntries(BADGES.slice(0, 120).map(b => [b.name, 1]));
  ok(archivistMult(a.meta) === 1, 'no Archivist: no Archive MULT');
  a.meta.hull = ['arch1']; ok(Math.abs(archivistMult(a.meta) - 1.12) < 1e-9 && termsFor(a).some(t => t.src === 'Archivist' && Math.abs(t.v - 1.12) < 1e-9), 'Archivist I: MULT ×(1 + Archive × 0.1), ×1.12 at 120%');
  a.meta.hull = ['arch1', 'arch2', 'arch3']; ok(Math.abs(archivistMult(a.meta) - 1.6) < 1e-9, 'Archivist III: ×(1 + Archive × 0.5)');
  const pd = freshSave(); pd.meta.badges = Object.fromEntries(SETS.find(x => x.name === 'Deep Space')!.members.map(n => [n, 1]));
  const once = perk(pd.meta, 'mult'); pd.meta.hull = ['perks2']; ok(once > 0 && perk(pd.meta, 'mult') === 2 * once, 'Set perks doubled');
  // the Charter and the Descent branch carry things into the next dive
  const c = freshSave(); c.meta.hull = ['keep3', 'keepMod', 'depth2', 'carry'];
  Object.assign(c.run, { level: 18, depth: 4, xp: 30e6, modules: ['prime', 'hotHand'] as ModId[], shop: { ...c.run.shop, sonar: 5 }, perks: { salvage: 0, luck: .5, mult: 0 } });
  c.run.licences.push('Pair', 'Palindrome', 'Flush', 'Repdigit');
  ok(keptLicences(c).join() === 'Pair,Palindrome,Flush', 'Keep 3 licences keeps the first three bought');
  resurface(c);
  ok(c.run.level === 6 && c.run.depth === 2 && c.run.xp === TABLE[5].start && c.run.modules.join() === 'prime' && ['Pair', 'Palindrome', 'Flush'].every(n => isLicensed(c, n)) && !isLicensed(c, 'Repdigit'), 'the next dive starts at depth 2 (level 6) with 3 licences and the first module');
  ok(Math.abs(c.meta.carry - .1) < 1e-9 && Math.abs(luckOf(c) - (PACING.luck.base + .1)) < 1e-9, 'Echo carries 10% of the last dive\'s bought and picked Luck');
  c.meta.hull.push('depth3'); c.run.xp = 2e6; resurface(c); ok(c.run.level === 11 && c.run.depth === 3, 'Start at depth 3: level 11');
  // the depth selector
  ok(diveAt(c) === 3, 'without the selector a dive rolls at its deepest depth');
  c.run.at = 1; ok(diveAt(c) === 3, 'a chosen depth needs the depth selector');
  c.meta.hull.push('selector'); ok(diveAt(c) === 1, 'with it, the dive rolls at the chosen depth');
  c.run.at = 3; ok(diveAt(c) === 3, 'choosing the deepest depth is the same as no choice');
  // Pressure ever earned adds to MULT
  const pm = freshSave(); pm.meta.pressureEarned = 10; ok(termsFor(pm).some(t => t.src === 'Pressure' && Math.abs(t.v - 1.2) < 1e-9), 'each Pressure earned: +2% MULT');
}
/* ---------- Time away ---------- */
{
  const s = freshSave();
  ok(awayRolls(s, 3600) === 0 && slackFor(3 * 3600) === 0 && slackFor(4 * 3600) === 100, 'no offline rolls without the Hull; 4 hours away is slack water');
  s.meta.hull = ['offline'];
  ok(awayRolls(s, 30) === 0 && awayRolls(s, 3600) === 600 && awayRolls(s, 24 * 3600) === awayRolls(s, 8 * 3600) && awayRolls(s, 8 * 3600) === 4800, 'offline: a roll every 3 s at half pace (600 an hour), capped at 8 hours');
  s.meta.hull.push('auto2'); ok(autoEvery(s) === 1.5 && awayRolls(s, 3600) === 1200, 'Faster auto doubles it');
  const t = Date.now(), lb = away(s, 5 * 3600, seededDice(4))!;
  ok(lb.rolls === 6000 && s.meta.rolls === 6000 && lb.xp > 0 && s.run.level > 1 && lb.levels[1] === s.run.level && lb.best !== null && s.meta.slack === 100 && lb.slack === 100, `5 hours away: ${lb.rolls} real rolls (${Date.now() - t} ms), Lv 1 to ${s.run.level}, and slack water`);
  const sl = freshSave(); sl.meta.slack = 2;
  ok(termsFor(sl).some(t => t.src === 'Slack water' && t.v === 2), 'slack water: MULT ×2');
  const x1 = settleRoll(sl, scoreAt(7, 1), { dt: 1, rng: seeded(1) }); settleRoll(sl, scoreAt(7, 1), { dt: 1, rng: seeded(1) });
  ok(x1.terms.some(t => t.src === 'Slack water') && sl.meta.slack === 0 && !termsFor(sl).some(t => t.src === 'Slack water'), 'it counts down one roll at a time');
  ok(away(freshSave(), 30, seededDice(1)) === null, 'a short absence changes nothing');
}
/* ---------- Currents ---------- */
{
  const s = freshSave(), rng = seeded(11);
  ok(s.run.current === null && s.run.curIn === PACING.currents.every, 'a dive starts 8 minutes of play from its first current');
  let t = 0, ev = tickCurrent(s, 0, rng);
  while (!ev.start && t < 1000) { ev = tickCurrent(s, 5, rng); t += 5; }
  ok(ev.start !== null && t === 480 && s.run.current === ev.start && s.run.curLeft === 90, `a current starts after 480 s of play (${CURRENTS[ev.start!].name})`);
  let u = 0; do { ev = tickCurrent(s, 5, rng); u += 5; } while (!ev.end && u < 1000);
  ok(u === 90 && s.run.current === null && s.run.curIn >= 360 && s.run.curIn <= 600, `it runs 90 s of play, and the next comes in ${s.run.curIn} s`);
  const c = freshSave(), m = (id: typeof c.run.current, n: number, d = 6) => { c.run.current = id; return multOf(currentTerms(c, scoreAt(n, d))); };
  ok(m('tide', 172) === 3 && m('tide', 123) === 1 && m('whale', 12321) === 5 && m('whale', 12345) === 1 && m('blackout', 5) === 2 && m(null, 777) === 1, 'Red Tide ×3 on a 7, Whale Song ×5 on a palindrome, Blackout ×2');
  c.run.current = 'vent'; ok(currentSalvage(c) === 1.5 && speedOf(c) === 'turbo', 'Thermal Vent: Turbo speed and ×1.5 Salvage');
  const l0 = luckNow(c); c.run.current = 'brine'; ok(currentLuck(c) === 1 && Math.abs(luckNow(c) - l0 - 1) < 1e-9, 'Brine Pool: Luck +1');
  const st = freshSave(); st.run.curIn = 1; st.run.licences.push('Seven');
  const b1 = settleRoll(st, scoreAt(7, 1), { dt: 2, rng: seeded(3) });
  st.run.current = 'tide'; const b2 = settleRoll(st, scoreAt(7, 1), { dt: 2, rng: seeded(3) });
  ok(b1.current.start !== null && b2.terms.some(t => t.src === 'Red Tide' && t.v === 3), 'settle starts a current after the roll; the next roll is under it');
}
/* ---------- The bestiary ---------- */
{
  ok(BEASTS.length === 30 && [1, 2, 3, 4, 5, 6].every(z => zoneBeasts(z).length === 5) && new Set(BEASTS.map(b => b.id)).size === 30, 'the bestiary: 6 zones of 5 creatures');
  const found = new Set<string>();
  for (let d = 1; d <= 5; d++) for (let n = 0; n < 10 ** d; n++) { const b = beastFor(scoreAt(n, d)); if (b) found.add(b.id); }
  for (let n = 0; n <= 1000000 && found.size < 30; n += n < 20000 ? 1 : 997) { const b = beastFor(scoreAt(n, 6)); if (b) found.add(b.id); }
  const miss = BEASTS.filter(b => !found.has(b.id)).map(b => b.name);
  ok(!miss.length, `every creature can be seen at its depth${miss.length ? ': missing ' + miss.join(', ') : ''}`);
  ok(beastFor(scoreAt(7, 1))!.name === 'Gull' && beastFor(scoreAt(2, 1))!.name === 'Flying Fish' && beastFor(scoreAt(6, 1)) === null && beastFor(scoreAt(12321, 5)) !== null, 'a roll shows the rarest creature it matches, or none');
  const s = freshSave(), n0 = s.meta.nodules;
  const a = sight(s.meta, scoreAt(7, 1)), b = sight(s.meta, scoreAt(7, 1));
  ok(a!.first && !b!.first && s.meta.beasts.gull === 2 && s.meta.nodules === n0 + PACING.bestiary.nodules, 'a first sighting pays 2 Nodules; the next ones count');
  const l0 = luckOf(s);
  let done = null; for (const n of [0, 9, 4, 2]) done = sight(s.meta, scoreAt(n, 1))!.done ?? done;
  ok(done === 1 && zoneDone(s.meta, 1) && Math.abs(luckOf(s) - l0 - PACING.bestiary.perks[0].v) < 1e-9, 'seeing the whole Surface Film grants its perk: Luck +0.1');
  const st = freshSave(); const br = settleRoll(st, scoreAt(0, 1), { dt: 1, rng: seeded(1) });
  ok(br.beast?.id === 'strider' && br.beast.first && st.meta.beasts.strider === 1, 'settle records the roll\'s creature');
}
/* ---------- The Trench and ranks ---------- */
{
  const r30 = TABLE[LEVELS - 1], r31 = rowAt(31), r32 = rowAt(32);
  ok(r31.start === r30.end && Math.abs(r31.req / r30.req - 1.25) < .06 && Math.abs(r32.req / r31.req - 1.25) < .06 && r32.depth === 6 && rowAt(12) === TABLE[11], `Trench rows go on past 30, each ×1.25 (${r31.req.toExponential(2)}, ${r32.req.toExponential(2)})`);
  const p30 = { level: 30, depth: 6, xp: r30.start }, big = r32.end - r30.start + 1;
  const capped = gain(p30, big), open = gain(p30, big, Infinity);
  ok(capped.p.level === 30 && capped.events.map(e => e.type).join() === 'max' && open.p.level === 33 && open.events.map(e => e.type).join() === 'trench,trench,trench' && !maxed(open.p, Infinity), 'without the Trench level 30 caps; with it the XP runs on into Trench levels');
  ok(leadU(r31.start + r31.req / 2, 6, true) > 6 && leadU(r31.start + r31.req / 2, 6) < 6 && trenchFm(33) === 5960 + 3 * PACING.trench.fm, 'in the Trench the lead sinks past depth 6 and the fathoms count past 5,960');
  const s = freshSave(); s.run.level = 30; s.run.depth = 6; s.run.xp = r30.end - 1; s.meta.hull.push('trench');
  const pr = s.meta.pressure, b = settleRoll(s, scoreAt(999999, 6), { dt: 1, rng: seeded(2) });
  ok(levelCap(s.meta) === Infinity && s.run.level >= 31 && b.trench === s.run.level - 30 && s.meta.pressure === pr + b.trench, `a Trench level pays ${PACING.trench.pressure} Pressure on the spot (Lv ${s.run.level}, +${b.trench})`);
  ok(parseDescent(serializeDescent(s)).run.level === s.run.level && parseDescent(JSON.stringify({ run: { level: 40 } })).run.level === 30, 'a Trench level survives a save; without the Trench a save caps at 30');
  ok(hullState(freshSave().meta, 'trench') !== 'soon', 'the Trench node is built');
  const r = freshSave();
  ok(Object.values(rankOf(r)).slice(0, 2).join('@') === 'deckhand@sunlight', 'a new diver is deckhand@sunlight');
  r.meta.pressureEarned = 150; r.meta.best['6'] = { n: 1, total: 1, tier: 0 };
  ok(`${rankOf(r).rank}@${rankOf(r).host}` === 'captain@hadal' && rankOf(r).next === null, 'and 150 Pressure earned at depth 6 makes captain@hadal');
}
/* ---------- Expeditions ---------- */
{
  const X = PACING.expedition, s = freshSave();
  const ch = () => s.meta.charters;
  ok(ch() === 1 && startExp(s) && ch() === 0 && !startExp(s) && s.meta.exp!.o2 === 30 && s.meta.exp!.depth === 1, 'a charter starts an Expedition at depth 1 with 30 oxygen; one at a time');
  const q = [1, 2, 3, 4, 5, 6].map(c => quotaOf(c, 3));
  ok(q.every((v, i) => !i || Math.abs(v / q[i - 1] - 1.6) < .1), `quotas grow ×1.6 (${q.map(v => fmt(v)).join(', ')})`);
  ok([1, 2, 3, 4, 5, 6, 7, 8, 9].map(c => bossOf(c) ?? '-').join() === '-,-,kraken,-,-,crush,-,-,kraken', 'every third checkpoint is a boss: the Kraken, then Crush Depth');
  const e = freshExp(); e.cp = 3; e.ep = 900; e.top = 600;
  ok(activeBoss(e) === 'kraken' && progressOf(e) === 300, 'the Kraken eats the checkpoint\'s best roll');
  e.cp = 6; const trash = scoreAt(Array.from({ length: 1000 }, (_, n) => n).find(n => scoreAt(n, 3).tier === 0)!, 3);
  ok(activeBoss(e) === 'crush' && trash.tier <= 1 && payOf(e, trash) === 0 && payOf(e, scoreAt(777777, 6)) > 0, 'Crush Depth pays nothing for Trash and Common rolls');
  e.gear.harpoon = 1; ok(activeBoss(e) === null && payOf(e, trash) === trash.total, 'a Harpoon cancels the boss');
  e.gear.harpoon = 0; e.cp = 1; e.gear.lens = 2; ok(payOf(e, trash) === Math.round(trash.total * 1.5), 'Wide nets: ×1.25 EP each');
  // clear the first checkpoint with a big roll: the shop opens, a reel is added, oxygen refills, Scrip paid
  const x = s.meta.exp!, st1 = recordExp(s, scoreAt(7, 1))!;
  ok(!st1.cleared && x.o2 === 29 && x.ep === scoreAt(7, 1).total, 'a roll spends one oxygen and adds its EP');
  x.ep = quotaOf(1, 1); const st2 = recordExp(s, scoreAt(0, 1))!;
  ok(st2.cleared && x.cp === 2 && x.depth === 2 && x.shop && x.o2 === 28 + X.refill && x.scrip === X.scrip + Math.floor(28 / X.perO2) && x.ep === 0 && recordExp(s, scoreAt(1, 1)) === null, `clearing checkpoint 1: reel 2, +${X.refill} oxygen, +${x.scrip} Scrip, and the shop holds the next roll`);
  const o2 = x.o2, sc = x.scrip, c0 = gearCost(x, 'tank');
  ok(buyGear(s, 'tank') && x.o2 === o2 + X.gear.tank.v && x.scrip === sc - c0 && gearCost(x, 'tank') === Math.round(c0 * X.priceGrowth), 'an Oxygen tank adds 6 oxygen; prices grow ×1.5');
  ok(leaveShop(s) && !x.shop && !buyGear(s, 'lens'), 'Continue closes the shop');
  x.o2 = 1; const p0 = s.meta.pressure, n0 = s.meta.nodules, st3 = recordExp(s, scoreAt(1, 2))!;
  ok(st3.end!.cleared === 1 && s.meta.exp === null && s.meta.pressure === p0 + X.pressure && s.meta.nodules === n0 + X.nodules && s.meta.expBest === 1 && s.meta.expLast!.cleared === 1, 'out of air: each checkpoint cleared pays 1 Pressure and 2 Nodules');
  ok(endExp(s) === null && !startExp(s), 'with no charter left, no new Expedition');
  const t = freshSave(); t.run.xp = 64e6; resurface(t); t.run.xp = 64e6; resurface(t); t.run.xp = 64e6; resurface(t);
  ok(t.meta.charters === X.charters.max, 'each Resurface earns a charter, up to 3');
  const u = freshSave(); startExp(u); u.meta.exp!.gear.sonar = 2;
  const dice = seeded(5), draws = Array.from({ length: 300 }, () => drawExp(u.meta.exp!, dice).total), base = Array.from({ length: 300 }, () => drawExp(freshExp(), dice).total);
  ok(draws.reduce((a, v) => a + v, 0) > base.reduce((a, v) => a + v, 0), 'Sonar buoys: Luck draws the best of several numbers');
  u.meta.exp!.cp = 4; u.meta.exp!.shop = true;
  ok(serializeDescent(parseDescent(serializeDescent(u))) === serializeDescent(u) && parseDescent(JSON.stringify({ meta: { exp: { cp: 'x' }, charters: 9 } })).meta.exp === null && parseDescent(JSON.stringify({ meta: { charters: 9 } })).meta.charters === 3, 'an Expedition survives a save; broken ones are dropped, charters capped');
}
/* ---------- The Daily Sounding ---------- */
{
  ok(dayNo(Date.UTC(2026, 10, 28)) === 1 && dayNo(Date.UTC(2026, 10, 30, 23, 59)) === 3 && dayNo(Date.UTC(2026, 11, 1)) === 4 && dayDate(3) === '2026-11-30', 'Daily #1 is 2026-11-28 (UTC); #3 is 2026-11-30');
  ok(untilNext(Date.UTC(2026, 10, 30, 23, 0)) === 3600, 'the next sounding opens at UTC midnight');
  const nums = Array.from({ length: 10 }, (_, i) => dailyBase(42, i));
  ok(nums.every(n => Number.isInteger(n) && n >= 0 && n <= 1000000) && new Set(nums).size === 10 && dailyBase(42, 3) === nums[3] && dailyBase(43, 3) !== nums[3], 'each day has its own ten numbers, the same on every run');
  ok(dailyNumber(42, 1, '12____') === +('12' + String(dailyBase(42, 1) % 1e6).padStart(6, '0').slice(2)), 'a hold keeps its digits and draws the rest from that roll\'s own number');
  const play = (s: ReturnType<typeof freshSave>, no: number, lock?: number[]) => {
    syncDay(s, no); let rw = null;
    for (let i = 0; i < 10; i++) {
      if (lock && i === 1) lock.forEach(p => toggleDailyLock(s, p));
      const { n, held } = drawDaily(s); rw = recordDaily(s, scoreAt(n, 6), held, seeded(no));
    }
    return rw!;
  };
  const s = freshSave();
  syncDay(s, 5); ok(!toggleDailyLock(s, 0), 'nothing to hold before the first roll');
  const first = drawDaily(s); recordDaily(s, scoreAt(first.n, 6), first.held, seeded(1));
  ok(first.n === dailyBase(5, 0) && first.held === null, 'the first number is the day\'s first');
  ok(toggleDailyLock(s, 0) && toggleDailyLock(s, 1) && s.meta.daily.lock.join() === '0,1', 'after a roll, digits can be locked');
  const second = drawDaily(s), d0 = String(first.n % 1e6).padStart(6, '0');
  ok(second.held === d0.slice(0, 2) + '____' && String(second.n).padStart(6, '0').slice(0, 2) === d0.slice(0, 2) && holdsLeft(s) === 2 && !s.meta.daily.lock.length, 'a hold spends one of 3 and keeps the locked digits');
  recordDaily(s, scoreAt(second.n, 6), second.held, seeded(1));
  ok(drawDaily(s).n === dailyBase(5, 2), 'a hold never shifts the numbers after it');
  const a = freshSave(), rw = play(a, 5);
  ok(dailyDone(a) && rw.streak === 1 && rw.nodules === 3 && a.meta.nodules === 3 && a.meta.daily.days === 1 && a.meta.daily.best === dailyTotal(a), 'ten rolls finish the day: streak 1 pays 3 Nodules');
  ok(a.meta.daily.rolls.map(r => r.n).join() === Array.from({ length: 10 }, (_, i) => dailyBase(5, i)).join(), 'without holds, everyone rolls the same ten numbers');
  const line = shareLine(a);
  ok(new RegExp(`^Million Fathoms #5  [${TIER_MARK.replace('-', '\\-')}]{10}  [\\d,]+ EP  0 holds$`).test(line), `share line: "${line}"`);
  ok(recordDaily(a, scoreAt(1, 6), null, seeded(1)) === null && a.meta.daily.rolls.length === 10 && a.meta.nodules === 3, 'a finished day takes no more rolls');
  const b = freshSave(); let r2 = play(b, 5); r2 = play(b, 6);
  ok(r2.streak === 2 && r2.nodules === 4, 'the next day continues the streak: 4 Nodules');
  r2 = play(b, 8); ok(r2.streak === 1 && !r2.kept, 'a missed day with no freeze starts the streak over');
  for (let d = 9; d <= 14; d++) r2 = play(b, d);
  ok(r2.streak === 7 && r2.nodules === 9 && r2.freeze && b.meta.daily.freezes === 1 && r2.module !== null && MODULES.find(m => m.id === r2.module)!.rare && (b.run.modules.includes(r2.module!) || b.run.stash.includes(r2.module!)), `day 7 pays 9 Nodules, a rare module (${r2.module}) and a streak freeze`);
  r2 = play(b, 16); ok(r2.streak === 8 && r2.kept && b.meta.daily.freezes === 0, 'a freeze covers one missed day');
  const h = freshSave(), rh = play(h, 20, [0, 1, 2]);
  ok(h.meta.daily.holds === 1 && h.meta.daily.rolls[1].h === 3 && /  1 hold$/.test(shareLine(h)) && rh.streak === 1, 'holds count on the share line');
}
/* ---------- Roll timing for the bot ---------- */
{
  const r = scoreAt(42, 3), o = { reels: 3, tier: r.tier, badges: r.paid.map(b => b.tier), outranked: r.outranked.length > 0, events: [], winch: 1 };
  const show = descentRollMs({ ...o, speed: 'show' }), fast = descentRollMs({ ...o, speed: 'fast' }), turbo = descentRollMs({ ...o, speed: 'turbo' });
  ok(show > fast && fast > turbo && turbo > 400 && descentRollMs({ ...o, speed: 'show', winch: .5 }) < show, `a roll takes ${(show / 1000).toFixed(1)} s at Normal, ${(fast / 1000).toFixed(1)} s at Fast, ${(turbo / 1000).toFixed(1)} s at Turbo`);
}
/* ---------- The pacing bot ---------- */
{
  const t = Date.now(), a = runBot({ seed: 1, minutes: 30 }), b = runBot({ seed: 1, minutes: 30 });
  ok(JSON.stringify(a.at) === JSON.stringify(b.at) && a.rolls === b.rolls, `the bot is repeatable (${a.rolls} rolls in 30 minutes of play, ${Date.now() - t} ms)`);
  const r = runBot({ seed: 1, minutes: 120, dives: 2 });
  ok(r.dives.length >= 1 && r.dives[0].min >= 30 && r.dives[0].min <= 90 && r.dives[0].gain >= 3, `the bot first resurfaces at ${r.dives[0]?.min.toFixed(0)} min for +${r.dives[0]?.gain} Pressure (target 45 to 60)`);
  ok(r.dives.length < 2 || r.dives[1].min - r.dives[0].min <= 60, `and dives again in ${r.dives[1] ? (r.dives[1].min - r.dives[0].min).toFixed(0) + ' min' : '-'} (target 30 to 60)`);
  ok(a.levelAt[2] !== null && a.levelAt[2]! < 5 && a.at['first licence'] < 2 && a.at['first upgrade'] < 10 && a.at['first module'] < 3, `the bot levels up and buys early (first licence at ${a.at['first licence'].toFixed(1)} min, Lv 2 at ${a.levelAt[2]!.toFixed(1)} min, first module at ${a.at['first module'].toFixed(1)} min)`);
}

/* ---------- Save and load ---------- */
{
  const mem = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
  ok(JSON.stringify(loadDescent()) === JSON.stringify(freshSave()), 'no save: a fresh dive at depth 1, level 1');
  const s = freshSave();
  Object.assign(s.run, { level: 12, depth: 3, xp: TABLE[11].start + 77, rolls: 21, salvage: 12.5, shop: { ballast: 2, nets: 1, winch: 3, sonar: 0, clamp: 1, lure: 2 }, bonusIn: 4, pity: 12, heat: .4, fever: true, crates: 2, tonics: { brine: 3, tide: 0, magnet: 7 }, holds: 2, mulls: 1, lock: [0, 2], licences: ['Even', 'Odd', 'Single Digit', 'Pair', 'Palindrome', 'Flush'], bought: 3 });
  Object.assign(s.meta, { rolls: 321, life: 999, best: { '3': { n: 42, total: 9999, tier: 4 } }, badges: { Pair: 3 }, last: { n: 42, d: 3 }, tiers: [1, 2, 3, 4, 5, 6, 0], log: [{ n: 42, d: 3, t: 9999, k: 4, f: 1, x: 12000 }], pressure: 2, pressureEarned: 5, hull: ['fast', 'depth2', 'depth3', 'selector'], dives: 3, carry: .2, slack: 40 });
  s.run.at = 2; s.opts.speed = 'fast'; s.opts.autoShow = 5;
  Object.assign(s.run, { current: 'whale', curLeft: 40, curIn: 0 }); s.meta.beasts = { gull: 3, strider: 1 };
  Object.assign(s.meta.daily, { no: 3, rolls: [{ n: 42, t: 9000, k: 3, h: 0 }, { n: 4242, t: 99, k: 1, h: 2 }], holds: 1, lock: [0, 3], streak: 4, last: 2, freezes: 1, best: 777, days: 6 });
  saveDescentNow(s);
  ok(mem.has(DESCENT_KEY) && !mem.has('million-fathoms-v1') && DESCENT_KEY.endsWith('-v2'), 'Descent saves under its own v2 key, not Classic\'s');
  ok(JSON.stringify(loadDescent()) === JSON.stringify(s), 'save and load round-trip');
  ok(serializeDescent(parseDescent(serializeDescent(s))) === serializeDescent(s), 'parse and serialize are inverse');
  const bad = parseDescent(JSON.stringify({ run: { level: 99, depth: 1, xp: -5, rolls: 'x', shop: { winch: 50 } }, opts: { speed: 'warp' }, meta: { best: { '9': { n: 1, total: 1, tier: 1 } }, log: [{ n: 1 }] } }));
  ok(bad.run.level === 30 && bad.run.depth === 6 && bad.run.xp === 0 && bad.run.rolls === 0 && bad.run.shop.winch === 10 && bad.opts.speed === 'show' && !Object.keys(bad.meta.best).length && !bad.meta.log.length, 'bad values are repaired, depth follows level');
  const lic = parseDescent(JSON.stringify({ run: { licences: ['Pair', 'Pair', 'Nope', 7, 'Flush'] } }));
  const mr = parseDescent(JSON.stringify({ meta: { slots: 1, nodules: 4.7 }, run: { modules: ['prime', 'echo', 'nope', 'prime', 'meme', 'ballast', 'hotHand'], stash: ['echo', 'zeroPoint'], offers: ['prime', 'collector'], picks: [{ kind: 'level', level: 2, cards: [{ t: 'module', id: 'mirror' }] }, { kind: 'x', cards: [] }, { kind: 'reel', level: 5, cards: [{ t: 'module', id: 'bogus' }] }], found: ['Pair', 'zzz'] } }));
  ok(mr.run.modules.join() === 'prime,echo,meme,ballast' && mr.run.stash.join() === 'hotHand,zeroPoint' && mr.run.offers.join() === 'collector' && mr.meta.nodules === 4, 'modules repair: known ids once each, extras past the slots go to the stash, offers exclude owned');
  const cr = parseDescent(JSON.stringify({ run: { current: 'nope', curLeft: 50, curIn: -3 }, meta: { beasts: { gull: 2.5, zzz: 3, crab: 'x' } } }));
  ok(cr.run.current === null && cr.run.curLeft === 0 && cr.run.curIn >= 0 && JSON.stringify(cr.meta.beasts) === '{"gull":2}', 'currents and the bestiary repair: unknown currents and creatures dropped');
  ok(mr.run.picks.length === 1 && mr.run.found.join() === 'Pair', 'picks and finds repair: broken entries dropped');
  ok(lic.run.licences.join() === 'Pair,Flush' && parseDescent(JSON.stringify({ run: {} })).run.licences.length === 13, 'licences repair: unknown names and repeats dropped; a save without them starts with the starter set');
  const behind = parseDescent(JSON.stringify({ ...s, run: { ...s.run, level: 1, depth: 1, xp: TABLE[7].start } }));
  ok(behind.run.level === 8 && behind.run.depth === 2, 'a level the XP already passed is caught up on load');
  ok(parseDescent('not json').run.level === 1 && parseDescent(null).run.xp === 0, 'unreadable saves start fresh');
  // a Descent v1 save converts: a fresh dive, the old badges and stats kept, the old XP as Pressure
  ok(pressureFor(0) === 0 && pressureFor(8e6) === 2 && pressureFor(27e6) === 3 && pressureFor(26.9e6) === 2, 'Pressure = floor(cbrt(XP ÷ 1,000,000))');
  const v1 = { v: 1, depth: 4, level: 17, xp: 30e6, rolls: 900, best: { '4': { n: 4242, total: 88000, tier: 5 } }, badges: { Pair: 40, Palindrome: 2 }, last: { n: 4242, d: 4 }, life: 30e6, tiers: [1, 400, 200, 150, 90, 50, 9], log: [{ n: 4242, d: 4, t: 88000, k: 5, f: 0 }] };
  const m = migrateV1(JSON.stringify(v1))!;
  ok(m.pressure === 3 && m.save.meta.pressure === 3 && m.save.meta.pressureEarned === 3 && m.save.run.level === 1 && m.save.run.xp === 0, 'v1: 30M XP becomes 3 Pressure and a fresh dive at level 1');
  ok(m.save.meta.rolls === 900 && m.save.meta.badges.Palindrome === 2 && m.save.meta.best['4'].total === 88000 && m.save.meta.log[0].x === 88000 && m.save.meta.tiers[6] === 9, 'v1: rolls, badges, bests, tiers and log carry over');
  ok(m.save.meta.nodules === 2, 'v1: each badge already found pays its first-find Nodule');
  ok(migrateV1(JSON.stringify({ ...v1, xp: 5 }))!.pressure === 1 && migrateV1(JSON.stringify({ rolls: 0 })) === null && migrateV1('nope') === null, 'v1: anyone who rolled gets at least 1 Pressure; an empty v1 converts to nothing');
  mem.clear(); mem.set(V1_KEY, JSON.stringify(v1));
  const loaded = loadDescent();
  ok(loaded.meta.pressure === 3 && mem.has(DESCENT_KEY) && mem.has(V1_KEY), 'loading converts v1 once, saves v2 and leaves the v1 key alone');
  mem.set(DESCENT_KEY, serializeDescent(freshSave()));
  ok(loadDescent().meta.pressure === 0, 'once a v2 save exists (after Reset Descent too), v1 is not converted again');
  ok(loadMode() === 'classic', 'mode defaults to Classic'); saveMode('descent'); ok(loadMode() === 'descent', 'mode is remembered');
}

console.log('\nDepth   Space        Median EP/roll   Mean EP/roll');
STATS.forEach((s, i) => console.log(`${i + 1}       ${s.size.toLocaleString('en-US').padEnd(12)} ${s.median.toLocaleString('en-US').padStart(10)}       ${Math.round(s.mean).toLocaleString('en-US').padStart(10)}`));
if (fails.length) { console.log(`\nFAIL ${fails.length}:\n` + fails.join('\n')); process.exit(1); }
console.log('\nPASS: Descent data, scoring, levels and save');
