# Retest after the escrow fix (2026-12-19)

`DuelGate.sol` got the refund fix and `setup.html` got step 8 (give up control of the escrow); see
`../duel-safety/README.md`. Every suite ran again with the fixed gate, on fresh local copies of PulseChain mainnet
(anvil fork, chain 31337, forked at blocks 28,344,707 to 28,344,725). The land rehearsal and the arcade rehearsal now
send step 8 too. Nothing was sent to mainnet or testnet. Outputs: `escrow-fix/`, `../duel-safety/` and `../prize-hall/`.

| Suite | Result |
|---|---|
| `../duel-safety/test_escrow_paths.js` | 11 passed, 0 failed (the old gate: 7 passed, 3 failed, stakes stuck) |
| `rehearse_land_duel.js` | 11/11 refusals as they should be; 1,200 AFF in, 1,200 AFF accounted for |
| `test_land_page.js` | 22 passed, 0 failed |
| `test_land_setup_page.js` | 19 passed, 0 failed (full setup 18,399,437 gas; second room 747,711) |
| `test_setup_page.js` | 8 of 8 steps, 7,142,144 gas; the host is no longer the escrow's owner afterwards; nothing left to send after a reload |
| `relay_prep.js` | all steps ok |
| `test_relay_page.js` | 44 passed, 0 failed |
| `test_play_page.js` | 40 passed, 0 failed; winner +80 net, loser -100, host +20 |
| `../prize-hall/rehearse_prize_hall.js` | 31 passed, 0 failed; 34 of 34 wrong moves refused; the farmer took 57% of day 0's prize |
| `../prize-hall/test_arcade_pages.js` | 55 passed, 0 failed (3 of 8 bot runs won; each won run adds a check) |

No page showed a script error.

# Retest after the game look (2026-12-18)

Every page and the land rehearsal were run again after `play.html` got its game look. Each suite ran on a
fresh local copy of PulseChain mainnet (anvil fork, chain 31337, forked at block 28,342,367). Nothing was sent
to mainnet or testnet.

| Suite | What it covers | Result |
|---|---|---|
| `../world-fixes/rehearse_land_duel.js` | World, WAR, GWAT, LandDeeds and the gate, end to end, with 3 players | 11/11 refusals as they should be; 1,200 AFF in, 1,200 AFF accounted for; a void deed case (DeedVoid) came up again |
| `../world-fixes/test_land_page.js` | land on the player page: challenge rule, land duel, claim, World claim, H2O, taking items out | 21 passed, 0 failed |
| `../world-fixes/test_land_setup_page.js` | the host's land setup page, all six steps and the refusals | 19 passed, 0 failed (full setup 18,399,413 gas; second room 747,699) |
| `../mainnet-rehearsal/test_setup_page.js` | the market setup page, all seven steps | 7 of 7 done, 7,039,953 gas; wrong chain and bad relay refused; nothing left to send after a reload |
| `../mainnet-rehearsal/relay_prep.js` | two players join through the live contracts and register | all steps ok |
| `../mainnet-rehearsal/test_relay_page.js` | the relay desk: roles, five duels, scores, posting, refunds | 44 passed, 0 failed |
| `../mainnet-rehearsal/test_play_page.js` | the player page without land: getting ready, a full duel, a forfeit, a refund | 40 passed, 0 failed; winner +80 net (180 paid on a 100 stake), loser -100, host +20 |

In this run World took every claim on the first try. The land page test adds one check each time World refuses
a claim on a block (see "World claims fail on some blocks" in `../world-fixes/README.md`), so the count is 21 plus
one for each refusal.

## Fixed while retesting

The scripts in `../mainnet-rehearsal/` loaded their helper library from `../chain/lib.js`, a folder that only
existed in the working scratch area, so they could not run from a fresh checkout. They now load
`../scripts/lib.js`, which is the same file.

## How to run it again

```bash
anvil --fork-url https://rpc.pulsechain.com --chain-id 31337 --port 8545 --gas-limit 100000000 --code-size-limit 24576
anvil --fork-url https://rpc.pulsechain.com --chain-id 31337 --port 8546 --gas-limit 100000000 --code-size-limit 24576

# land, on 8545 (see ../world-fixes/README.md for the build step)
node world-fixes/rehearse_land_duel.js <world build dir> <gate_land.json> <solc 0.8.21> /tmp/land.json
node world-fixes/test_land_page.js /tmp/land.json
node world-fixes/test_land_setup_page.js /tmp/land.json      # on a fresh replay, or after reverting to a snapshot

# market pages, on 8546, in this order
REFUND_WINDOW=300 node mainnet-rehearsal/test_setup_page.js  # writes page_market.json
cp mainnet-rehearsal/page_market.json mainnet-rehearsal/page_market_relay.json
node mainnet-rehearsal/relay_prep.js
node mainnet-rehearsal/test_relay_page.js
node mainnet-rehearsal/test_play_page.js
```

The outputs in this folder are from the run above.

# Retest after the host pages got the game look (2026-12-18)

`setup.html`, `land-setup.html` and `relay.html` got the game look, and the drawing code they share with
`play.html` moved into `arena.js` (styles in `arena.css`). Every suite was run again on two fresh local copies of
mainnet. Nothing was sent to mainnet or testnet.

| Suite | Result |
|---|---|
| `rehearse_land_duel.js` | 11/11 refusals as they should be; 1,200 AFF in, 1,200 AFF accounted for; DeedVoid came up again |
| `test_land_page.js` | 21 passed, 0 failed (World took every claim on the first try) |
| `test_land_setup_page.js` | 19 passed, 0 failed |
| `test_setup_page.js` | 7 of 7 steps, 7,039,953 gas; nothing left to send after a reload |
| `relay_prep.js` | all steps ok |
| `test_relay_page.js` | 44 passed, 0 failed |
| `test_play_page.js` | 40 passed, 0 failed |

No page showed a script error in any run. New screenshots: `../mainnet-setup/setup_page_rehearsal.png`,
`../mainnet-setup/relay_page_before_post.png`, `../mainnet-setup/relay_page_creator.png` and
`../world-fixes/land_setup_page.png`. The outputs in `host-look/` are from this run.
