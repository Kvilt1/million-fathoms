# Million Fathoms

An offline arcade number game. Roll a number from 0 to 1,000,000, earn badges for its patterns, and watch the sounding lead sink through seven ocean zones.

Two modes: **Classic** rolls the full 0 to 1,000,000 every time. **Descent** is a progression game around the same scoring. It starts with one reel (0 to 9), and every fifth level adds a reel, up to six. Badges pay XP only once licensed, and XP = EP × MULT from modules, sets, Pressure and more. Salvage buys upgrades in the Winch Room. Resurfacing trades a dive for Pressure, which buys the Hull tree. On top of that come a Daily Sounding, Expeditions, currents, a bestiary and the endless Trench.

Unofficial fan game based on RNGdle's scoring. It has no connection to RNGdle.

**Play online:** https://kvilt1.github.io/million-fathoms/

**Play offline:** open `dist/million-fathoms.html` in any browser. It's one self-contained file with no network requests.

Every push to `main` rebuilds the game and publishes it to GitHub Pages (`.github/workflows/pages.yml`). The `test` branch is published alongside it at https://kvilt1.github.io/million-fathoms/test/ so changes can be tried before they're merged: merge a branch into `test`, push, and the site updates once the `Test branch` check passes.

## Layout

Built with React, TypeScript and Vite, bundled into a single HTML file by `vite-plugin-singlefile`.

- `src/game/rules.js`: the 233 badge rules (plain JS, unchanged from the verified original)
- `src/game/score.ts`: scoring, tiers, depth and the score distribution
- `src/game/controller.ts`: the roll loop, the badge-by-badge reveal, and saving
- `src/game/timing.ts`: every roll and reveal timing, in one place to tune
- `src/game/highlights.ts`: which digits light up for each badge during the reveal (separate from the rules, so scoring can't change)
- `src/game/glyphs.ts`: the 8x8 pixel glyph beside each badge, and which glyph each badge gets
- `src/game/data.json`: EP values, badge counts and the score distribution
- `src/descent/`: Descent mode. The core is pure: no DOM, and randomness is passed in, so the tests and the pacing bot run the same code as the game.
  - `score.ts`: EP per depth, depth tiers, rolls.
  - `levels.ts`: the 30-level table, the Trench past it, and level-ups.
  - `pacing.ts`: every pacing number, in one place to tune.
  - `state.ts` and `save.ts`: the run, the kept meta and the v2 save.
  - `settle.ts`: one roll's XP, Salvage, hooks and level-ups.
  - `sounding.ts`: Luck, holds and pity.
  - `economy.ts`, `modules.ts`, `picks.ts`, `holds.ts`, `hooks.ts`, `perks.ts` and `contracts.ts`: the systems inside a dive.
  - `prestige.ts`: Resurface, the Hull and ranks.
  - `offline.ts`, `daily.ts`, `expedition.ts`, `currents.ts` and `bestiary.ts`: everything around a dive.
  - `bot.ts`: the pacing bot.
  - `flow.ts`: the imperative controller that plays all of it.
  - `data.json`: per-depth counts, EP and distributions, made by `scripts/descent-data.ts`.
- `src/ui/descent/`: Descent's HUD, its drawer tabs (Winch Room, Rig, Contracts, Hull, Dives) and its modals (picks, crates, the Logbook)
- `src/engine/`: the canvas scene, reels, particles and Web Audio sound
- `src/ui/`: React components
- `src/styles.css`, `src/fonts.css`: styling and the embedded VT323 font
- `docs/krillion-style-guide.md`: the reference for the previous look; the current terminal look is described in `CLAUDE.md`
- `test_ui.js`: Playwright playthrough on desktop and phone
- `tests/rules_snapshot.ts`: checks every rule and every roll's score against `tests/baseline.json`, recorded from the original game
- `tests/highlights_test.ts`: runs every highlight function on sample numbers and on every earned badge of all 1,000,001 rolls
- `tests/descent_test.ts`: per-depth counts and spaces, depth 6 against Classic, the level table, and every Descent system on known numbers, plus one seeded bot run against the pacing bands
- `scripts/descent-bot.ts`: `npm run sim:descent` plays several seeded dives with the pacing bot and prints minutes to each milestone
- `test_rules.js`, `export_data.py`: checks against the Python reference scorer (not included)

## Build and test

```bash
npm install
npx playwright install chromium
npm run build
npm run test:rules
npm run test:highlights
npm run test:glyphs
npm run test:music
npm run test:descent
SHOTS=shots npm run test:ui
npm run sim:descent     # the pacing bot's milestone table (optional: dives, runs)
npm run data:descent    # only after changing rules or Classic EP: rebuilds src/descent/data.json (about 40 s)
```

Add `#dev` to the URL to see Descent's Level table and the bot's milestones in the built file.

### Descent keys

- Space or Enter: roll.
- W, R, K, U, D, L, B, S, H and O: open the Winch Room, Rig, Contracts, Hull, Dives, Log, Badges, Sets, How it scores and Settings.
- Shift+1 to Shift+7: lock a reel. Clicking a reel does the same.
- G: Mulligan. C: open a crate. P: open a waiting pick.
- A: Auto-sounder. 1, 2, 3: speed. M: mute. Esc: close, or leave a Daily or Expedition.
