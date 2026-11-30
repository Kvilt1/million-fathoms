/* Pacing report (npm run sim:descent [minutes] [seeds]): runs the pacing bot from src/descent/bot.ts over
   several seeds and prints the median minutes of play to each milestone and each level. Tune
   src/descent/pacing.ts until the first run lands in the targets. */
import { botReport, fmtMin } from '../src/descent/bot';
import { TABLE } from '../src/descent/levels';

const minutes = +(process.argv[2] || 120), seeds = +(process.argv[3] || 9), dives = +(process.argv[4] ?? 6), t0 = Date.now();
const rep = botReport(Array.from({ length: seeds }, (_, i) => i + 1), minutes, dives);
console.log(`Pacing bot: ${rep.runs} runs of ${minutes} minutes of play, median ${rep.rolls.toLocaleString('en-US')} rolls (${((Date.now() - t0) / 1000).toFixed(1)} s)\n`);
console.log(`Fever on ${(rep.fever * 100).toFixed(0)}% of rolls, ${rep.crates} crates opened, longest wait for an Epic+ ${rep.maxGap} rolls\n`);
console.log('Milestone            Median     Runs');
for (const m of rep.milestones) console.log(`${m.k.padEnd(20)} ${fmtMin(m.min).padStart(9)}   ${m.got}/${rep.runs}`);
console.log('\nLevel  Depth  Needs XP          Reached      Runs');
for (const r of TABLE) {
  const l = rep.levels[r.level];
  console.log(`${String(r.level).padStart(5)}  ${String(r.depth).padStart(5)}  ${r.req.toLocaleString('en-US').padStart(15)}  ${fmtMin(l.min).padStart(10)}   ${l.got}/${rep.runs}`);
}
