import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ALL_BADGES, BADGE_TIERS, BY_NAME, TIERS, MAX_ROLL, ROLLS, fmt, pctText, randomRoll, scoreRoll } from '../game/score';
import { SETS, setDone } from '../game/sets';
import {
  useGame, G, closeDrawer, setTab, setCheck, watch, setOpt, wipe, tabsFor, Sound, type Tab,
} from '../game/controller';
import { wipe as wipeDescent, licence } from '../descent/flow';
import { isLicensed, licenceCost, fmtS } from '../descent/economy';
import { BADGES_AT, STATS, FLOORS, firstDepth, trend, badgeAt, sizeAt } from '../descent/score';
import { TABLE } from '../descent/levels';
import { PACING } from '../descent/pacing';
import { botReport, fmtMin } from '../descent/bot';
import { Box, Icon, Row, Outranked, cssVars } from './parts';
import { PaneWinch } from './descent/WinchRoom';
import { PaneRig } from './descent/Rig';
import { PaneContracts } from './descent/Contracts';
import { PaneHull } from './descent/Hull';
import { PaneDives } from './descent/Dives';
import { Bestiary } from './descent/Bestiary';
import { archive, stars, nextStar, masteryMult, hitsOf } from '../descent/perks';

const TAB_NAMES: Record<Tab, string> = { log: 'Log', codex: 'Badges', sets: 'Sets', check: 'Check a number', winch: 'Winch Room', rig: 'Rig', contracts: 'Contracts', hull: 'Hull', dives: 'Dives', how: 'How it scores', settings: 'Settings', levels: 'Level table' };

