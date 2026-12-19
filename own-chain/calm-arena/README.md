# Calm the Machine, prize-hall version

The first side game for the prize hall (`../prize-hall/`). A won run of Calm the Machine on Normal earns points in the
hall that week, and the week's prize is paid in tokens that make a player stronger in the duel.

- **The game is copied, the original is not touched.** `engine/core.js` is `card_game/core.js` from
  Mrstew32/Calm-The-Machine (commit 3a30bd3), copied byte for byte. That repository stays as it is: it promises its
  players no money, tokens, wallets or prizes. `verify_run.js` also carries the arena's own `encodeAction` and
  `decodeAction`, unchanged.
- **Every run can be checked.** The game draws all its randomness from a seed, so the same seed and the same moves
  always give the same run. The relay replays the moves with the engine and gets the same result or refuses the run.

## How a run is tied to a player

- Each pass holder gets **three runs a week**, run 1 to 3. Run k's id is
  `keccak256(abi.encode("calm-the-machine", hall, week, wallet, k))`, and its seed is that id mod 2^31. Anyone can work
  them out, and nobody can pick an easier seed.
- The player plays the run on Normal and hands in the moves. The relay runs `verify_run.js`. If the run was won, it
  calls `PrizeHall.awardRun(wallet, week, runId)`; the hall refuses the same run twice, a fourth run, a wallet with no
  pass, and a relay awarding itself.

## Test with real runs

`test_verify.js` has the original game's own example bot (Greedy) play the 12 seeds four wallets get for one week,
through the original arena runner, which only writes to a scratch folder. Then it checks every run as the relay would
and hands in doctored ones. Output: [`test_verify.out.txt`](test_verify.out.txt).

Result: **25 checks passed, 0 failed.**

- Greedy won 3 of the 12 runs on Normal. All 3 were awarded; the 9 lost runs were not.
- Refused: a won run with one move changed; a won run handed in for another wallet, or as another run number of the
  same wallet; an extra move after the end; a run cut short; a raised score; a fourth run; a run on Easy; a lost run
  handed in as won.

## What this does not stop

- **Bots can win runs.** Greedy, a one-turn bot, wins about a quarter of Normal runs, and the arena has better bots.
  A run's points should be small next to a duel's (see "What the farmer got" in `../prize-hall/README.md`), so that
  runs are a top-up and duels, which cost AFF, are where most points come from.
- **A seed can be practised.** The seeds are known as soon as the week starts, so a player can replay a seed offline
  as often as they like before handing in the run. That is the other reason runs should be worth little.
- **There is no page yet** for playing a prize run and handing it in, and the relay desk does not run the check yet.
  Both are next.

## Run it

```bash
cd own-chain/calm-arena
node test_verify.js /path/to/Calm-The-Machine /tmp/calm-out      # needs ethers (npm i ethers)
node verify_run.js RUN.json                                       # checks one run
```
