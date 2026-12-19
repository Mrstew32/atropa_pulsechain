# Prize hall: the daily arcade

`../contracts/PrizeHall.sol` is a new contract of ours (it changes none of the dev's contracts, nor DuelGate). It lets
a market's host run a daily arcade: players buy a pass for the day, play a few runs of Calm the Machine and duel, and
split a fixed daily prize by points. The prize is paid in the tokens that make you stronger in the main duel
(Fomalhaute raises your Charge ceiling, Fornax builds rank), and the pass fees go to the host. That is how the host
gets paid and puts tokens out a little at a time, instead of selling them into the market.

It is **not deployed and not audited**.

## The day, step by step

1. **The host opens the hall** (`../mainnet-setup/hall-setup.html`): lists the pass tokens with a starting price
   each, sets the day's prize, sends some days of prize stock, and sets the dials (below).
2. **A player buys today's pass** (`../mainnet-setup/calm.html`) with any listed token. The page marks the best deal.
   Each price moves once a day with use: a token used for more than its share of yesterday's passes costs 25% more,
   one used for less costs 20% less (the host sets these steps, 100 to 200% up and 50 to 100% down), never below a
   quarter or above four times its starting price. A popular token gets dearer, so players are pushed to the others.
3. **The player starts a run on chain** (`startRun(k)`). A pass gives `RunsPerPass` runs a day (3 by default). Once
   they are started the player is done for the day: that is the lockout.
4. **The run's seed comes from the block the start landed in**:
   `seed = keccak256(abi.encode(runId, blockhash(start))) mod 2^31`, with
   `runId = keccak256(abi.encode("calm-the-machine", hall, day, wallet, k))`. Nobody knows it before the start, so it
   cannot be practised, and each run can be started once.
5. **The player plays the real game in the page.** `calm.html` runs the original Calm the Machine page, unchanged, in
   a frame (`../calm-arena/game/`, a byte-for-byte copy). A small hook (`../calm-arena/prize-hook.js`) starts the run on
   the chain's seed through the page's own host door and records every move the page plays. A reload picks the run up
   where it was left.
6. **The player hands in a won run on chain** (`handIn(day, k, text)`, within `RunBlocks` of the start). The page
   checks the run by replaying it first and only offers the hand-in for a win. The text is
   `"<character> <difficulty> <moves...>"`, a few hundred characters, about 60k to 70k gas.
7. **The relay replays and awards** (`../mainnet-setup/relay.html`, "Prize hall" panel). It reads every hand-in of
   today and yesterday from the chain, replays each from its seed with the game's own engine, and awards
   `RunPoints` for each win (`awardRun`). It also records yesterday's settled AFF duels (`recordDuel`): each player
   holding that day's pass gets the stake as points.
8. **Two days later the player claims** their share of that day's prize in `calm.html`. A day with no points, or one
   left unclaimed for 30 days after claims open, goes back to the host's free stock.

Always true: the day's prize is set aside when the day opens and the host cannot take it back; entries are one-way
(the hall never sells or buys a token back, so it is not a swap); nothing can pay out more than the day's prize,
however many wallets play.

## The host's dials

| Dial | Function | What it does |
|---|---|---|
| Day length | constructor | 8,640 blocks is about a day. Fixed. |
| Pass tokens and starting prices | `listEntry` | Up to 8 tokens. |
| Price steps | `setStep(up, down)` | 125/80 by default. |
| The day's prize | `setBudget(token, perDay)` | Per prize token, up to 8. |
| Runs a pass, points a won run, time to hand in | `setRuns` | 3, a duel gives 100 for 100 AFF; keep runs well below that. |
| Difficulty | `setDifficulty(0..3)` | Easy, Normal, Hard, Brutal. A run started keeps the difficulty it started with. |
| Taking back free stock and the pass fees | `withdraw` | Never what is set aside for prizes. |

## Rehearsal on a local copy of mainnet

`rehearse_prize_hall.js` builds a market and its hall on an anvil fork of PulseChain (chain 31337) with the live
Fomalhaute, Eris, Fornax, Tethys (CHO) and AFF, from the host wallet impersonated locally. Three people (Ann, Ben, Cat)
and a farmer with three wallets (Bot1, Bot2, Bot3) play four days of 200 blocks each. The runs are real: each is started
on chain, played on the seed the chain gave by a bot from the original game's arena (Greedy stands in for the people,
the stronger Lookahead plays for the farmer), handed in on chain, and replayed and awarded by the relay.
Output: [`rehearse_prize_hall.out.txt`](rehearse_prize_hall.out.txt).

Result: **32 checks passed, 0 failed; 36 of 36 wrong moves refused** (gate v3, local copy forked at block 28,349,083; the table below is
from the run before, at block 28,344,965, unless it says otherwise). Nothing
was sent to mainnet or testnet.

