// Plays the built offline file in a real browser with the network blocked.
// Run: npm run build && SHOTS=shots node test_ui.js  (CHROMIUM=/path/to/chrome to use another browser)
import { chromium, devices } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
const FILE = 'file://' + path.resolve('dist/million-fathoms.html');
const OUT = process.env.SHOTS || 'shots';
fs.mkdirSync(OUT, { recursive: true });
const fails = [];
const expect = (ok, what) => { console.log(ok ? '  ok  ' : '  FAIL', what); if (!ok) fails.push(what); };

(async () => {
  const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const errors = [], external = [];
  async function page(opts, seed, url = FILE) {
    const ctx = await b.newContext(opts); const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(String(e)));
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await ctx.route('**/*', r => { const u = r.request().url(); if (u.startsWith('file:') || u.startsWith('data:')) return r.continue(); external.push(u); return r.abort(); });
    if (seed) await ctx.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('million-fathoms-v1', s); sessionStorage.setItem('seeded', '1'); } }, seed);
    await p.goto(url); await p.waitForTimeout(700); return p;
  }
  // A roll that ends on a card (Mythic) is closed before carrying on.
  const settle = async p => { await p.waitForFunction(() => !MF.game.busy, null, { timeout: 30000 }); await p.waitForTimeout(150); if (await p.isVisible('#fClose')) await p.click('#fClose'); };

  const p = await page({ viewport: { width: 1360, height: 820 } });
  await p.screenshot({ path: `${OUT}/1-idle.png` });
  // scoring inside the page matches published values
  const check = await p.evaluate(() => [61287, 142857, 1000000, 420420, 403602, 1, 0].map(n => { const r = MF.scoreRoll(n); return [n, r.total, r.tier, r.earned.length, r.paid.length, r.fm, +r.pct.toFixed(4)]; }));
  console.log(JSON.stringify(check));
  const want = { 61287: 4634, 142857: 8131, 420420: 100133055, 1000000: 131081274, 403602: 1759 };
  for (const [n, total] of check) if (want[n] !== undefined) expect(total === want[n], `${n} scores ${total.toLocaleString('en-US')} EP`);
  expect(JSON.stringify(check) === '[[61287,4634,1,13,13,88,34.1851],[142857,8131,2,17,16,377,68.4496],[1000000,131081274,6,39,22,5877,99.9997],[420420,100133055,6,21,17,5772,99.997],[403602,1759,0,8,8,2,0],[1,162575449,6,31,17,5960,99.9999],[0,139927162,6,29,16,5902,99.9998]]', 'tier, badge counts, depth and rank match the original build');
  // full speed roll with Space
  await p.keyboard.press('Space'); await p.waitForTimeout(1250);
  await p.screenshot({ path: `${OUT}/2-spin.png` });
  expect(await p.evaluate(() => MF.game.busy), 'Space starts a Show roll');
  await p.waitForFunction(() => !MF.game.busy, null, { timeout: 30000 });
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${OUT}/3-result.png` });
  if (await p.isVisible('#fClose')) await p.click('#fClose');
  const one = await p.evaluate(() => ({ rolls: MF.state.rolls, life: MF.state.life, rows: document.querySelectorAll('#haul .row').length }));
  console.log('after one roll', one);
  expect(one.rolls === 1 && one.rows > 0, 'one roll recorded and its badges listed');
  // Skip jumps to the end of a Show roll
  await p.keyboard.press('Space'); await p.waitForTimeout(300); await p.keyboard.press('Space');
  const t0s = Date.now(); await settle(p);
  expect(Date.now() - t0s < 2500, `Skip ends a Show roll quickly (${Date.now() - t0s} ms)`);
  // the slow reveal: one badge at a time, with the digits that earned it lit
  const nowName = () => document.querySelector('#now .nm')?.textContent;
  const litReels = () => [...document.querySelectorAll('.reel')].flatMap((r, i) => r.classList.contains('lit') ? [i] : []);
  const watchReveal = (q = p) => q.evaluate(() => {
    window.__now = [];
    new MutationObserver(() => {
      const el = document.getElementById('now'), t = el ? (el.querySelector('.nm')?.textContent || 'outranked') : null;
      if (t && t !== window.__now.at(-1)?.[0]) window.__now.push([t, performance.now()]);
    }).observe(document.querySelector('.readout'), { childList: true, subtree: true });
  });
  await watchReveal();
  await p.evaluate(() => { MF.play(142857, { preview: true }); });
  await p.waitForFunction(n => document.querySelector('#now .nm')?.textContent === n, 'Grounded', { timeout: 15000 });
  const gr = await p.evaluate(`({ lit: (${litReels})(), span: document.querySelectorAll('.reel.span').length, desc: document.querySelector('#now .now-desc').textContent })`);
  expect(gr.lit.join() === '1,6' && gr.span === 4 && gr.desc.startsWith('First digit smaller'), `reveal: Grounded lights the first and last digit (${gr.lit})`);
  await p.waitForFunction(n => document.querySelector('#now .nm')?.textContent === n, 'Meaning of Life', { timeout: 20000 });
  await p.waitForTimeout(550);
  await p.screenshot({ path: `${OUT}/2b-reveal.png` });
  const ml = await p.evaluate(`({ lit: (${litReels})(), ep: document.getElementById('ep').textContent, name: (${nowName})() })`);
  expect(ml.lit.join() === '2,3' && ml.ep.startsWith('8,131'), `reveal: Meaning of Life lights only the 4 and 2, total counts up to ${ml.ep}`);
  await p.waitForSelector('#now.dim', { timeout: 5000 });
  expect((await p.textContent('#now')).includes('Dunes'), 'reveal: outranked badges get a "no EP" line at the end');
  await settle(p);
  const done = await p.evaluate(`({ now: !!document.getElementById('now'), lit: (${litReels})().length, stamp: document.getElementById('stamp').textContent })`);
  expect(!done.now && !done.lit && done.stamp === 'Uncommon', 'reveal: highlights clear and the tier stamp shows at the end');
  const gaps = await p.evaluate(() => window.__now.slice(1).map(([, t], i) => Math.round(t - window.__now[i][1])));
  expect(gaps.length === 16 && gaps.every(g => g > 900 && g < 1200), `reveal: about 1 s per badge at Show speed (${gaps.join(', ')})`);
  // deep rolls through the show path: rarer badges stay up longer
  await watchReveal();
  await p.evaluate(() => { MF.play(777777, { preview: true }); });
  await p.waitForTimeout(600);
  await p.waitForFunction(() => !MF.game.busy, null, { timeout: 60000 });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${OUT}/4-mythic.png` });
  expect((await p.textContent('#stamp')) === 'Mythic', 'Mythic stamp shows for 777777');
  const rare = await p.evaluate(() => {
    const tier = Object.fromEntries(MF.scoreRoll(777777).paid.map(b => [b.name, b.tier]));
    return window.__now.slice(0, -1).map(([nm, t], i) => [nm, Math.round(window.__now[i + 1][1] - t), MF.badgeMs('show', tier[nm])]);
  });
  console.log('777777 reveal', rare.map(([n, g, w]) => `${n} ${g}/${w}`).join(', '));
  expect(rare.length === 20 && rare.every(([, g, w]) => Math.abs(g - w) < 150), 'reveal: each badge holds for its tuned time, longer for rarer ones');
  // a real Mythic roll shows its card
  await p.evaluate(() => { MF.play(777777); });
  await p.waitForSelector('#fClose', { timeout: 60000, state: 'visible' });
  await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/4b-card.png` });
  await p.click('#fClose');
  // every sound fires without error
  // with the music playing they are chord-aware and on the grid; the soundtrack has heated up from the rolls
  const mus = await p.evaluate(() => { const s = MF.Sound; s.init(); s.tick(); s.clunk(2); s.ui(); s.press(); s.ping(3, 2, 3); s.blip(1); s.sonar(4, 3); s.plunge(); s.heart(); [0, 1, 2, 3, 4, 5, 6].forEach(t => s.stinger(t)); s.fresh(); s.fanfareSet(); s.depth(5); return s.music.state(); });
  console.log('music', mus);
  expect(mus.playing && mus.heat > 0, `music plays and heat built up over the rolls (heat ${mus.heat}, level ${mus.level})`);
  await p.waitForTimeout(800);
  const pitched = await p.evaluate(() => { const m = MF.Sound.music, a = m.at('16n'), b = m.at('4n'); return { grid: b >= a, tone: [0, 2].map(i => Math.round(m.pitch(i, 3))), chord: m.chord().rootDeg }; });
  expect(pitched.grid && [0, -2, -3].includes(pitched.chord), `music clock gives grid times and the current chord (${pitched.chord}: ${pitched.tone})`);
  // an early roll, seen near the surface
  await p.click('[data-speed=fast]');
  await p.evaluate(() => MF.play(403602, { preview: true })); await p.waitForFunction(() => !MF.game.busy); await p.waitForTimeout(900);
  await p.screenshot({ path: `${OUT}/4c-shallow.png` });
  await p.click('[data-speed=show]');
  await p.click('[data-speed=fast]');
  const tf = Date.now();
  for (let i = 0; i < 12; i++) { await p.keyboard.press('Space'); await p.waitForTimeout(60); await settle(p); }
  const perFast = (Date.now() - tf) / 12;
  console.log('fast rolls', await p.evaluate(() => MF.state.rolls), `${perFast.toFixed(0)} ms each`); const base = await p.evaluate(() => MF.state.rolls);
  expect(perFast < 3000, `Fast speed stays quick (${perFast.toFixed(0)} ms a roll including checks)`);
  // only Normal and Fast remain: no Instant speed, no Auto
  expect((await p.$$('[data-speed]')).length === 2 && !(await p.$('#btnAuto')) && !(await p.$('#autoStop')), 'speed menu is Normal and Fast, with no Auto');
  // drawers
  for (const t of ['log', 'codex', 'sets', 'check', 'how', 'settings']) {
    await p.click(`[data-open=${t}]`); await p.waitForTimeout(350);
    expect(await p.isVisible('#drawer') && (await p.getAttribute(`[data-tab=${t}]`, 'aria-selected')) === 'true', `${t} panel opens`);
    if (t === 'codex') { await p.screenshot({ path: `${OUT}/5-codex.png` }); expect((await p.$$('.card')).length === 233, 'all 233 badges listed'); await p.fill('#cSearch', 'jackpot'); expect((await p.$$('.card')).length === 5, 'badge search finds the 5 Jackpot badges'); await p.fill('#cSearch', ''); }
    if (t === 'sets') expect((await p.$$('.set')).length === 16, 'all 16 sets listed');
    if (t === 'log') await p.screenshot({ path: `${OUT}/6-log.png` });
    if (t === 'check') {
      await p.fill('#cInput', '61,287'); await p.keyboard.press('Enter'); await p.waitForTimeout(120);
      await p.screenshot({ path: `${OUT}/7-check.png` });
      const head = await p.textContent('.result-head'); console.log('check', head);
      expect(head === '61,287: 4,634 EP, Common', 'number checker scores 61,287');
      await p.fill('#cInput', '2000000'); await p.keyboard.press('Enter'); await p.waitForTimeout(80);
      expect((await p.textContent('#cBody')).startsWith('That is not a roll'), 'number checker rejects 2,000,000');
    }
    if (t === 'settings') {
      expect(await p.evaluate(() => MF.Sound.music.state().muffled), 'an open drawer muffles the music');
      await p.click('#oSound'); expect(await p.evaluate(() => MF.state.opts.sound === false && !MF.Sound.music.state().playing), 'sound setting toggles, and stops the music');
      await p.click('#oSound');
      expect(await p.textContent('label:has(#oAmb)') === 'Music ' && await p.isVisible('#oMusVol'), 'settings have a Music switch and a Music volume slider');
      await p.click('#oAmb'); expect(await p.evaluate(() => MF.state.opts.ambient === false && !MF.Sound.music.state().playing), 'the Music switch stops the music');
      await p.click('#oAmb'); expect(await p.evaluate(() => MF.state.opts.ambient === true && MF.Sound.music.state().playing), 'and starts it again');
      await p.fill('#oMusVol', '0.3'); expect(await p.evaluate(() => MF.state.opts.musicVol === .3), 'music volume setting saves');
    }
    await p.keyboard.press('Escape'); await p.waitForTimeout(80);
    expect(!(await p.isVisible('#drawer')), `Escape closes the ${t} panel`);
    if (t === 'settings') expect(await p.evaluate(() => !MF.Sound.music.state().muffled), 'closing the drawer unmuffles the music');
  }
  // keyboard shortcuts
  await p.keyboard.press('2'); expect(await p.evaluate(() => MF.state.opts.speed === 'fast'), 'key 2 sets Fast');
  await p.keyboard.press('b'); await p.waitForTimeout(200); expect(await p.isVisible('.card'), 'key B opens badges'); await p.keyboard.press('Escape');
  await p.keyboard.press('m'); expect(await p.evaluate(() => MF.state.opts.sound === false), 'key M mutes'); await p.keyboard.press('m');
  // ten Fast rolls in a row; the dive mode is gone, and each badge shows a pixel glyph rather than an emoji
  await p.click('[data-speed=fast]');
  for (let i = 0; i < 10; i++) { await p.keyboard.press('Space'); await p.waitForTimeout(40); await settle(p); }
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/8-rolls.png` });
  expect(!(await p.$('#modeDive')) && !(await p.$('#run')), 'no 10-roll dive controls');
  const glyphs = await p.evaluate(() => ({ n: document.querySelectorAll('.row svg.ic path[d]').length, text: [...document.querySelectorAll('.row .ic')].every(e => e.tagName === 'svg' && !e.textContent.trim()) }));
  expect(glyphs.n > 0 && glyphs.text, `badge rows show pixel glyphs (${glyphs.n})`);
  // saved progress survives reload
  await p.waitForTimeout(400);
  const saved = await p.evaluate(() => MF.state.rolls); await p.reload(); await p.waitForTimeout(600);
  const after = await p.evaluate(() => MF.state.rolls);
  console.log('reload', saved, after);
  expect(saved === after, 'progress survives a reload');
  await p.screenshot({ path: `${OUT}/9-reload.png` });
  // a save written by the original plain-JS build loads with its progress
  const old = JSON.stringify({ rolls: 42, life: 300000, best: { n: 61287, total: 4634, tier: 1 }, tiers: [1, 20, 12, 6, 2, 1, 0], badges: { Pair: 30, Even: 20, Jackpot: 1 }, sets: {}, log: [{ n: 61287, t: 4634, k: 1, f: 2 }], bestDive: 50000, opts: { sound: true, vol: .5, ambient: false, speed: 'fast', autoStop: '4', effects: true } });
  const q = await page({ viewport: { width: 1100, height: 760 } }, old);
  const carried = await q.evaluate(() => ({ rolls: MF.state.rolls, badges: document.querySelector('#sBadges b').textContent, speed: MF.state.opts.speed, title: document.getElementById('haulTitle').textContent, ep: document.getElementById('ep').textContent }));
  console.log('old save', carried);
  expect(carried.rolls === 42 && carried.badges === '3/233' && carried.speed === 'fast' && carried.title === 'Last roll' && carried.ep.startsWith('4,634'), 'a save from the original build carries over');
  expect(await q.evaluate(() => MF.state.opts.ambient === false && MF.state.opts.musicVol === .6), 'an old save keeps its Music setting (off) and gets the default music volume');
  // reduced motion: no shake or particles
  const r = await page({ viewport: { width: 1100, height: 760 }, reducedMotion: 'reduce' });
  await r.evaluate(() => { MF.play(777777, { preview: true }); }); await r.waitForTimeout(250);
  const midSpin = await r.evaluate(() => ({ blank: document.querySelectorAll('.reel.blank').length, moved: [...document.querySelectorAll('.strip')].some(s => !/^translate3d\(0px, -?\d+(\.0+)?px, 0px\)$/.test(s.style.transform) || parseFloat(s.style.transform.split(',')[1]) % 1) }));
  expect(midSpin.blank > 0 && !midSpin.moved, 'reduced motion: reels blank out and snap instead of scrolling');
  await r.waitForFunction(() => !MF.game.busy, null, { timeout: 60000 });
  const calm = await r.evaluate(() => ({ shake: document.getElementById('app').classList.contains('shake'), dur: getComputedStyle(document.getElementById('stamp')).animationDuration, scan: getComputedStyle(document.querySelector('.machine'), '::after').display }));
  expect(!calm.shake && parseFloat(calm.dur) < .001, `reduced motion: no shake, animations off (${calm.dur})`);
  expect(calm.scan === 'none', 'reduced motion: no scan line on the reels');
  const still = await r.evaluate(async () => {
    const c = document.getElementById('scene'), a = c.toDataURL();
    await new Promise(res => setTimeout(res, 700));
    return a === c.toDataURL();
  });
  expect(still, 'reduced motion: the depth scene holds still');
  // phone
  const m = await page({ ...devices['iPhone 13'] });
  await m.screenshot({ path: `${OUT}/10-phone-idle.png` });
  await m.tap('#btnRoll'); await m.waitForTimeout(600); await m.waitForFunction(() => !MF.game.busy, null, { timeout: 30000 }); await m.waitForTimeout(600);
  await m.screenshot({ path: `${OUT}/11-phone-result.png` });
  if (await m.isVisible('#fClose')) await m.tap('#fClose');
  const over = await m.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, machine: document.querySelector('.machine').getBoundingClientRect().right, dock: document.querySelector('.dock').getBoundingClientRect().bottom, h: innerHeight }));
  console.log('phone', over);
  expect(over.sw <= over.cw && over.machine <= over.cw && over.dock <= over.h, 'phone layout fits the screen');
  await m.tap('[data-open=codex]'); await m.waitForTimeout(350); await m.screenshot({ path: `${OUT}/12-phone-codex.png` });
  expect(await m.isVisible('.card'), 'phone: badges panel opens');
  // ---------- Descent ----------
  const dp = await page({ viewport: { width: 1360, height: 820 } });
  const reelCount = q => q.evaluate(() => document.querySelectorAll('.reel').length);
  const lvlText = q => q.evaluate(() => document.querySelector('#lvl .lvl-text').textContent);
  // Classic progress, leaving out the settings (speed, sound), which both modes share
  const classicProgress = q => q.evaluate(() => { const { opts, ...rest } = MF.state; return JSON.stringify(rest); });
  const classicBefore = await classicProgress(dp);
  await dp.click('[data-mode=descent]'); await dp.waitForTimeout(200);
  expect(await dp.evaluate(() => MF.descent.mode) === 'descent' && await reelCount(dp) === 1, 'Descent starts with one reel');
  const lv0 = await lvlText(dp);
  expect(lv0 === `Lv 1 · Depth 1 · 0 / ${(await dp.evaluate(() => MF.descent.levels[0].req)).toLocaleString('en-US')} XP`, `level bar reads "${lv0}"`);
  expect(await dp.$('[data-open=log]') && await dp.$('[data-open=rig]') && await dp.$('[data-open=sets]') && !(await dp.$('[data-open=check]')) && !(await dp.$('[data-open=levels]')) && await dp.$('[data-open=codex]'), 'Descent dock: Rig, Log and Sets, no Check; no Level table without #dev');
  const sub0 = await dp.textContent('#lvlSub');
  expect(/^~\d+ rolls to Lv 2 · reel 2 in 5 levels: \+37 badges$/.test(sub0), `level teaser reads "${sub0}"`);
  await dp.screenshot({ path: `${OUT}/d1-idle.png` });
  // a fresh dive is Normal only: Fast and Turbo are Winch unlocks
  await dp.click('[data-speed=fast]');
  expect(await dp.evaluate(() => MF.descent.state.opts.speed === 'show' && document.querySelector('[data-speed=fast]').classList.contains('locked')), 'Fast is locked until the Winch reaches level 5');
  // the Winch Room: Salvage buys upgrades
  await dp.evaluate(() => MF.descent.give({ salvage: 100 }));
  await dp.keyboard.press('w'); await dp.waitForTimeout(250);
  const w0 = await dp.evaluate(() => ({ items: document.querySelectorAll('#shop .item').length, salv: MF.descent.state.run.salvage }));
  await dp.click('[data-buy=ballast]'); await dp.waitForTimeout(80);
  const w1 = await dp.evaluate(() => ({ lvl: MF.descent.state.run.shop.ballast, salv: MF.descent.state.run.salvage, mult: document.getElementById('hMult').textContent }));
  await dp.screenshot({ path: `${OUT}/d1b-winch.png` });
  expect(w0.items === 6 && w1.lvl === 1 && w1.salv === w0.salv - 15 && w1.mult === 'mult ×1.10', `Winch Room: Ballast Tanks costs 15 Salvage and lifts MULT (${w1.mult})`);
  await dp.keyboard.press('Escape');
  // licences: an unlicensed badge pays no XP until it's licensed in the codex
  await dp.click('[data-open=codex]'); await dp.waitForTimeout(250);
  const c0 = await dp.evaluate(() => ({ chip: document.querySelector('[data-own=unlicensed]').textContent, btn: document.querySelector('[data-licence="Palindrome"]')?.textContent, salv: MF.descent.state.run.salvage }));
  await dp.click('[data-licence="Palindrome"]'); await dp.waitForTimeout(80);
  const c1 = await dp.evaluate(() => ({ chip: document.querySelector('[data-own=unlicensed]').textContent, on: !!document.querySelector('[data-licensed="Palindrome"]'), salv: MF.descent.state.run.salvage, lic: MF.descent.state.run.licences.includes('Palindrome') }));
  const digits = t => +t.replace(/\D/g, '');
  await dp.screenshot({ path: `${OUT}/d1c-licence.png` });
  expect(c0.btn === 'Licence · 10' && c1.lic && c1.on && c1.salv === c0.salv - 10 && digits(c1.chip) === digits(c0.chip) - 1, `codex: licensing Palindrome costs 10 Salvage ("${c0.chip}" to "${c1.chip}")`);
  await dp.keyboard.press('Escape');
  await dp.evaluate(() => MF.descent.give({ shop: { ballast: 0, winch: 10 } }));
  await dp.click('[data-speed=fast]');
  await dp.keyboard.press('Space'); await dp.waitForTimeout(250);
  await dp.screenshot({ path: `${OUT}/d2-climb.png` });
  await settle(dp);
  const d1 = await dp.evaluate(() => ({ d: MF.descent.state, classic: MF.state.rolls, ep: document.getElementById('ep').textContent, xpline: document.getElementById('xpline').textContent, n: +[...document.querySelectorAll('.reel .strip')].map(s => Math.round(-parseFloat(s.style.transform.split(',')[1]) / document.querySelector('.reel').offsetHeight) % 10).join('') }));
  const r1 = await dp.evaluate(n => MF.descent.scoreAt(n, 1), d1.n);
  const t1 = r1.total.toLocaleString('en-US');
  const b1 = await dp.evaluate(() => { const b = MF.descent.last; return { base: b.base, xp: b.xp, lic: [...b.lic], paid: b.r.paid.length }; });
  const u1 = await dp.evaluate(() => ({ rows: document.querySelectorAll('#haul .row.unk').length, sig: document.querySelector('#haul .row.unk .sig')?.textContent }));
  const x1 = b1.xp.toLocaleString('en-US');
  expect(d1.d.meta.rolls === 1 && d1.d.run.xp === b1.xp && d1.ep.startsWith(t1) && d1.classic === 0, `a Descent roll at depth 1 (${d1.n}: ${r1.total} EP, ${b1.xp} XP) adds XP, not Classic rolls`);
  expect(d1.xpline === `paid ${b1.base.toLocaleString('en-US')} EP × 1.00 = ${x1} XP` && b1.base < r1.total && b1.lic.includes('Palindrome') && d1.d.run.salvage >= 1, `the XP line counts licensed badges only: "${d1.xpline}" of ${t1} EP, and the roll paid Salvage`);
  expect(u1.rows === b1.paid - b1.lic.length && u1.rows > 0 && u1.sig === '?? UNKNOWN SIGNAL', `${u1.rows} unlicensed badges show as unknown signals`);
  expect((await lvlText(dp)).includes(`${x1} / `), 'the level bar fills with the roll\'s XP');
  await dp.click('[data-open=log]'); await dp.waitForTimeout(200);
  expect(await dp.evaluate(n => document.querySelectorAll('#dLog tbody tr').length === 1 && document.querySelector('#dLog tbody tr').dataset.n === String(n), d1.n) && await dp.isVisible('#hist'), 'Descent Log lists the roll, and the hist strip shows');
  await dp.keyboard.press('Escape');
  // highlights line up with the unpadded string: 42 at depth 3 shows as 042, and the 4 is reel 1
  await dp.evaluate(() => { MF.descent.give({ licences: 'all' }); MF.descent.jump(11); }); await dp.waitForTimeout(100);
  expect(await reelCount(dp) === 3, 'level 11 is depth 3 with three reels');
  await dp.click('[data-speed=show]');
  await watchReveal(dp);
  await dp.evaluate(() => { MF.play(42); });
  await dp.waitForFunction(n => document.querySelector('#now .nm')?.textContent === n, 'Beryllium (4)', { timeout: 20000 });
  const hl = await dp.evaluate(() => ({ lit: [...document.querySelectorAll('.reel')].flatMap((r, i) => r.classList.contains('lit') ? [i] : []), off: document.querySelector('.reel').classList.contains('off'), ep: document.querySelector('#now .now-ep').textContent }));
  const be = await dp.evaluate(() => MF.descent.scoreAt(42, 3).paid.find(b => b.name === 'Beryllium (4)').ep);
  expect(hl.lit.join() === '1' && hl.off && hl.ep === `+${be.toLocaleString('en-US')}`, `depth 3: 042 lights reel ${hl.lit} for Beryllium (4) at its depth-3 EP (${hl.ep}), leading zero dimmed`);
  await settle(dp);
  const dgaps = await dp.evaluate(() => {
    const tier = Object.fromEntries(MF.descent.scoreAt(42, 3).paid.map(b => [b.name, b.tier]));
    return window.__now.slice(0, -1).map(([nm, t], i) => [nm, tier[nm], Math.round(window.__now[i + 1][1] - t)]).filter(([nm]) => nm in tier).map(([, k, g]) => [k, g]);
  });
  const wf = await dp.evaluate(() => 0.9 ** MF.descent.state.run.shop.winch);
  expect(dgaps.length > 3 && dgaps.every(([t, g]) => t === 0 ? g < 150 * wf + 120 : g > 900 * wf), `Descent reveal: Common badges flash by, rarer ones hold, all shortened by the Winch (×${wf.toFixed(2)}: ${dgaps.map(([t, g]) => t + ':' + g).join(', ')})`);
  // digit-up: one EP short of level 6, then any roll adds the second reel
  await dp.evaluate(() => MF.descent.jump(5, MF.descent.levels[4].req - 1)); await dp.waitForTimeout(100);
  await dp.evaluate(() => { window.__flash = []; new MutationObserver(() => { const z = document.getElementById('zoneFlash'); if (z.classList.contains('go')) window.__flash.push(z.textContent); }).observe(document.getElementById('zoneFlash'), { attributes: true }); });
  await dp.evaluate(() => { MF.play(3); });
  await dp.waitForSelector('.reel.enter', { timeout: 20000 });
  const upToast = await dp.evaluate(() => [...document.querySelectorAll('.toast')].some(t => t.textContent.includes('+37 badges opened')));
  await dp.waitForTimeout(400);
  await dp.screenshot({ path: `${OUT}/d3-digit-up.png` });
  await settle(dp);
  const up = await dp.evaluate(() => ({ s: MF.descent.state.run, flash: window.__flash, reels: document.querySelectorAll('.reel').length }));
  expect(up.s.depth === 2 && up.s.level === 6 && up.reels === 2, `digit-up: level 6, depth 2, two reels (${up.s.level}/${up.s.depth}/${up.reels})`);
  expect(up.flash.includes('Sunlight Zone'), `digit-up flashes the new zone (${up.flash.join(', ')})`);
  expect(upToast, 'digit-up toast says how many badges the reel opened');
  expect((await lvlText(dp)).startsWith('Lv 6 · Depth 2 · '), 'the bar moves on to level 6');
  // the digit-up's pick: three rare modules; Space doesn't roll while it's open; key 1 takes the first
  await dp.waitForSelector('#pick:not([hidden])', { timeout: 5000 });
  const pk = await dp.evaluate(() => ({ cards: [...document.querySelectorAll('#pick .pcard')].map(c => c.className), head: document.querySelector('#pick .bx-t').textContent, rolls: MF.descent.state.meta.rolls }));
  await dp.screenshot({ path: `${OUT}/d3b-pick.png` });
  expect(pk.cards.length === 3 && pk.cards.every(c => c.includes('pc-module') && c.includes('rare')) && pk.head.includes('reel 2'), `a new reel offers 1 of 3 rare modules ("${pk.head.replace(/[+-]/g, '').trim()}")`);
  await dp.keyboard.press('Space'); await dp.waitForTimeout(200);
  expect(await dp.evaluate(n => !MF.game.busy && MF.descent.state.meta.rolls === n, pk.rolls), 'Space does not roll while a pick is open');
  await dp.keyboard.press('1'); await dp.waitForTimeout(200);
  const took = await dp.evaluate(() => ({ mods: MF.descent.state.run.modules, picks: MF.descent.state.run.picks.length, open: !document.getElementById('pick').hidden, strip: [...document.querySelectorAll('#rigStrip .rm:not(.empty)')].map(e => e.dataset.rm), empty: document.querySelectorAll('#rigStrip .rm.empty').length }));
  expect(took.mods.length === 1 && took.picks === 0 && !took.open && took.strip.join() === took.mods.join() && took.empty === 2, `key 1 takes the card: ${took.mods} is slotted and shows in the rig strip`);
  // codex at depth 2
  await dp.click('[data-open=codex]'); await dp.waitForTimeout(300);
  const cx = await dp.evaluate(() => ({ cards: document.querySelectorAll('.card').length, deeper: document.querySelectorAll('.card.deeper').length, up: document.querySelectorAll('.trend.up').length, down: document.querySelectorAll('.trend.down').length, nw: document.querySelectorAll('.trend.new').length, head: document.getElementById('cDepth').textContent }));
  const want2 = await dp.evaluate(() => document.querySelector('[data-own=deeper]').textContent);
  await dp.screenshot({ path: `${OUT}/d4-codex.png` });
  expect(cx.cards === 233 && cx.deeper > 0 && cx.up + cx.down + cx.nw > 0 && cx.head.includes('depth 2') && want2 === `Deeper ${cx.deeper}`, `Descent codex: depth-2 values, ${cx.deeper} deeper, ${cx.up} up, ${cx.down} down, ${cx.nw} new`);
  await dp.keyboard.press('Escape');
  // the Rig: Nodules buy modules from its shop
  await dp.evaluate(() => MF.descent.give({ nodules: 200 }));
  await dp.keyboard.press('r'); await dp.waitForTimeout(250);
  const rg0 = await dp.evaluate(() => ({ slots: document.querySelectorAll('#rigSlots .mod').length, shop: [...document.querySelectorAll('#rigShop [data-mod-buy]')].map(b => b.dataset.modBuy), nod: MF.descent.state.meta.nodules }));
  await dp.click(`[data-mod-buy="${rg0.shop[0]}"]`); await dp.waitForTimeout(100);
  const rg1 = await dp.evaluate(() => ({ mods: MF.descent.state.run.modules, nod: MF.descent.state.meta.nodules, shop: document.querySelectorAll('#rigShop [data-mod-buy]').length }));
  await dp.screenshot({ path: `${OUT}/d4b-rig.png` });
  expect(rg0.slots === 3 && rg0.shop.length === 3 && rg1.mods.length === 2 && rg1.mods.includes(rg0.shop[0]) && rg1.nod < rg0.nod && rg1.shop === 3, `Rig: buying ${rg0.shop[0]} for ${rg0.nod - rg1.nod} Nodules fills a slot, and the shop restocks`);
  await dp.keyboard.press('Escape');
  // modules fire after the badges: Prime Directive ×3, Lucky Charm ×1.25 and Mirror Mind ×4 on 7 make MULT 15, and the XP line catches fire
  await dp.evaluate(() => { MF.descent.give({ modules: ['prime', 'luckyCharm', 'mirror'] }); window.__fired = []; new MutationObserver(() => { const on = document.querySelector('#rigStrip .rm.on'); if (on && window.__fired.at(-1) !== on.textContent) window.__fired.push(on.textContent); }).observe(document.getElementById('dHud'), { subtree: true, childList: true, attributes: true }); });
  await dp.evaluate(() => { MF.play(7); });
  await settle(dp); await dp.waitForTimeout(150);
  const fx = await dp.evaluate(() => ({ fired: window.__fired, xpline: document.getElementById('xpline').textContent, fire: document.getElementById('xpline').classList.contains('fire'), last: { mult: MF.descent.last.mult, base: MF.descent.last.base, xp: MF.descent.last.xp }, pickOpen: !document.getElementById('pick').hidden, picks: MF.descent.state.run.picks.length }));
  await dp.screenshot({ path: `${OUT}/d4c-fire.png` });
  expect(fx.fired.join(' | ') === 'Prime Directive ×3 | Lucky Charm ×1.25 | Mirror Mind ×4', `the rig strip lights each module as it fires (${fx.fired.join(' | ')})`);
  expect(Math.abs(fx.last.mult - 15) < 1e-9 && fx.xpline === `paid ${fx.last.base.toLocaleString('en-US')} EP × 15.00 = ${fx.last.xp.toLocaleString('en-US')} XP` && fx.fire, `MULT 15 and the XP line is on fire: "${fx.xpline}"`);
  // that roll levelled up: put the pick off with Esc, and it waits behind P
  expect(fx.pickOpen && fx.picks > 0, `the roll's level-ups opened a pick (${fx.picks} waiting)`);
  await dp.keyboard.press('Escape'); await dp.waitForTimeout(100);
  const wait1 = await dp.evaluate(() => ({ open: !document.getElementById('pick').hidden, chip: document.getElementById('hPick')?.textContent }));
  await dp.keyboard.press('p'); await dp.waitForTimeout(100);
  const wait2 = await dp.evaluate(() => !document.getElementById('pick').hidden);
  expect(!wait1.open && /^\d+ picks? waiting \[p\]$/.test(wait1.chip) && wait2, `Esc puts a pick off ("${wait1.chip}") and P opens it again`);
  await dp.keyboard.press('Escape');
  // holds: clicking a reel locks its digit of the last roll (7 is 07 at depth 2), and the press rolls only the other reel
  await dp.evaluate(() => { while (MF.descent.state.run.picks.length) MF.descent.choose(0); MF.descent.give({ holds: 1, mulls: 0 }); });
  await dp.waitForTimeout(100);
  await dp.click('#reels .reel >> nth=0'); await dp.waitForTimeout(100);
  const h0 = await dp.evaluate(() => ({ held: [...document.querySelectorAll('#reels .reel')].map(r => r.classList.contains('held')), chip: document.getElementById('hHold')?.textContent, lock: MF.descent.state.run.lock }));
  await dp.screenshot({ path: `${OUT}/d4d-hold.png` });
  expect(h0.held.join() === 'true,false' && h0.lock.join() === '0' && /^holds 1\/1 · 1 locked$/.test(h0.chip), `clicking a reel locks it ("${h0.chip}")`);
  await dp.click('#reels .reel >> nth=1'); await dp.waitForTimeout(100);
  expect(await dp.evaluate(() => MF.descent.state.run.lock.join() === '0' && !document.querySelectorAll('#reels .reel.held')[1]), 'the last open reel can\'t be locked');
  const r0 = await dp.evaluate(() => MF.descent.state.meta.rolls);
  await dp.keyboard.press('Space'); await settle(dp);
  const h1 = await dp.evaluate(() => ({ n: MF.descent.state.meta.last.n, holds: MF.descent.state.run.holds, lock: MF.descent.state.run.lock.length, held: document.querySelectorAll('#reels .reel.held').length, rolls: MF.descent.state.meta.rolls, ups: MF.descent.last.events.length + MF.descent.last.contracts.filter(c => c.reward.t === 'hold').length }));
  expect(h1.n < 10 && h1.holds === Math.min(1, h1.ups) && !h1.lock && !h1.held && h1.rolls === r0 + 1, `the held press keeps the 0 and rolls ${h1.n}, spending the charge (${JSON.stringify(h1)})`);
  await dp.evaluate(() => { while (MF.descent.state.run.picks.length) MF.descent.choose(0); });
  // Mulligans: a window after the reels stop; Space keeps the number, G throws it back and sounds again
  await dp.evaluate(() => MF.descent.give({ mulls: 2 }));
  await dp.keyboard.press('Space');
  await dp.waitForSelector('#mull', { timeout: 10000 });
  const m0 = await dp.evaluate(() => ({ text: document.getElementById('mull').textContent, chip: document.getElementById('hMull')?.textContent, rolls: MF.descent.state.meta.rolls }));
  await dp.screenshot({ path: `${OUT}/d4e-mulligan.png` });
  await dp.keyboard.press('Space'); await settle(dp);
  const m1 = await dp.evaluate(() => ({ mulls: MF.descent.state.run.mulls, ups: MF.descent.last.events.filter(e => e.type !== 'max').length, rolls: MF.descent.state.meta.rolls, gone: !document.getElementById('mull') }));
  expect(/\[g\] mulligan \(2\)/.test(m0.text) && m0.chip === 'mulligans 2/3' && m0.rolls === r0 + 1 && m1.mulls === Math.min(3, 2 + m1.ups) && m1.rolls === r0 + 2 && m1.gone, `the Mulligan window opens before the roll is paid, and Space keeps the number ("${m0.chip}")`);
  await dp.evaluate(() => { while (MF.descent.state.run.picks.length) MF.descent.choose(0); MF.descent.give({ mulls: 2 }); });
  await dp.keyboard.press('Space');
  await dp.waitForSelector('#mull', { timeout: 10000 });
  const g0 = await dp.evaluate(() => MF.descent.state.meta.rolls);
  await dp.keyboard.press('g');
  await dp.waitForSelector('#mull', { timeout: 10000 });
  const g1 = await dp.evaluate(() => ({ mulls: MF.descent.state.run.mulls, rolls: MF.descent.state.meta.rolls }));
  await dp.keyboard.press('g'); await settle(dp);
  const g2 = await dp.evaluate(() => ({ mulls: MF.descent.state.run.mulls, rolls: MF.descent.state.meta.rolls, chip: !!document.getElementById('hMull'), ups: MF.descent.last.picks }));
  expect(g0 === r0 + 2 && g1.mulls === 1 && g1.rolls === g0 && g2.mulls === Math.min(3, g2.ups) && g2.rolls === g0 + 1 && g2.chip === g2.ups > 0, `G throws the number back unpaid and sounds again, until the Mulligans run out (${JSON.stringify({ r0, g0, g1, g2 })})`);
  await dp.evaluate(() => { while (MF.descent.state.run.picks.length) MF.descent.choose(0); });
  // per-roll hooks: the row under Roll, a bonus sounding, a flotsam crate, Fever and the near-miss line
  const hk0 = await dp.evaluate(() => ({ bonus: document.getElementById('hBonus').textContent, pity: document.getElementById('hPity').textContent, heat: document.getElementById('hHeat').textContent }));
  expect(/^bonus in \d$/.test(hk0.bonus) && /^pity \[[#.]{8}\]$/.test(hk0.pity) && /^heat \[[#.]{8}\]$/.test(hk0.heat), `hooks row: "${hk0.bonus}", "${hk0.pity}", "${hk0.heat}"`);
  await dp.evaluate(() => MF.descent.give({ bonusIn: 0, mulls: 0 }));
  const bn = await dp.evaluate(() => document.getElementById('hBonus').textContent);
  await dp.keyboard.press('Space'); await settle(dp);
  const bn1 = await dp.evaluate(() => ({ bonus: MF.descent.last.hooks.bonus, chip: document.getElementById('hBonus').textContent }));
  expect(bn === 'BONUS next' && bn1.bonus && /^bonus in \d$/.test(bn1.chip), `a bonus sounding: "${bn}" then "${bn1.chip}"`);
  await dp.evaluate(() => { while (MF.descent.state.run.picks.length) MF.descent.choose(0); MF.descent.give({ crates: 1 }); });
  await dp.waitForTimeout(100);
  const cr0 = await dp.evaluate(() => ({ chip: document.getElementById('hCrate')?.textContent, salv: MF.descent.state.run.salvage, nod: MF.descent.state.meta.nodules }));
  await dp.keyboard.press('c');
  await dp.waitForSelector('#crate:not([hidden])', { timeout: 3000 });
  await dp.waitForFunction(() => document.getElementById('cPrize').textContent !== 'Spinning...', null, { timeout: 5000 });
  await dp.screenshot({ path: `${OUT}/d4f-crate.png` });
  const cr1 = await dp.evaluate(() => ({ prize: document.getElementById('cPrize').textContent, glyphs: [...document.querySelectorAll('.cslot .cr')].map(e => e.textContent).join(''), crates: MF.descent.state.run.crates }));
  await dp.keyboard.press('Space'); await dp.waitForTimeout(100);
  const cr2 = await dp.evaluate(() => ({ open: !document.getElementById('crate').hidden, chip: !!document.getElementById('hCrate') }));
  expect(cr0.chip === 'crate [c]' && /^[$NHT]{3}$/.test(cr1.glyphs) && /^(\+\d+ (Salvage|Nodules?|Hold charges?)|.+: .+ for \d+ rolls)$/.test(cr1.prize) && cr1.crates === 0 && !cr2.open && !cr2.chip, `C opens the crate: ${cr1.glyphs} pays "${cr1.prize}", Space closes it`);
  await dp.evaluate(() => MF.descent.give({ fever: true, heat: .6 }));
  const fv = await dp.evaluate(() => ({ cls: document.documentElement.classList.contains('fever'), chip: document.getElementById('hHeat').textContent, mult: document.getElementById('hMult').textContent }));
  await dp.screenshot({ path: `${OUT}/d4g-fever.png` });
  await dp.evaluate(() => MF.descent.give({ fever: false, heat: 0 }));
  const fv2 = await dp.evaluate(() => document.documentElement.classList.contains('fever'));
  expect(fv.cls && /^FEVER ×2 \[[#.]{8}\]$/.test(fv.chip) && !fv2, `Fever tints the scene and shows "${fv.chip}" (${fv.mult})`);
  await dp.evaluate(() => { MF.descent.give({ licences: 'all' }); MF.play(42); }); await settle(dp);
  const nr = await dp.evaluate(() => document.getElementById('near')?.textContent);
  expect(/^1 digit from .+ \(\+[\d,]+\): (\d_|_\d)$/.test(nr || ''), `near miss: "${nr}"`);
  await dp.evaluate(() => { while (MF.descent.state.run.picks.length) MF.descent.choose(0); });
  // contracts: K shows three; a reroll swaps one for 5 Salvage; the HUD names the closest
  await dp.evaluate(() => MF.descent.give({ salvage: 20 }));
  const hj = await dp.evaluate(() => document.getElementById('hJob')?.textContent);
  await dp.keyboard.press('k'); await dp.waitForTimeout(250);
  const jb0 = await dp.evaluate(() => ({ n: document.querySelectorAll('#jobs .job:not(.empty)').length, first: document.querySelector('#jobs .job .nm')?.textContent, id: MF.descent.state.run.contracts[0]?.id, salv: MF.descent.state.run.salvage }));
  await dp.click('[data-reroll]'); await dp.waitForTimeout(120);
  const jb1 = await dp.evaluate(() => ({ id: MF.descent.state.run.contracts[0]?.id, salv: MF.descent.state.run.salvage, n: MF.descent.state.run.contracts.length }));
  await dp.screenshot({ path: `${OUT}/d4h-contracts.png` });
  expect(/^job \d[\d,]*\/[\d,]+ .+$/.test(hj || '') && jb0.n + await dp.evaluate(() => document.querySelectorAll('#jobs .job.empty').length) === 3 && jb1.id !== jb0.id && Math.abs(jb1.salv - (jb0.salv - 5)) < 1e-9, `contracts: "${hj}"; K lists them ("${jb0.first}"), and a reroll swaps one for 5 Salvage`);
  await dp.keyboard.press('Escape');
  // sets show their perks and the Archive; codex cards show mastery stars
  await dp.keyboard.press('s'); await dp.waitForTimeout(200);
  const st = await dp.evaluate(() => ({ perks: document.querySelectorAll('.set .perk').length, archive: document.getElementById('archive')?.textContent, first: document.querySelector('.set .perk')?.textContent }));
  expect(st.perks === 16 && /^\d+%$/.test(st.archive) && /^\[[ x]\] .+/.test(st.first), `Sets: 16 perks ("${st.first}"), Archive ${st.archive}`);
  await dp.keyboard.press('Escape');
  await dp.evaluate(() => { MF.descent.state.meta.badges.Even = 60; });
  await dp.keyboard.press('b'); await dp.waitForTimeout(250);
  const ms = await dp.evaluate(() => [...document.querySelectorAll('.card')].find(c => c.querySelector('.nm').textContent === 'Even')?.querySelector('.mastery')?.textContent);
  expect(/^\[\*\*\.\.\] ×2 190 to \*\*\*$/.test(ms || ''), `codex: mastery stars on Even ("${ms}")`);
  await dp.keyboard.press('Escape');
  await dp.evaluate(() => MF.descent.jump(6)); await dp.waitForTimeout(100);
  // progress survives a reload, in Descent mode
  await dp.waitForTimeout(400); await dp.reload(); await dp.waitForTimeout(700);
  expect(await dp.evaluate(() => MF.descent.mode === 'descent' && MF.descent.state.run.depth === 2 && MF.descent.state.run.shop.winch === 10) && await reelCount(dp) === 2, 'Descent mode, depth and upgrades survive a reload');
  // Reset Descent asks first, then leaves Classic alone
  await dp.click('[data-open=settings]'); await dp.waitForTimeout(200);
  await dp.click('#dReset'); expect(await dp.isVisible('#dWipe') && await dp.evaluate(() => MF.descent.state.run.depth === 2), 'Reset Descent asks before erasing');
  await dp.click('#dWipe'); await dp.waitForTimeout(150); await dp.keyboard.press('Escape');
  const wiped = await dp.evaluate(() => ({ d: MF.descent.state }));
  wiped.classic = await classicProgress(dp);
  expect(wiped.d.run.level === 1 && wiped.d.run.xp === 0 && wiped.d.meta.rolls === 0 && wiped.d.run.shop.winch === 0 && wiped.d.run.licences.length === 13 && await reelCount(dp) === 1, 'Reset Descent: back to one reel at level 1 with the starter licences');
  expect(wiped.classic === classicBefore && await dp.evaluate(() => { const c = JSON.parse(localStorage.getItem('million-fathoms-v1') || '{"rolls":0}'); return c.rolls === 0 && !c.log?.length; }), 'Descent rolls and Reset Descent leave Classic progress alone');
  // Resurface: the HUD offers it, U opens the Hull, and it asks first
  await dp.evaluate(() => MF.descent.jump(17, 5e6)); await dp.waitForTimeout(100);
  const pWant = await dp.evaluate(() => Math.floor(Math.cbrt(MF.descent.state.run.xp / 1e6) + 1e-9));
  const rs0 = await dp.evaluate(() => document.getElementById('hRes')?.textContent);
  await dp.click('#hRes'); await dp.waitForTimeout(200);
  const ug = await dp.evaluate(() => document.getElementById('uGain')?.textContent);
  await dp.screenshot({ path: `${OUT}/d7-hull.png` });
  await dp.click('#uRes'); await dp.waitForTimeout(80);
  const asked = await dp.isVisible('#uYes') && await dp.evaluate(() => MF.descent.state.run.level === 17);
  await dp.click('#uYes'); await dp.waitForTimeout(400);
  const rs1 = await dp.evaluate(() => ({ lvl: MF.descent.state.run.level, P: MF.descent.state.meta.pressure, dives: MF.descent.state.meta.dives }));
  expect(rs0 === `resurface +${pWant} P` && ug === `+${pWant}` && asked && rs1.lvl === 1 && rs1.P === pWant && rs1.dives === 1 && await reelCount(dp) === 1, `Resurface: HUD "${rs0}", the Hull asks first, then +${pWant} Pressure and a new dive at one reel`);
  // the Hull: nodes in order, for Pressure; Fast from the start unlocks Fast at once
  await dp.keyboard.press('u'); await dp.waitForTimeout(200);
  const locked = await dp.evaluate(() => document.querySelector('[data-hull=turbo]').disabled);
  await dp.click('[data-hull=fast]'); await dp.waitForTimeout(80);
  const hb = await dp.evaluate(() => ({ own: document.querySelector('[data-node=fast]').classList.contains('own'), P: MF.descent.state.meta.pressure, fast: !document.querySelector('[data-speed=fast]')?.classList.contains('locked') }));
  expect(locked && hb.own && hb.P === pWant - 1 && hb.fast, `Hull: Turbo waits for Fast; buying Fast from the start costs 1 Pressure and unlocks Fast`);
  // the Auto-sounder rolls on its own until A stops it
  await dp.evaluate(() => MF.descent.give({ pressure: 9 }));
  await dp.click('[data-hull=turbo]'); await dp.click('[data-hull=auto]'); await dp.keyboard.press('Escape'); await dp.waitForTimeout(100);
  const a0 = await dp.evaluate(() => ({ chip: document.getElementById('hAuto')?.textContent, rolls: MF.descent.state.meta.rolls }));
  await dp.keyboard.press('a');
  await dp.waitForFunction(r => MF.descent.state.meta.rolls >= r + 2, a0.rolls, { timeout: 15000 });
  const a1 = await dp.evaluate(() => ({ on: MF.descent.auto, chip: document.getElementById('hAuto')?.textContent }));
  await dp.keyboard.press('a'); await settle(dp);
  const a2 = await dp.evaluate(() => MF.descent.state.meta.rolls); await dp.waitForTimeout(3500);
  expect(a0.chip === '[a] auto off' && a1.on && a1.chip === '[a] auto on' && !(await dp.evaluate(() => MF.descent.auto)) && await dp.evaluate(() => MF.descent.state.meta.rolls) === a2, `Auto-sounder: A starts it ("${a1.chip}"), it rolls on its own, and A stops it`);
  // the depth selector rolls at a shallower opened depth
  await dp.evaluate(() => { while (MF.descent.state.run.picks.length) MF.descent.choose(0); MF.descent.give({ hull: ['depth2', 'depth3', 'selector'] }); MF.descent.jump(11); });
  await dp.keyboard.press('u'); await dp.waitForTimeout(150); await dp.click('[data-at="1"]'); await dp.keyboard.press('Escape'); await dp.waitForTimeout(100);
  const at1 = { reels: await reelCount(dp), chip: await dp.evaluate(() => document.getElementById('hAt')?.textContent) };
  await dp.keyboard.press('Space'); await settle(dp);
  const atd = await dp.evaluate(() => ({ d: MF.descent.state.meta.last.d, level: MF.descent.state.run.depth }));
  await dp.evaluate(() => MF.descent.setAt(0));
  expect(at1.reels === 1 && at1.chip === 'at depth 1' && atd.d === 1 && atd.level === 3 && await reelCount(dp) === 3, `depth selector: a depth-3 dive rolls at depth 1 ("${at1.chip}"), then back`);
  // the Logbook: offline sounding while away, and slack water
  await dp.evaluate(() => { while (MF.descent.state.run.picks.length) MF.descent.choose(0); MF.descent.give({ hull: ['auto2', 'offline'] }); MF.descent.away(5 * 3600); });
  await dp.waitForTimeout(250);
  const lb = await dp.evaluate(() => ({ open: !document.getElementById('logbook').hidden, rolls: document.getElementById('lbRolls')?.textContent, slack: document.getElementById('lbSlack')?.textContent }));
  await dp.screenshot({ path: `${OUT}/d7b-logbook.png` });
  await dp.keyboard.press('Space'); await dp.waitForTimeout(100);
  const lb2 = await dp.evaluate(() => ({ open: !document.getElementById('logbook').hidden, busy: MF.game.busy, chip: document.getElementById('hSlack')?.textContent }));
  expect(lb.open && lb.rolls === '6,000' && /next 100 rolls pay ×2 XP/.test(lb.slack || '') && !lb2.open && !lb2.busy && lb2.chip === 'slack water ×2 100', `Logbook: 5 hours away rolled ${lb.rolls} and starts slack water; Space closes it ("${lb2.chip}")`);
  // the Daily Sounding: D opens today's page; it takes over the console at depth 6 and pays nothing into the dive
  await dp.evaluate(() => MF.descent.daily.pin(9)); await dp.keyboard.press('3');
  const dv0 = await dp.evaluate(() => ({ xp: MF.descent.state.run.xp, rolls: MF.descent.state.meta.rolls, nod: MF.descent.state.meta.nodules, depth: MF.descent.state.run.depth }));
  await dp.keyboard.press('d'); await dp.waitForTimeout(200);
  const ds0 = await dp.evaluate(() => ({ start: document.getElementById('dStart')?.textContent, todo: document.querySelectorAll('#dyRolls tr.todo').length }));
  await dp.click('#dStart'); await dp.waitForTimeout(200);
  const ds1 = { reels: await reelCount(dp), strip: await dp.evaluate(() => document.getElementById('hDaily')?.textContent) };
  await dp.keyboard.press('Space'); await settle(dp);
  await dp.click('#reels .reel >> nth=1'); await dp.waitForTimeout(80);
  const dh = await dp.evaluate(() => document.getElementById('hDHolds')?.textContent);
  await dp.keyboard.press('Space'); await settle(dp);
  const dpg = await dp.evaluate(() => MF.descent.daily.page);
  const keptDigit = String(dpg.rolls[0].n % 1e6).padStart(6, '0')[0] === String(dpg.rolls[1].n % 1e6).padStart(6, '0')[0];
  expect(ds0.start === "Start today's sounding" && ds0.todo === 10 && ds1.reels === 7 && ds1.strip === 'daily #9 · 0/10 · 0 EP' && dh === 'holds 3/3 · 1 locked' && dpg.holds === 1 && dpg.rolls[1].h === 1 && keptDigit, `Daily: D opens #9, Start turns the console to depth 6 ("${ds1.strip}"), and a held reel keeps its digit`);
  for (let i = 2; i < 10; i++) { await dp.keyboard.press('Space'); await settle(dp); }
  await dp.waitForTimeout(250);
  const ds2 = await dp.evaluate(() => ({ open: MF.game && document.getElementById('dShare')?.textContent, streak: document.getElementById('dStreak')?.textContent, total: document.getElementById('dTotal')?.textContent, nod: MF.descent.state.meta.nodules, xp: MF.descent.state.run.xp, rolls: MF.descent.state.meta.rolls, strip: !!document.getElementById('hDaily') }));
  await dp.screenshot({ path: `${OUT}/d8-daily.png` });
  await dp.click('#dCopy'); await dp.waitForTimeout(150);
  const copied = await dp.evaluate(() => document.getElementById('dCopied')?.textContent);
  await dp.keyboard.press('Escape'); await dp.waitForTimeout(100);
  expect(/^Million Fathoms #9  [.:\-=+#@]{10}  [\d,]+ EP  1 hold$/.test(ds2.open || '') && /^streak 1 day/.test(ds2.streak || '') && ds2.nod === dv0.nod + 3 && ds2.xp === dv0.xp && ds2.rolls === dv0.rolls && !ds2.strip && copied, `Daily done: "${ds2.open}" (${copied}), +3 Nodules, and the dive's XP and rolls untouched`);
  expect(await reelCount(dp) === (dv0.depth === 6 ? 7 : dv0.depth) && await dp.evaluate(() => document.getElementById('dStart') === null), 'after the Daily the console is back on the dive');
  // currents: a Blackout hides the badges during the reveal for ×2 XP, and its chip and tint show on the console
  await dp.evaluate(() => { while (MF.descent.state.run.picks.length) MF.descent.choose(0); MF.descent.give({ current: 'blackout', curLeft: 90 }); });
  await dp.waitForTimeout(100);
  const cu0 = await dp.evaluate(() => ({ chip: document.getElementById('hCur')?.textContent, attr: document.documentElement.dataset.current, beasts: Object.values(MF.descent.state.meta.beasts).reduce((a, b) => a + b, 0) }));
  await dp.evaluate(() => { MF.play(2); });
  await dp.waitForSelector('#haul [data-dark]', { timeout: 10000 });
  const cuDark = await dp.evaluate(() => ({ dark: document.querySelectorAll('#haul [data-dark]').length, lit: document.querySelectorAll('#reels .lit, #reels .hl').length }));
  await dp.screenshot({ path: `${OUT}/d9-blackout.png` });
  await settle(dp); await dp.waitForTimeout(150);
  const cu1 = await dp.evaluate(() => ({ dark: document.querySelectorAll('#haul [data-dark]').length, rows: document.querySelectorAll('#haul .row').length, terms: MF.descent.last?.terms.map(t => t.src), beasts: Object.values(MF.descent.state.meta.beasts).reduce((a, b) => a + b, 0) }));
  expect(/^Blackout \d+s$/.test(cu0.chip || '') && cu0.attr === 'blackout' && cuDark.dark > 0 && cu1.dark === 0 && cu1.rows > 0 && (cu1.terms || []).includes('Blackout'), `Blackout: chip "${cu0.chip}", ${cuDark.dark} masked row(s) during the reveal, all ${cu1.rows} shown after, ×2 in MULT`);
  // the bestiary: a prime always shows a creature at its depth, and the Sets pane draws what's been seen
  expect(cu1.beasts === cu0.beasts + 1, `a prime roll shows a creature (${cu0.beasts} -> ${cu1.beasts} sightings)`);
  await dp.evaluate(() => MF.descent.give({ current: null, beasts: { gull: 1 } }));
  await dp.keyboard.press('s'); await dp.waitForTimeout(200);
  const bz = await dp.evaluate(() => ({ n: document.getElementById('bestiaryN')?.textContent, zones: document.querySelectorAll('#bestiary .zone').length, gull: document.querySelector('#bestiary [data-beast=gull]')?.classList.contains('seen'), attr: document.documentElement.dataset.current ?? null }));
  await dp.screenshot({ path: `${OUT}/d10-bestiary.png` });
  await dp.keyboard.press('Escape'); await dp.waitForTimeout(100);
  expect(/^\d+\/30$/.test(bz.n || '') && bz.zones === 6 && bz.gull && bz.attr === null, `Sets pane: the bestiary (${bz.n}) in 6 zones, the Gull drawn; the current's tint is gone when it ends`);
  // rank titles: the shell prompt over the roll log
  const prompt = await dp.evaluate(() => document.getElementById('prompt')?.textContent);
  expect(/^(deckhand|rigger|bosun|mate|pilot|captain)@(sunlight|twilight|midnight|bathyal|abyssal|hadal)$/.test(prompt || ''), `the shell prompt shows the rank: ${prompt}`);
  // an Expedition: a charter starts it from the Dives page at one reel; the dive waits
  await dp.evaluate(() => MF.descent.give({ charters: 1 }));
  const xv0 = await dp.evaluate(() => ({ xp: MF.descent.state.run.xp, rolls: MF.descent.state.meta.rolls, p: MF.descent.state.meta.pressure }));
  await dp.keyboard.press('d'); await dp.waitForTimeout(200);
  await dp.click('#xStart'); await dp.waitForTimeout(200);
  const xs0 = { reels: await reelCount(dp), strip: await dp.evaluate(() => document.getElementById('hExp')?.textContent), o2: await dp.evaluate(() => document.getElementById('hO2')?.textContent) };
  await dp.keyboard.press('Space'); await settle(dp);
  const xs1 = await dp.evaluate(() => ({ o2: MF.descent.exp.state.o2, rolls: MF.descent.exp.state.rolls }));
  expect(xs0.reels === 1 && /^checkpoint 1 · depth 1 · 0 \/ [\d,]+ EP$/.test(xs0.strip || '') && xs0.o2 === 'O2 30' && xs1.o2 === 29 && xs1.rolls === 1, `Expedition: one reel, "${xs0.strip}", a roll spends oxygen (${xs1.o2} left)`);
  // clear the checkpoint: the gear shop opens; buy a tank and go on at two reels
  await dp.evaluate(() => { MF.descent.exp.state.ep = 1e9; });
  await dp.keyboard.press('Space'); await settle(dp); await dp.waitForTimeout(200);
  const xs2 = await dp.evaluate(() => ({ shop: !!document.getElementById('xShop') && !document.getElementById('drawer').hidden, cp: MF.descent.exp.state.cp, o2: MF.descent.exp.state.o2, scrip: MF.descent.exp.state.scrip }));
  await dp.screenshot({ path: `${OUT}/d11-exp-shop.png` });
  await dp.click('[data-gear=tank]'); await dp.waitForTimeout(100);
  const xs3 = await dp.evaluate(() => MF.descent.exp.state.o2);
  await dp.click('#xGo'); await dp.waitForTimeout(200);
  expect(xs2.shop && xs2.cp === 2 && xs3 === xs2.o2 + 6 && await reelCount(dp) === 2 && await dp.evaluate(() => document.getElementById('drawer').hidden && MF.descent.mode === 'descent'), `clearing checkpoint 1 opens the shop (${xs2.scrip} Scrip); a tank adds 6 oxygen; Continue goes on at two reels`);
  await dp.keyboard.press('Space'); await settle(dp);
  await dp.screenshot({ path: `${OUT}/d11b-exp.png` });
  // surface early: the cleared checkpoint pays a Pressure; the dive's XP and rolls are untouched
  await dp.keyboard.press('d'); await dp.waitForTimeout(150);
  await dp.click('#xEnd'); await dp.click('#xYes'); await dp.waitForTimeout(200);
  const xs4 = await dp.evaluate(() => ({ exp: MF.descent.exp.state, p: MF.descent.state.meta.pressure, xp: MF.descent.state.run.xp, rolls: MF.descent.state.meta.rolls, last: document.getElementById('xLast')?.textContent, strip: !!document.getElementById('hExp') }));
  await dp.keyboard.press('Escape'); await dp.waitForTimeout(100);
  expect(xs4.exp === null && xs4.p === xv0.p + 1 && xs4.xp === xv0.xp && xs4.rolls === xv0.rolls && !xs4.strip && /^last expedition: 1 checkpoint to depth 2/.test(xs4.last || ''), `Surface: +1 Pressure ("${xs4.last}"), the dive untouched`);
  // the Trench: past level 30 the levels go on and each pays a Pressure
  await dp.evaluate(() => { MF.descent.give({ hull: ['trench'] }); MF.descent.jump(30, MF.descent.levels[29].req - 1); });
  const tp0 = await dp.evaluate(() => MF.descent.state.meta.pressure);
  await dp.evaluate(() => { MF.play(999999); }); await settle(dp); await dp.waitForTimeout(150);
  await dp.evaluate(() => { while (MF.descent.state.run.picks.length) MF.descent.choose(0); });
  const tr = await dp.evaluate(() => ({ text: document.querySelector('.lvl-text')?.textContent, sub: document.getElementById('lvlSub')?.textContent, lv: MF.descent.state.run.level, p: MF.descent.state.meta.pressure }));
  await dp.screenshot({ path: `${OUT}/d12-trench.png` });
  expect(tr.lv > 30 && tr.text.startsWith(`Lv ${tr.lv} · Trench ${tr.lv - 30} · `) && tr.p === tp0 + tr.lv - 30 && /fm: \+1 Pressure a level/.test(tr.sub || ''), `the Trench: "${tr.text}" (${tr.sub}), +${tr.p - tp0} Pressure`);
  await dp.click('[data-mode=classic]'); await dp.waitForTimeout(200);
  expect(await reelCount(dp) === 7 && await dp.isVisible('#sRolls') && !(await dp.$('#lvl')), 'switching back to Classic restores seven reels and Classic stats');
  // dev Level table with #dev
  const dev = await page({ viewport: { width: 1360, height: 820 } }, null, FILE + '#dev');
  await dev.click('[data-mode=descent]'); await dev.click('[data-open=levels]'); await dev.waitForTimeout(200);
  expect(await dev.evaluate(() => document.querySelectorAll('#lvLevels tbody tr').length === 30 && document.querySelectorAll('#lvDepths tbody tr').length === 6), '#dev: Level table lists 30 levels and 6 depths');
  await dev.click('#lSim'); await dev.waitForFunction(() => document.querySelector('#lvLevels tbody tr td:nth-child(7)').textContent !== '', null, { timeout: 60000 });
  await dev.screenshot({ path: `${OUT}/d5-levels.png`, fullPage: true });
  expect(await dev.evaluate(() => document.querySelectorAll('#lvMiles tbody tr').length > 2), 'Level table runs the pacing bot and lists its milestones');
  // reduced motion: a digit-up has no shake and no slide
  const dr = await page({ viewport: { width: 1100, height: 760 }, reducedMotion: 'reduce' });
  await dr.click('[data-mode=descent]');
  await dr.evaluate(() => MF.descent.jump(5, MF.descent.levels[4].req - 1));
  await dr.evaluate(() => { MF.play(3); });
  await dr.waitForSelector('.reel.enter', { timeout: 20000 });
  const still2 = await dr.evaluate(() => ({ shake: document.getElementById('app').classList.contains('shake'), enter: getComputedStyle(document.querySelector('.reel.enter')).animationDuration }));
  await settle(dr);
  expect(!still2.shake && parseFloat(still2.enter) < .001, `reduced motion: digit-up without shake or slide (${still2.enter})`);
  // effects off: no shake on a digit-up either
  const de = await page({ viewport: { width: 1100, height: 760 } });
  await de.click('[data-mode=descent]'); await de.click('[data-open=settings]'); await de.click('#oFx'); await de.keyboard.press('Escape');
  await de.evaluate(() => MF.descent.jump(5, MF.descent.levels[4].req - 1));
  await de.evaluate(() => { MF.play(3); });
  await de.waitForSelector('.reel.enter', { timeout: 20000 }); await de.waitForTimeout(200);
  expect(!(await de.evaluate(() => document.getElementById('app').classList.contains('shake'))), 'effects off: digit-up without shake');
  await settle(de);
  // phone, in Descent
  const dm = await page({ ...devices['iPhone 13'] });
  await dm.tap('[data-mode=descent]'); await dm.evaluate(() => MF.descent.jump(26)); await dm.tap('#btnRoll'); await dm.waitForTimeout(600); await settle(dm);
  await dm.screenshot({ path: `${OUT}/d6-phone.png` });
  const dfit = await dm.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, machine: document.querySelector('.machine').getBoundingClientRect().right, dock: document.querySelector('.dock').getBoundingClientRect().bottom, h: innerHeight, reels: document.querySelectorAll('.reel').length }));
  expect(dfit.sw <= dfit.cw && dfit.machine <= dfit.cw && dfit.dock <= dfit.h && dfit.reels === 7, 'phone: Descent at depth 6 (six reels plus carry) fits the screen');
  // with the HUD full, the console keeps its height and the page scrolls under a pinned dock: nothing overlaps
  await dm.evaluate(() => { while (MF.descent.state.run.picks.length) MF.descent.choose(0); MF.descent.give({ modules: ['prime', 'luckyCharm', 'mirror'], holds: 1, mulls: 2, crates: 2, tonics: { brine: 12, magnet: 5 }, pity: 22, heat: .5 }); });
  await dm.waitForTimeout(150);
  const stack = await dm.evaluate(() => {
    const r = s => document.querySelector(s).getBoundingClientRect(), a = document.getElementById('app');
    const order = ['.machine', '.lvl', '.readout', '.controls', '.dhud', '.haul'].map(r);
    const ok = order.every((b, i) => i === 0 || b.top >= order[i - 1].bottom - 1);
    a.scrollTo(0, 99999);
    return { ok, scrolls: a.scrollHeight > a.clientHeight, dockPinned: Math.abs(r('.dock').bottom - a.getBoundingClientRect().bottom) < 16, readoutFits: document.querySelector('.readout').scrollHeight <= r('.readout').height + 1 };
  });
  await dm.screenshot({ path: `${OUT}/d6b-phone-hud.png` });
  expect(stack.ok && stack.readoutFits && stack.dockPinned, `phone: with a full HUD the console stacks without overlap and the dock stays pinned (${JSON.stringify(stack)})`);
  console.log('errors', errors.slice(0, 6), 'external requests', external);
  expect(!errors.length, 'no page errors');
  expect(!external.length, 'no network requests');
  await b.close();
  console.log(fails.length ? `\nFAILED ${fails.length}: ${fails.join('; ')}` : '\nPASS: all UI checks');
  process.exit(fails.length ? 1 : 0);
})();
