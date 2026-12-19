# Calm the Machine, prize-hall version

The first game of the daily arcade (`../prize-hall/`). A won run handed in earns points in the prize hall that day,
and the day's prize is paid in tokens that make a player stronger in the duel.

- **The game is copied, the original is not touched.** `game/` holds the original game page and its files
  (`card_game/index.html`, `core.js`, `cardinal.js`, `machines.js`, `kingdoms.js`, `art/`) from
  Mrstew32/Calm-The-Machine at commit 3a30bd3, byte for byte (13 files, checked by hash). `engine/core.js` is the same
  engine, used by the checker. That repository stays as it is: it promises its players no money, tokens, wallets or
  prizes. `verify_run.js` carries the arena's own `encodeAction` and `decodeAction`, unchanged.
- **Every run can be checked.** The game draws all its randomness from a seed, so the same seed and the same moves
  always give the same run. The relay replays the moves with the engine and gets the same result or refuses the run.

## How a run is tied to a player

- A pass gives `RunsPerPass` runs a day (3 by default), run 1 to 3. Run k's id is
  `keccak256(abi.encode("calm-the-machine", hall, day, wallet, k))`.
- The player starts the run on chain (`PrizeHall.startRun(k)`). Its seed is
  `keccak256(abi.encode(runId, hash of the block the start landed in)) mod 2^31`. Nobody knows it before the start, so
  it cannot be practised, and a run can be started once. Once all of a pass's runs are started, the player is done
  for the day.
- The player plays on the difficulty the hall asks for, and hands in `"<character> <difficulty> <moves...>"` with
  `PrizeHall.handIn`. The relay runs `verify_run.js` and, for a win, calls `PrizeHall.awardRun(wallet, day, k)`.

## How the page plays the real game

`../mainnet-setup/calm.html` loads `game/index.html` into a frame with one script added in front of it,
`prize-hook.js`. The hook uses two doors the original page already has:

- `window.claude.hot`: the page asks its host for a game to start and offers a snapshot of the game in play. The
  hook starts the prize run on the chain's seed through it, or picks a run up again from its saved moves.
- `window.CalmCore`: the page plays every move through the engine. The hook wraps the engine so each new state
  remembers the state and move it came from, and reads a run's moves back by walking from the state on screen to the
  run's first state. Moves the page only previews are never on that path.

Nothing changes the rules: every call goes to the original engine with the same arguments. Prize runs are played with
the turn clock off (a timed turn's seconds are not in the hand-in text, so the page refuses such a run).

## Tests

`test_verify.js` has the original game's own example bot (Greedy) play the 12 seeds four wallets get for one day,
through the original arena runner, which only writes to a scratch folder. Then it checks every run as the relay would
and hands in doctored ones. Output: [`test_verify.out.txt`](test_verify.out.txt).

Result: **28 checks passed, 0 failed.**

- Greedy won 1 of the 12 runs on Normal this time; it was awarded and the 11 lost runs were not.
- Refused: a won run with one move changed; a won run handed in for another wallet, as another run number, or with
  another start block's hash; an extra move after the end; a run cut short; a raised score; a fourth run; a run on
  Easy; a Normal run against a Hard rule; a lost run handed in as won, or honestly.

The page and the hook are tested in `../prize-hall/test_arcade_pages.js`: moves played with the game's own buttons
are recorded and replay to exactly what the screen shows, a reload picks the run up again, and bot-played runs are
handed in and awarded through the pages.

## What this does not stop

- **Bots can win runs.** The game is open and deterministic, and the original arena's Lookahead bot wins about 44% of
  Normal runs (in the rehearsals it won 3 or 4 of 6). A run's points should be small next to a duel's, and the host can raise
  the difficulty (Lookahead: 12 to 15% on Hard, 1 to 2% on Brutal). See "What the farmer got" in
  `../prize-hall/README.md`.

## Run it

```bash
cd own-chain/calm-arena
node test_verify.js /path/to/Calm-The-Machine /tmp/calm-out      # needs ethers (npm i ethers)
node verify_run.js RUN.json                                       # checks one run: { hall, period, wallet, k, startHash, run }
```