| What | Result |
|---|---|
| Prices | Start 2 each. Day 0 had 4 passes in Fomalhaute and 1 in Eris, so day 1 cost Fomalhaute 2.5 and the rest 1.6. Day 1 had one pass each in Eris, Fornax and Tethys, so day 2 was back to 2 each. |
| Runs | 14 started, each on its own seed. 6 won (Greedy 2 of 8, Lookahead 4 of 6); the relay awarded exactly those 6 and none of the 8 lost ones. Latest run (gate v3): 5 won (Greedy 1 of 8, Lookahead 4 of 6), 5 awarded, 9 not. The seeds come from block hashes, so another copy of the chain gives other runs: earlier ones had Greedy winning 3 of 8 and Lookahead 1 to 4 of 6. |
| A tie | the farmer's two wallets have the same starter pack, and in duel 2 their moves scored exactly the same Charge. As on the relay desk, nothing was posted and the hall refused to record it. Once the refund window was over, anyone could send both stakes back: each wallet got its 100 AFF back, with no cut. The two wallets then played again. |
| Refused | a hall opened by anyone but the market creator; a pass token, price step, difficulty or run time changed by a player or out of range; a second pass in a day; a price over the buyer's limit; the host taking back a set-aside prize; a fourth run on a 3-run pass; a run started twice, without a pass, or on yesterday's pass; a hand-in for a run never started, empty, twice, or after its time; an award twice, for a run never handed in, by a non-relay, by the relay for itself, or after claims opened; a duel recorded during its own day, twice, never staked, or staked in Eris; claiming early, twice, or with no points; closing a day that can still be claimed; the host taking back more than the free stock |
| Dials | the host raised the difficulty to Hard: a run started afterwards must be played on Hard; one started before stays on Normal |
| Day 0's prize | 50 Fomalhaute and 100 Fornax, paid out exactly, never more |
| Gas | opening the hall 3.42M; a pass 90k to 234k; starting a run 73k to 88k; handing in 59k to 71k; an award 67k to 115k; recording a duel 100k to 301k; a claim 128k to 302k |

### What the farmer got

Latest run (gate v3): the farmer's two passed wallets took **66.7%** of day 0's prize. In the run before, with three real players the farmer's two passed wallets took **61.5% of day 0's prize** (30.8 Fomalhaute and 61.5
Fornax; 50% to 57% on earlier copies of the chain). Its Lookahead bot won 4 of 6 runs; the people's stand-in (Greedy) won 2 of 8. It paid 4 Fomalhaute for passes,
50 AFF in duel cuts (to the host's relay) and an Eris duel that earned nothing. It could not take more than the day's
prize, but it took most of it. What decides whether farming pays:

1. **Keep each day's prize worth less than the cut and fees real players pay you that day.** A farmer playing its own
   wallets pays 10 AFF in cuts for every 100 duel points and a pass a wallet.
2. **Make a won run worth few points next to a duel** (the setup page suggests 20 against a duel's 100), or give one
   run a pass.
3. **Raise the difficulty if bots win too much.** The original game's arena measures its bots: Lookahead wins about
   44% on Normal, 12 to 15% on Hard and 1 to 2% on Brutal (`card_game/arena/RESULTS.md` in Calm-The-Machine). People
   lose more on Hard too, so watch the numbers before and after.

The game is open and deterministic, so a program that searches ahead can play it well. No rule here stops that; the
dials keep it from paying.

## Pages

| Page | Who | What |
|---|---|---|
| `../mainnet-setup/hall-setup.html` | host | opens the hall in six steps (deploy, register on the gate, pass tokens, prize, stock, dials); built by `build_hall_setup_page.js` |
| `../mainnet-setup/calm.html?gate=0x...` | players | the day's prize, the pass with the best deal marked, runs and the lockout, the real game, hand-in, claims, and the fine print (the host keeps the fees, prizes are game tokens, bots can play, check your local rules) |
| `../mainnet-setup/relay.html?gate=0x...` | relay | "Prize hall" panel: replays and awards runs, records yesterday's duels |

Host `mainnet-setup/` and `calm-arena/` side by side (the game frame loads `../calm-arena/game/`).

Page test on a local copy of mainnet: [`test_arcade_pages.out.txt`](test_arcade_pages.out.txt), screenshots in
[`screens/`](screens/). Result: **58 checks passed, 0 failed** with gate v3, no page errors (4 of 8 bot runs won; each won run adds a check). Through the pages, with a test wallet
standing in for the browser wallet:

- The host opens the hall in six steps, the second registering it on the gate (a player's wallet and a day under 10 blocks are refused).
- Ann buys a pass and plays run 1 with the game's own buttons. The moves recorded off the screen replay to the same
  round and score, and after a reload the page offers "Go on playing" and picks the run up where it was.
- Ann, Ben and Bot1 start their runs; Ann is then locked out for the day. The arena's Lookahead bot plays the 8 seeds
  the chain gave; the page replays each line to the bot's own ending and offers a hand-in only for the won runs (4 of 8 in the latest run).
- The relay desk replays the hand-ins, awards the wins and refuses Cat's copy of a won run (it does not win on her
  seed). A duel from day 0 is recorded on day 1. On day 2 Ann claims her share, and the pass card shows Fomalhaute at
  125% and Tethys at 80% with Tethys marked as the best deal.

Bugs it found and that are fixed: a frame from the last run could answer for the next one (each run now gets a new,
tagged frame), and the last run's result stayed on screen while the next one loaded.

## Run it

```bash
anvil --fork-url https://rpc.pulsechain.com --chain-id 31337 --port 8545 --gas-limit 100000000 --code-size-limit 24576
node own-chain/prize-hall/rehearse_prize_hall.js GATE_AND_LANDDEEDS.json /path/to/solc-0.8.21 /path/to/Calm-The-Machine market.json
python3 -m http.server 8090 --bind 127.0.0.1 --directory own-chain
node own-chain/prize-hall/test_arcade_pages.js market.json http://127.0.0.1:8090 /path/to/Calm-The-Machine own-chain/prize-hall/screens
```

`GATE_AND_LANDDEEDS.json` is the same build of DuelGate used by `../world-fixes/rehearse_land_duel.js` (solc 0.8.21,
optimizer 200 runs, shanghai). The rehearsal compiles `PrizeHall.sol` itself with the same settings. The Calm the
Machine repository is only read: its arena runner and bots play the seeds and write to a scratch folder.