export function Drawer() {
  const { V } = useGame();
  const { open, tab } = V.drawer;
  const pane = useRef<HTMLDivElement>(null);
  // Badge filters and the reset prompt live here so they survive closing and reopening the drawer.
  const [codex, setCodex] = useState({ tierF: 'all', own: 'all', q: '' });
  const [confirm, setConfirm] = useState(false), [confirmD, setConfirmD] = useState(false);
  useEffect(() => { if (open) pane.current?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => { if (pane.current) pane.current.scrollTop = 0; }, [open, tab]);

  return (
    <div className="drawer" id="drawer" hidden={!open} onClick={e => { if (e.target === e.currentTarget) closeDrawer(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Game details">
        <Box title={`fathom --${tab === 'codex' ? 'badges' : tab}`} foot="esc closes" />
        <div className="tabs" role="tablist" id="tabs">
          {tabsFor(V.mode).map((k, i) => (
            <button key={k} data-i={i} role="tab" aria-selected={k === tab} data-tab={k} onClick={() => { setConfirm(false); setConfirmD(false); Sound.ui(); setTab(k); }}>{TAB_NAMES[k]}</button>
          ))}
          <button className="close" id="drawerClose" aria-label="Close" onClick={closeDrawer}>[x]</button>
        </div>
        <div className="pane" id="pane" tabIndex={-1} ref={pane}>
          {open && (
            tab === 'log' ? <PaneLog /> :
            tab === 'codex' ? <PaneCodex f={codex} set={p => setCodex({ ...codex, ...p })} /> :
            tab === 'sets' ? <PaneSets /> :
            tab === 'check' ? <PaneCheck /> :
            tab === 'how' ? <PaneHow /> :
            tab === 'levels' ? <PaneLevels /> :
            tab === 'winch' ? <PaneWinch /> :
            tab === 'rig' ? <PaneRig /> :
            tab === 'contracts' ? <PaneContracts /> :
            tab === 'hull' ? <PaneHull /> :
            tab === 'dives' ? <PaneDives /> :
            <PaneSettings confirm={confirm} setConfirm={setConfirm} confirmD={confirmD} setConfirmD={setConfirmD} />
          )}
        </div>
      </div>
    </div>
  );
}

function PaneLog() {
  const { S, D, V } = useGame();
  const desc = V.mode === 'descent';
  const M = D.meta, rolls = desc ? M.rolls : S.rolls, life = desc ? M.life : S.life, tiers = desc ? M.tiers : S.tiers, badges = desc ? M.badges : S.badges;
  if (!rolls) return <p className="empty">No rolls yet. Close this and press Roll, and every number you land will be listed here.</p>;
  const max = Math.max(...tiers, 1);
  const rarest = Object.keys(badges).map(n => BY_NAME.get(n)!).sort((a, b) => b.ep - a.ep)[0];
  const deepest = desc ? Object.keys(M.best).map(Number).sort((a, b) => b - a)[0] : 0;
  const top = desc ? M.best[deepest] : S.best!;
  return <>
    <div className="cards3">
      <div className="mini"><b>{fmt(rolls)}</b><span>Rolls</span></div>
      <div className="mini"><b>{fmt(life)}</b><span>Lifetime EP</span></div>
      <div className="mini"><b>{fmt(life / rolls)}</b><span>Average EP</span></div>
      {top && <div className="mini"><b>{fmt(top.n)}</b><span>{desc ? `Best at depth ${deepest}` : 'Best roll'}, {fmt(top.total)} EP</span></div>}
      <div className="mini"><b>{rarest ? rarest.name : 'None'}</b><span>Rarest badge found</span></div>
    </div>
    <div className="tiersbars">
      {TIERS.map((t, i) => <div key={t.name} className="tb" style={cssVars({ '--c': t.color })}><b>{t.name}</b><div className="bar"><i style={{ width: `${100 * tiers[i] / max}%` }} /></div><span>{fmt(tiers[i])}</span></div>).reverse()}
    </div>
    <h3>Latest rolls</h3>
    {desc
      ? <table id="dLog">
        <thead><tr><th>Number</th><th className="r">Depth</th><th className="r">EP</th><th className="r">XP</th><th>Tier</th><th className="r">New</th></tr></thead>
        <tbody>{M.log.map((l, i) => (
          <tr key={i} className="go" data-n={l.n} title="Replay this roll" onClick={() => watch(l.n, l.d)}>
            <td>{fmt(l.n)}</td><td className="r">{l.d}</td><td className="r">{fmt(l.t)}</td><td className="r">{fmt(l.x)}</td><td style={{ color: TIERS[l.k].color }}>{TIERS[l.k].name}</td><td className="r">{l.f || ''}</td>
          </tr>
        ))}</tbody>
      </table>
      : <table>
        <thead><tr><th>Number</th><th className="r">EP</th><th>Tier</th><th className="r">New</th></tr></thead>
        <tbody>{S.log.map((l, i) => (
          <tr key={i} className="go" data-n={l.n} onClick={() => setTab('check', l.n)}>
            <td>{fmt(l.n)}</td><td className="r">{fmt(l.t)}</td><td style={{ color: TIERS[l.k].color }}>{TIERS[l.k].name}</td><td className="r">{l.f || ''}</td>
          </tr>
        ))}</tbody>
      </table>}
  </>;
}

type CodexF = { tierF: string; own: string; q: string };
function PaneCodex({ f, set }: { f: CodexF; set: (p: Partial<CodexF>) => void }) {
  const { S, D, V } = useGame();
  const desc = V.mode === 'descent', d = D.run.depth, have = desc ? D.meta.badges : S.badges;
  const base = desc ? BADGES_AT[d - 1] : ALL_BADGES, size = desc ? sizeAt(d) : ROLLS;
  const lic = (name: string) => desc && isLicensed(D, name), unlicensed = desc ? base.filter(b => b.count > 0 && !lic(b.name)).length : 0;
  const possible = base.filter(b => b.count > 0).length, deeper = base.length - possible;
  const found = base.filter(b => have[b.name]).length, q = f.q.trim().toLowerCase();
  const own = !desc && (f.own === 'deeper' || f.own === 'unlicensed') ? 'all' : f.own;
  const list = base.filter(b => (f.tierF === 'all' || (b.count > 0 && b.tier === +f.tierF))
    && (own === 'all' || (own === 'deeper' ? !b.count : own === 'unlicensed' ? b.count > 0 && !lic(b.name) : b.count > 0 && (own === 'found') === !!have[b.name]))
    && (!q || (b.name + ' ' + b.desc).toLowerCase().includes(q)))
    .sort((a, b) => (+!a.count - +!b.count) || (a.count ? a.ep - b.ep : firstDepth(a.name) - firstDepth(b.name)));
  return <>
    {desc && <p id="cDepth">Values at <b>depth {d}</b>, rolling 0 to {fmt(size - 1)}. {d > 1 ? 'Arrows compare with depth ' + (d - 1) + '. ' : ''}Only licensed badges pay XP. You hold <b id="cSalv">{fmtS(D.run.salvage)}</b> Salvage; the next licence costs {fmtS(licenceCost(D, base.find(b => b.count > 0)!.name))}, half that for a deeper badge.</p>}
    <div className="filters">
      <input className="search" id="cSearch" placeholder="Search 233 badges" aria-label="Search badges" value={f.q} onChange={e => set({ q: e.target.value })} />
      <button className="chip" data-own="all" aria-pressed={own === 'all'} onClick={() => set({ own: 'all' })}>All</button>
      <button className="chip" data-own="found" aria-pressed={own === 'found'} onClick={() => set({ own: 'found' })}>Found {found}</button>
      <button className="chip" data-own="missing" aria-pressed={own === 'missing'} onClick={() => set({ own: 'missing' })}>Missing {possible - found}</button>
      {desc && <button className="chip" data-own="unlicensed" aria-pressed={own === 'unlicensed'} onClick={() => set({ own: 'unlicensed' })}>Unlicensed {unlicensed}</button>}
      {desc && <button className="chip" data-own="deeper" aria-pressed={own === 'deeper'} onClick={() => set({ own: 'deeper' })}>Deeper {deeper}</button>}
    </div>
    <div className="filters">
      <button className="chip" data-tierf="all" aria-pressed={f.tierF === 'all'} onClick={() => set({ tierF: 'all' })}>Any rarity</button>
      {BADGE_TIERS.map((t, i) => <button key={t} className="chip" style={cssVars({ '--c': TIERS[i + 1].color })} data-tierf={i} aria-pressed={f.tierF === String(i)} onClick={() => set({ tierF: String(i) })}>{t}</button>)}
    </div>
    <div id="cGrid">
      {!list.length ? <p className="empty">No badges match. Clear the search or pick another filter.</p> : (
        <div className="grid">{list.map(b => {
          const hits = have[b.name] || 0, l = lic(b.name);
          // Descent: a licence button on every unlicensed card, deeper ones at half price.
          const buy = desc && (l ? <span className="lic on" data-licensed={b.name}>[licensed]</span> : (() => {
            const cost = licenceCost(D, b.name), ok = D.run.salvage + 1e-9 >= cost;
            return <button className="btn ghost lic" data-licence={b.name} disabled={!ok || G.busy} onClick={() => licence(b.name)}>Licence · {fmtS(cost)}</button>;
          })());
          if (!b.count) return (
            <div key={b.name} className={`card locked deeper${l ? ' licd' : ''}`} data-deeper={firstDepth(b.name)}>
              <Icon b={b} /><span className="nm">{b.name}</span><span className="ds">{b.desc}</span>
              <span className="ft"><span><b>Deeper</b></span><span>Opens at depth {firstDepth(b.name)}</span></span>
              {buy}
            </div>
          );
          const odds = size / b.count;
          return (
            <div key={b.name} className={`card ${hits ? '' : 'locked'}${desc && !l ? ' unlic' : ''}`} style={cssVars({ '--c': TIERS[b.tier + 1].color })}>
              <Icon b={b} /><span className="nm">{b.name}</span><span className="ds">{b.desc}</span>
              <span className="ft"><span><b>{fmt(b.ep)}</b> EP{desc && <Trend name={b.name} d={d} />}</span><span>1 in {odds < 10 ? odds.toFixed(1) : fmt(odds)}</span><span>{hits ? fmt(hits) + '×' : 'Not found'}</span></span>
              {desc && hits > 0 && <Mastery hits={hitsOf(D.meta, b.name)} />}
              {buy}
            </div>
          );
        })}</div>
      )}
    </div>
  </>;
}
/** Mastery stars: [**..] ×2 XP · 50 more to ***. */
function Mastery({ hits }: { hits: number }) {
  const k = stars(hits), nx = nextStar(hits), m = masteryMult(hits);
  return <span className={'mastery m' + k} data-stars={k} title={`Mastery: lifetime hits multiply this badge's XP. Stars at ${PACING.mastery.at.join(', ')} hits.`}>
    [{'*'.repeat(k)}{'.'.repeat(4 - k)}]{m > 1 && <b> ×{m}</b>}{nx !== null && <i> {fmt(nx - hits)} to {'*'.repeat(k + 1)}</i>}
  </span>;
}
/** More or less EP than at the depth above, or new at this depth. */
function Trend({ name, d }: { name: string; d: number }) {
  const t = trend(name, d);
  if (!t || t === 'same') return null;
  if (t === 'new') return <span className="trend new" title={`Can't happen at depth ${d - 1}`}>new</span>;
  const was = badgeAt(name, d - 1).ep, label = `${t === 'up' ? 'More' : 'Less'} than the ${fmt(was)} EP at depth ${d - 1}`;
  return <i className={`trend ${t}`} title={label} aria-label={label} role="img" />;
}

function PaneSets() {
  const { S, D, V } = useGame();
  const desc = V.mode === 'descent', badges = desc ? D.meta.badges : S.badges;
  return <>
    {desc
      ? <p>Sets group badges into collections, counted over every dive. In Descent each finished set grants a perk that lasts forever. The <b>Archive</b> is 1% for every badge you've ever found: <b id="archive">{archive(D.meta)}%</b> of 233%.</p>
      : <p>Sets group badges into collections. They don't change your score. Finish all 16 for bragging rights.</p>}
    <div className="sets">{SETS.map(s => {
      const n = setDone(badges, s), full = n === s.members.length, pk = desc ? PACING.setPerks[s.name] : null;
      return (
        <div key={s.name} className={full ? 'set full' : 'set'} data-set={s.name}>
          <h4>{s.name}<span>{n}/{s.members.length}</span></h4>
          <div className="bar"><i style={{ width: `${100 * n / s.members.length}%` }} /></div>
          {pk && <p className={'perk' + (full ? ' on' : '')}>{full ? '[x]' : '[ ]'} {pk.text}</p>}
          <p>{s.desc} {s.members.map((m, i) => <span key={m}>{i > 0 && ', '}{badges[m] ? <b>{m}</b> : m}</span>)}</p>
        </div>
      );
    })}</div>
    {desc && <Bestiary />}
  </>;
}

function PaneCheck() {
  const { V } = useGame();
  const n = V.drawer.checkN;
  const [input, setInput] = useState(n == null ? '' : String(n));
  const [bad, setBad] = useState(false);
  const run = (v: string | number) => {
    const clean = String(v).replace(/[,\s]/g, ''), num = Number(clean);
    if (!/^\d+$/.test(clean) || num > MAX_ROLL) { setBad(true); setCheck(null); return; }
    setBad(false); setCheck(num); Sound.blip(1);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); run(input); };
  let body;
  if (bad) body = <p className="empty">That is not a roll. Enter a whole number from 0 to 1,000,000.</p>;
  else if (n == null) body = <p className="empty">Enter any whole number from 0 to 1,000,000 to see what it would score. Checking a number never adds to your stats.</p>;
  else {
    const r = scoreRoll(n), t = TIERS[r.tier];
    body = <>
      <div className="result-head" style={cssVars({ '--tier': t.color })}>{fmt(r.n)}: {fmt(r.total)} EP, {t.name}</div>
      <p><b>{t.zone}</b>, {fmt(r.fm)} fathoms. Beats <b>{pctText(r.pct)}%</b> of rolls. {r.earned.length} badges earned, {r.paid.length} paid.</p>
      <button className="btn" id="cWatch" onClick={() => watch(n)}>Watch this dive</button>
      <ul className="haul-list" style={{ padding: '8px 0 0' }}>
        {r.paid.slice().sort((a, b) => b.ep - a.ep).map(b => <Row key={b.name} row={{ b, isNew: false, animate: false, key: b.name }} />)}
        <Outranked list={r.outranked} />
      </ul>
    </>;
  }
  return <>
    <form className="check-form" id="cForm" onSubmit={submit}>
      <label htmlFor="cInput" className="sr">Number to check</label>
      <input id="cInput" inputMode="numeric" autoComplete="off" placeholder="61287" value={input} onChange={e => setInput(e.target.value)} />
      <button className="btn" type="submit">Check</button>
      <button className="btn ghost" type="button" id="cRand" onClick={() => { const v = randomRoll(); setInput(String(v)); run(v); }}>Random</button>
    </form>
    <div id="cBody">{body}</div>
  </>;
}

function PaneHow() {
  return <>
    <h3>The roll</h3><p>Each press draws a whole number from 0 to 1,000,000 with your browser's secure random generator. All <b>1,000,001</b> outcomes are equally likely, and nothing you do changes the odds.</p>
    <h3>Badges</h3><p>Your number is tested against <b>233</b> rules. A badge is worth 100 divided by its chance of appearing, so a 1-in-10 badge pays 1,000 EP and a one-in-a-million badge pays about 100 million. On average every badge pays the same 100 EP per roll. Rare ones just pay it all at once.</p>
    <h3>Families</h3><p>168 badges sit in 39 families of related patterns. In each family only the highest-value badge pays. The others still go in your collection and show as outranked.</p>
    <h3>Rarity and depth</h3><p>Your total EP is ranked against every possible roll. That rank sets your tier, and your tier sets how deep the lead sinks. The deepest roll in the game reaches 5,960 fathoms, the depth of the Challenger Deep.</p>
    <div style={{ overflowX: 'auto' }}>
      <table className="lad2">
        <thead><tr><th>Tier</th><th>Zone</th><th className="r">EP from</th><th>Share of rolls</th></tr></thead>
        <tbody>{TIERS.map((t, i) => <tr key={t.name}><td style={{ color: t.color }}>{t.name}</td><td>{t.zone}</td><td className="r">{i ? fmt(t.floor) : '1,759'}</td><td>{t.note}</td></tr>).reverse()}</tbody>
      </table>
    </div>
    <h3>Badge rarity</h3><p>Common appears on over 10% of rolls, Uncommon on 1 to 10%, Rare on 0.1 to 1%, Epic on 0.01 to 0.1%, Anomaly on 0.001 to 0.01%, and Mythic on less than 0.001%.</p>
    <h3>Descent</h3><p>Descent starts you with one reel rolling 0 to 9. Each depth adds a reel: depth <i>d</i> rolls 0 to 10<sup>d</sup> − 1, and depth 6 rolls 0 to 1,000,000 like Classic. The rules are the same, but a badge is worth 100 divided by its chance <b>at your depth</b>, so its value changes as you go deeper, and some badges can't happen until you have more reels. A roll's tier comes from how it ranks among every roll at your depth. Descent has its own save, separate from Classic.</p>
    <h3>XP and MULT</h3><p>EP is still the true score of the number you rolled: it sets the tier and never changes. What fills the level bar is <b>XP = EP × MULT</b>. MULT starts at 1 and grows with what you build, so the same roll pays more as the dive goes on. Five levels make a depth, and the fifth adds the next reel.</p>
    <h3>Modules and the Rig</h3><p>Modules fire after the badges, in slot order: some add to MULT (+), some multiply it (×), and some add EP to what the roll paid. MULT = (1 + every +) × every ×, so a few × modules make the big numbers; at MULT 10 the XP line catches fire. Modules that count badges count only licensed ones. The Rig starts with 3 slots; more cost Nodules, up to 8. Its shop sells modules for Nodules, and every badge's first find ever pays a Nodule.</p>
    <h3>Level-up picks</h3><p>Every level-up offers 1 of 3 cards: a module, a free licence, a Salvage bundle or a run stat. Keys 1 to 3 take one, R rerolls for a Nodule, and Esc puts it off until you press P. The level-up that adds a reel offers rare modules. Modules, licences and run stats last until you Resurface.</p>
    <h3>Holds and Mulligans</h3><p>Every level-up grants a Hold charge and a Mulligan. Click a reel, or press Shift+1 to Shift+7, to lock it: on the next press its digit from your last roll stays and only the open reels spin, which spends the charge. One reel always stays open, and at depth 6 the carry reel never holds, so a held roll there lands 0 to 999,999. You can store 1 Hold, more with the Clamp in the Winch Room, and up to 3 Mulligans. While you hold a Mulligan, a short window opens after the reels stop: G throws the number back and sounds again, before anything is paid, and Space keeps it.</p>
    <h3>Bonus soundings, pity and Fever</h3><p>Every 10th roll is a <b>bonus sounding</b>: Luck ×2 and Salvage ×2. The counter under Roll counts down to it, and the Lure in the Winch Room brings it closer, down to every 5th. The <b>pity</b> meter counts rolls since your last Epic or better (the top 10% at every depth): from roll 20 each roll adds 0.2 Luck, and roll 35 is guaranteed Epic or better. <b>Heat</b> builds with every good roll and cools with every Common one and while you wait. When it fills, <b>Fever</b> starts: MULT ×2 until it burns down, and only Rare or better rolls feed it.</p>
    <h3>Flotsam and tonics</h3><p>About one roll in 25 drops a crate. Press C to open it: a 3-reel slot lands on Salvage ($), Nodules (N), a Hold charge (H) or a tonic (T), and two or three of a kind pay more. Tonics last a number of rolls, never minutes, so they wait while you're away: Lucky Brine is Luck +1, Quick Tide plays at Turbo, and the Magnet doubles Salvage.</p>
    <h3>Contracts</h3><p>Three contracts run at once (press K): find a badge a few times, string together good rolls, earn some XP or Salvage. Each pays Nodules, a Hold charge or a tonic, and a new one arrives a few rolls after one finishes. A reroll costs 5 Salvage.</p>
    <h3>Sets, the Archive and mastery</h3><p>In Descent every finished set grants a perk forever, even after you Resurface: Lucky Sevens adds Luck, Periodic Table pays a Nodule more for every first find, and so on (see Sets). The Archive counts 1% for every badge you've ever found. Mastery counts lifetime hits: at 10, 50, 250 and 1,000 hits a licensed badge pays ×1.5, ×2, ×3 and ×5 XP, so the badges you see most keep getting better. The XP line's paid EP includes mastery; the EP counter never does.</p>
    <h3>Resurface and the Hull</h3><p>When a dive slows down, Resurface (press U): depth, level, XP, Salvage, licences, the Winch Room and modules reset, and the dive's XP becomes Pressure, the cube root of its XP in millions. Every Pressure you've ever earned adds 2% to MULT for good, and Pressure you hold buys Hull nodes, kept forever: Fast and Turbo from the start, the Auto-sounder, Luck, licences and a module carried into the next dive, the Archivists (MULT ×(1 + Archive × k)), and starting deeper. The Hull's depth selector lets you roll at a shallower depth you've opened, where some badges are far more common.</p>
    <h3>The Auto-sounder, time away and slack water</h3><p>The Auto-sounder (a Hull node) rolls on its own every 3 seconds; A turns it on and off. It plays fast, gives rolls of the tier you choose in the Hull the full show, queues level-up picks for later, and pauses while a panel is open. With offline sounding it keeps rolling while you're away, at half pace for up to 8 hours, and the Logbook says what it found. After 4 hours away, Hull or not, slack water doubles the XP of your next 100 rolls.</p>
    <h3>Currents and the bestiary</h3><p>Every eight minutes or so of play a current runs for about 90 seconds, announced with a sonar ping: <b>Red Tide</b> (a roll with a 7 pays ×3 XP), <b>Thermal Vent</b> (Turbo speed and ×1.5 Salvage), <b>Whale Song</b> (a palindrome pays ×5 XP), <b>Brine Pool</b> (Luck +1) and <b>Blackout</b> (badges stay hidden until the reveal ends, for ×2 XP). Each zone also has five creatures that show up on certain rolls at its depth: a first sighting pays 2 Nodules, and a whole zone grants a perk forever (see Sets).</p>
    <h3>The Daily Sounding</h3><p>Every day (UTC) brings ten numbers at depth 6, the same for every player (press D). You get 3 Holds and no modules: every badge counts and the score is plain EP, so it never changes your dive. Finish all ten to copy a share line and keep a streak: Nodules every day, and every 7th day a rare module and a streak freeze, which covers a missed day.</p>
    <h3>Expeditions</h3><p>A charter (one for each Resurface, up to 3) starts an Expedition from the Dives page: a run of its own from one reel, with every badge licensed and plain EP, while your dive waits. You get 30 oxygen, one per roll. Each checkpoint needs more EP than the last (×1.6); clearing one adds a reel, 10 oxygen and Scrip for gear between checkpoints. Every third checkpoint is a boss: the Kraken eats the checkpoint's best roll, Crush Depth pays nothing for Trash and Common rolls. When the air runs out (or you surface), every checkpoint cleared pays 1 Pressure and 2 Nodules.</p>
    <h3>The Trench and ranks</h3><p>The Trench, the last node of the Hull's Descent branch, takes the cap off level 30: the levels go on at depth 6, each needing ×1.25 the XP of the one before and paying 1 Pressure on the spot, and the lead sinks past 5,960 fathoms. The shell prompt over the roll log shows your rank, from deckhand to captain by the Pressure you've ever earned, at the deepest zone you've reached.</p>
    <h3>Near misses</h3><p>After a roll, one line may name the richest licensed Rare or better badge that a single changed digit would have paid, with its true EP: <i>1 digit from Palindrome (+50,025): 12_221</i>. It's an honest neighbour of your number, not a tease: every number stays equally likely.</p>
    <h3>Licences</h3><p>A dive starts with Even, Odd and the Single Digit family (Zero to Nine) licensed. Every other badge still triggers, lights its digits and counts toward your EP and tier, but shows as an <b>unknown signal</b> and pays no XP. Licence badges in the Badges tab with Salvage. Each licence costs more than the last (×1.25), and a badge your depth can't roll yet costs half. On average every badge pays about 100 EP a roll, so each licence is worth about the same; rare ones pay it all at once. A licensed badge outranked in its family by an unlicensed one pays nothing.</p>
    <h3>Salvage</h3><p>Every roll also pays Salvage: the square root of how many typical rolls it's worth, rounded up. A typical roll pays 1, a roll worth 100 typical ones pays 10. Spend it in the Winch Room on Ballast Tanks (MULT), Salvage Nets, the Winch (a faster reveal; level 5 unlocks Fast and level 10 Turbo) and Sonar (Luck).</p>
    <h3>Luck</h3><p>Classic never changes the odds, and neither does Descent: every number is equally likely to be drawn. Luck changes how many are drawn. At Luck 1.3 a press sounds one number, plus a second one 30% of the time, and keeps whichever scores more EP; the other flicks past as a ghost. Two numbers make a roll in the top 10% about twice as likely: 1 − 0.9² = 19%.</p>
    <h3>About this game</h3><p>Million Fathoms is an unofficial offline fan practice game based on the scoring of the daily game RNGdle. It has no connection to RNGdle, and rolls here don't count towards any account there. Badge rules were rebuilt from publicly shared data, so a score could occasionally differ from the real game.</p>
  </>;
}

function PaneSettings({ confirm, setConfirm, confirmD, setConfirmD }: { confirm: boolean; setConfirm: (v: boolean) => void; confirmD: boolean; setConfirmD: (v: boolean) => void }) {
  const { S, D } = useGame();
  const o = S.opts;
  return (
    <div className="settings">
      <label>Sound <input type="checkbox" id="oSound" checked={o.sound} onChange={e => setOpt('sound', e.target.checked)} /></label>
      <label>Volume <input type="range" id="oVol" min="0" max="1" step=".05" value={o.vol} onChange={e => setOpt('vol', +e.target.value)} onPointerUp={() => Sound.ping(4, 1)} onKeyUp={() => Sound.ping(4, 1)} /></label>
      <label>Music volume <input type="range" id="oMusVol" min="0" max="1" step=".05" value={o.musicVol} onChange={e => setOpt('musicVol', +e.target.value)} /></label>
      <label>Music <input type="checkbox" id="oAmb" checked={o.ambient} onChange={e => setOpt('ambient', e.target.checked)} /></label>
      <label>Screen shake and particles <input type="checkbox" id="oFx" checked={o.effects} onChange={e => setOpt('effects', e.target.checked)} /></label>
      <p style={{ margin: '6px 0 0' }}>Keys: Space or Enter rolls and skips, 1 and 2 set speed, M mutes, B opens badges, Esc closes this panel.</p>
      <p style={{ margin: 0 }}>Your progress is saved in this browser only. {S.rolls ? `It holds ${fmt(S.rolls)} rolls.` : ''}</p>
      <div id="resetBox">
        {confirm
          ? <><p style={{ color: 'var(--ink)' }}>Erase all rolls, badges and sets? This can't be undone.</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn danger" id="oWipe" onClick={() => { wipe(); setConfirm(false); }}>Erase everything</button>
              <button className="btn ghost" id="oKeep" onClick={() => setConfirm(false)}>Keep my progress</button>
            </div></>
          : <button className="btn ghost" id="oReset" onClick={() => setConfirm(true)}>Reset progress</button>}
      </div>
      <div id="dResetBox">
        {confirmD
          ? <><p style={{ color: 'var(--ink)' }}>Erase all Descent progress: this dive at depth {D.run.depth}, level {D.run.level}, plus {fmt(D.meta.rolls)} rolls, your Descent badges and {fmt(D.meta.pressure)} Pressure? Classic progress stays. This can't be undone.</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn danger" id="dWipe" onClick={() => { wipeDescent(); setConfirmD(false); }}>Erase Descent</button>
              <button className="btn ghost" id="dKeep" onClick={() => setConfirmD(false)}>Keep it</button>
            </div></>
          : <button className="btn ghost" id="dReset" onClick={() => setConfirmD(true)}>Reset Descent</button>}
      </div>
    </div>
  );
}

/* Dev only (#dev): the whole level table and the pacing bot, for tuning src/descent/pacing.ts. */
function PaneLevels() {
  const { D } = useGame();
  const [rep, setRep] = useState<ReturnType<typeof botReport> | null>(null), [busy, setBusy] = useState(false);
  const run = () => { setBusy(true); setTimeout(() => { setRep(botReport([1, 2, 3, 4, 5], 240, 6)); setBusy(false); }, 20); };
  return <>
    <p>Dev only. Pacing lives in <b>src/descent/pacing.ts</b>: level requirement = {fmt(PACING.levelBase)} × {PACING.levelGrowth}^(level − 1) XP, rounded to {PACING.sigFigs} figures. The pacing bot plays the real rules at the fastest unlocked speed, buying the cheapest upgrade it can, and times each roll with the real reveal timings (npm run sim:descent prints the same report).</p>
    <h3>Per depth</h3>
    <div style={{ overflowX: 'auto' }}>
      <table className="lvtab" id="lvDepths">
        <thead><tr><th>Depth</th><th>Zone</th><th className="r">Space</th><th className="r">Badges</th><th className="r">Median EP</th><th className="r">Mean EP</th><th className="r">Mean ÷ median</th><th className="r">Max EP</th><th>Tier floors, Common to Mythic</th></tr></thead>
        <tbody>{STATS.map((st, i) => (
          <tr key={i} className={i + 1 === D.run.depth ? 'here' : ''}>
            <td>{i + 1}</td><td style={{ color: TIERS[i].color }}>{TIERS[i].zone}</td><td className="r">{fmt(st.size)}</td>
            <td className="r">{BADGES_AT[i].filter(b => b.count).length}</td><td className="r">{fmt(st.median)}</td><td className="r">{fmt(st.mean)}</td>
            <td className="r">{(st.mean / st.median).toFixed(2)}</td><td className="r">{fmt(st.max)}</td>
            <td>{FLOORS[i].slice(1).map(v => v === Infinity ? '–' : fmt(v)).join(' · ')}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
    <h3>Pacing bot</h3>
    <button className="btn ghost" id="lSim" disabled={busy} onClick={run}>{busy ? 'Simulating…' : rep ? 'Run again' : 'Run the pacing bot (5 runs, 4 hours each)'}</button>
    {rep && <table className="lvtab" id="lvMiles"><thead><tr><th>Milestone</th><th className="r">Median</th><th className="r">Runs</th></tr></thead>
      <tbody>{rep.milestones.map(m => <tr key={m.k}><td>{m.k}</td><td className="r">{fmtMin(m.min)}</td><td className="r">{m.got}/{rep.runs}</td></tr>)}</tbody></table>}
    <h3>Per level</h3>
    <div style={{ overflowX: 'auto' }}>
      <table className="lvtab" id="lvLevels">
        <thead><tr><th>Lv</th><th>Depth</th><th className="r">Needs XP</th><th className="r">XP from</th><th className="r">Typical rolls</th><th className="r">Bot reaches</th><th className="r">Runs</th><th>Then</th></tr></thead>
        <tbody>{TABLE.map(r => (
          <tr key={r.level} className={r.level === D.run.level ? 'here' : ''}>
            <td>{r.level}</td><td>{r.depth}</td><td className="r">{fmt(r.req)}</td><td className="r">{fmt(r.start)}</td>
            <td className="r">{fmt(r.req / STATS[r.depth - 1].median)}</td>
            <td className="r">{rep ? fmtMin(rep.levels[r.level].min) : ''}</td>
            <td className="r">{rep ? `${rep.levels[r.level].got}/${rep.runs}` : ''}</td>
            <td>{r.level === TABLE.length ? 'Cap' : r.step === PACING.levelsPerDepth ? `Reel ${r.depth + 1}` : ''}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  </>;
}
