# Hub rent, the Treasury page and one-transaction World launch on a mainnet copy (2026-12-21)

New: `HubRent` (land rent on hub land), `treasury.html`, and the World launcher panel on `world-launch.html`. The
relay desk now points to the Treasury page for paying cuts. Then every suite was rerun on gate v4. Fresh local
copies of PulseChain mainnet (anvil fork, chain 31337, mainnet's 24,576-byte code limit, blocks 28,365,194 to
28,366,556). Nothing was sent to mainnet or testnet. The outputs in `v4/` are now from this rerun; the first gate v4
run's outputs are in the git history (commit d3fd400a7).

| Suite | Result |
|---|---|
| `../worlds/rehearse_hub_rent.js` (rent across Worlds, a World added later, expiry, the Treasury tops it up) | 14 of 14 checks; 23 of 23 refusals, then 24 of 24 on a later block (`hubrent/`) |
| `../worlds/test_hub_rent_pages.js` (launch step 4, the relay desk, the play page) | 29 of 29 |
| `../economy/test_treasury_page.js` (make it, pay 3 cuts at once, release, targets, liquidity, a charter, a subsidy, the books) | 42 of 42 (`treasury-page/`) |
| `../worlds/test_launcher_page.js` (deploy the launcher, load its 4 parts, a whole World in one transaction, a second builder) | 25 of 25 (`launcher-page/`) |
| `../duel-safety/test_escrow_paths.js` | 16 of 16 |
| `../mainnet-rehearsal/test_setup_page.js`, relay prep, `test_relay_page.js`, `test_play_page.js` | 8 of 8 steps (8,997,016 gas), ok, 50 of 50 (one new: the cut points to the Treasury page), 42 of 42 |
| `../world-fixes/rehearse_land_duel.js`, then the land page, land setup page and land extras | 20 of 20 refusals and 3 of 3 `defends` reads; 26, 23 (18,826,212 gas), 18 |
| `../world-fixes/rehearse_land_rent.js`, `test_land_rent_pages.js` | 12 checks and 15 of 15 refusals; 34 of 34 |
| `../world-fixes/rehearse_power.js`, `test_power_pages.js` | 16 checks and 13 of 13 refusals; 47 of 47 |
| `../prize-hall/rehearse_prize_hall.js`, `test_arcade_pages.js` | 32 checks and 36 of 36 refusals; 59 of 59 |
| `../together/test_together.js` (after land, rent and power on the same copy) | 28 of 28 |
| `../worlds/rehearse_worlds.js`, `test_world_pages.js`, `test_play_hub.js` | 17 of 17 checks and 25 of 25 refusals; 36 of 36; 16 of 16 |
| `../economy/rehearse_treasury.js`, `rehearse_stock_bundle_loan.js` | 42 of 42 checks and 48 of 48 refusals; 22 of 22 checks and 20 of 20 refusals |
| `../zmachine-items/test_items_page.js`, `lau-retry/test_lau_retry.js` | 19 of 19; 6 of 6 |

Nothing failed. Some counts move with the block the copy starts from, because some checks only run when the dice
give them something to check:

- **H2O.** Maria's World hands out H2O only when a block's draw beats the best one recorded. When it does not,
  there is no H2O in the YUE, so "take H2O out" and "take out more than the YUE holds" are skipped. The first land
  rehearsal of this rerun had 19 of 19 refusals for that reason (World also refused Ann's first claim on that
  block); run again on a later block it had 20 of 20. The land page had 26 checks instead of 27 for the same reason.
- **The arcade bot.** On this block's seeds the bot lost its two runs, and only a won run is handed in on chain, so
  the arcade page had 59 checks instead of 61.
- **Who wins.** In the hub rent rehearsal the other player won the World duel this time, which adds one refusal
  (the old winner tries to collect after losing the deed): 24 instead of 23.

Two things about running the tests themselves:

- **A stall in the test tool, not in the contracts.** When the machine was busy, ethers sometimes checked for a
  receipt before the local chain had mined the transaction, then waited for a new block that never came, because
  nothing else was sending. The land setup page, World pages and arcade pages hung that way in the first pass
  (four tracks at a time) and were stopped. Run two tracks at a time they all passed. On mainnet new blocks keep
  coming, so a page does not hang like this.
- **Disk.** Each stopped local copy leaves about 1.3 GB in `/root/.foundry/anvil/tmp`. The runner now clears that
  folder between waves when no copy is running.

# Gate v4 on a mainnet copy (2026-12-21)

Gate v4 (`../gate-v4/README.md`): the Charge each player can count is capped at the Fomalhaute their LAU held when
the relay accepted, power-up seals close at acceptance, high tables need a rank token, and a player defending a
square they already held gets home turf. Every suite was rerun on fresh local copies of PulseChain mainnet (anvil
fork, chain 31337, mainnet's 24,576-byte code limit, blocks 28,364,860 to 28,365,015). Outputs are in `v4/`.
Nothing was sent to mainnet or testnet.

| Suite | Result |
|---|---|
| `../gate-v4/test_gate.js` (the gate alone: caps, ranks, home turf, seals) | 94 of 94 |
| `../gate-v4/test_v4_pages.js` (new: high tables and home turf on the pages, a cap that holds after acceptance) | 14 of 14 |
| `../duel-safety/test_escrow_paths.js` | 16 of 16 |
| `../mainnet-rehearsal/test_setup_page.js`, relay prep, `test_relay_page.js`, `test_play_page.js` | 8 of 8 steps (8,997,016 gas), ok, 49 of 49, 42 of 42 |
| `../world-fixes/rehearse_land_duel.js`, then the land page, land setup page and land extras | 20 of 20 refusals and 3 of 3 `defends` reads; 27, 23 (full land setup 18,826,212 gas), 18 |
| `../world-fixes/rehearse_land_rent.js`, `test_land_rent_pages.js` | 12 checks and 15 of 15 refusals; 34 of 34 |
| `../world-fixes/rehearse_power.js`, `test_power_pages.js` | 16 checks and 13 of 13 refusals; 47 of 47 |
| `../prize-hall/rehearse_prize_hall.js`, `test_arcade_pages.js` | 32 checks and 36 of 36 refusals; 61 of 61 |
| `../together/test_together.js` (after land, rent and power on the same copy) | 28 of 28 |
| `../worlds/rehearse_worlds.js`, `test_world_pages.js`, `test_play_hub.js` | 17 of 17 checks and 25 of 25 refusals; 36 of 36; 16 of 16 |
| `../economy/rehearse_treasury.js`, `rehearse_stock_bundle_loan.js` | 42 of 42 checks and 48 of 48 refusals; 22 of 22 checks and 20 of 20 refusals |
| `../zmachine-items/test_items_page.js`, `lau-retry/test_lau_retry.js` | 19 of 19; 6 of 6 |

What the rerun found:

- **Exact ties from identical holdings.** In the dev's formula the exponent (room QING on the LAU divided by the
  player's Entropy) often rounds down to 1, so the Charge is just the Eris number mod the Fomalhaute on the LAU. Two
  players with the same Fomalhaute and the same room then score exactly the same Charge, and the duel ties and
  refunds. The land rehearsal's starter packs were identical, so Cat and Ann tied. The packs now give 5, 5.1 and
  5.2 Fomalhaute. This is how the dev's Charge works, not a v4 fault; `../mainnet-setup/README.md` tells hosts.
- **The World claim gas guard was too small.** `LandDeeds`, `HubDeeds` and `WorldHub` refuse a claim when a World
  call fails for want of gas, by checking what gas is left after the failure. The check was 1/32 of the gas sent.
  Each call level keeps back 1/64 (EIP-150), so running out several levels deep inside World leaves more than 1/32
  behind, and the claim was marked refused instead of being stopped. A newer mainnet block showed it:
  `claimEverywhere` at exactly the wallet's estimate gave World 1 "refused". The check is now 1/4 in all three
  (enough for 16 levels). After the fix the wallet's own estimate works and too little gas is stopped.
- **Test changes, not contract changes.** The relay's result rule now always ends in `+cap` (and `+home` when home
  turf is on); the hub page test picks its roles from whoever holds the deeds; the worlds runner no longer resets
  the copy between the World pages and the hub test (the hub test uses the World the page test launched); and
  `test_v4_pages.js` waits for receipts itself (ethers' wait stalled once after a mined claim).

The escrow, setup/relay/play, prize hall and items tracks ran before the gas guard change. They deploy none of the
three contracts it touched, and the gate, PowerLog and PrizeHall bytes did not change.

# Items panel and property 31 on a mainnet copy (2026-12-21)

One change to `play.html`: an Items panel that reads Maria's Z-Machine property 31 for the five power tokens and
checks every item link first (`../zmachine-items/README.md`). Fresh local copies of PulseChain mainnet (anvil fork,
chain 31337, mainnet's 24,576-byte code limit, from block 28,361,626). Nothing was sent to mainnet or testnet.

| Suite | Result |
|---|---|
| `../zmachine-items/rehearse_items.js` (her Z-Machine, unmodified: links, wallet and LAU reads, her inventory, her open doors) | 35 checks, 6 open doors shown, 0 failures |
| `../zmachine-items/test_items_page.js` (the panel in headless Chromium: link, read, a stranger's fake link flagged and put back) | 19 of 19 |
| `../world-fixes/rehearse_land_duel.js`, then `rehearse_power.js`, then `test_power_pages.js` (the play page's duel and power-up flow, rerun to check the new panel broke nothing; outputs in `items/`) | 21 of 21 refusals; 16 of 16 checks and 12 of 12 refusals; 44 of 44 |

# Bundles, loans, charters and the LAU retry on a mainnet copy (2026-12-21)

New contracts (`PowerBundle`, `LoanDesk`), charters added to the Treasury, and one change to `play.html`: "Create my
LAU" now gets past Maria's factory when it reverts with `SigmaAlreadyInstalled` (one `Random()` call on her math
library, then the same check again). Fresh local copies of PulseChain mainnet (anvil fork, chain 31337, blocks
28,360,066 to 28,360,165). Nothing was sent to mainnet or testnet.

| Suite | Result |
|---|---|
| `../economy/rehearse_stock_bundle_loan.js` (what play mints, a PowerBundle, a loan used as a power-up) | 22 of 22 checks, 20 of 20 refusals |
| `../economy/rehearse_treasury.js` (now with charters, section 14) | 42 of 42 checks, 48 of 48 refusals |
| `lau-retry/test_lau_retry.js` (the page's own LAU code in headless Chromium; the stand-in wallet gives the first check Maria's exact error, the rest is real on the copy) | 6 of 6 |

Maria's factory gave `SigmaAlreadyInstalled` for real in both rehearsals (the first new player after the market was
set up) and once in a first run of the page test; one `Random()` got past it every time. The full play page suite
(`../mainnet-rehearsal/test_play_page.js`) was not rerun: it needs the setup and relay steps first.

# Targets, RoomWatch and RoomToken on a mainnet copy (2026-12-20)

New contracts and a new page; nothing existing changed apart from a link from `worlds.html` to `targets.html`.
Fresh local copies of PulseChain mainnet (anvil fork, chain 31337, blocks 28,353,101 to 28,354,343). Nothing was
sent to mainnet or testnet.

| Suite | Result |
|---|---|
| `../worlds/probe_reach.js` (Yuan, reach over 24 rolls each, a builder's room, a GWAT withdraw) | 19 of 19 |
| `../worlds/rehearse_targets.js` | 17 of 17 checks, 16 of 16 wrong moves refused |
| `../worlds/test_targets_page.js` (on the rehearsal's copy) | 36 passed, 0 failed |

Found on the way: every World claim also needs Fornax on the player's LAU (see "Targets" in `../worlds/README.md`).

# Rerun after the World claim gas fix (2026-12-20)

LandDeeds, and the new WorldHub and HubDeeds, now revert with "not enough gas" when a `World.Code` call inside
their `try` runs out of gas, so a low wallet estimate can no longer use up a World claim
(`../worlds/README.md`). play.html also gained the hub mode. Every suite that touches LandDeeds or play.html was
run again on fresh local copies of PulseChain mainnet (anvil fork, chain 31337, blocks 28,352,164 to 28,352,238).
DuelGate, LandRent, PowerLog and PrizeHall compile to the same bytes as before, so their suites were not rerun.
Nothing was sent to mainnet or testnet.

| Suite | Result |
|---|---|
| `../world-fixes/rehearse_land_duel.js` | 20 of 20 wrong moves refused, new: a claim with too little gas reverts, a claim at the wallet's estimate goes through |
| `../world-fixes/test_land_page.js` | 27 passed, 0 failed |
| `../world-fixes/test_land_setup_page.js` | 23 passed, 0 failed (18,778,099 gas; a second market on the same World 1,126,373) |
| `../world-fixes/test_land_extras.js` | 18 passed, 0 failed |
| `../world-fixes/rehearse_land_rent.js` (after the land rehearsal, 20 of 20 refused) | 12 passed, 0 failed; 15 of 15 wrong moves refused |
| `../world-fixes/test_land_rent_pages.js` | 34 passed, 0 failed |
| `../mainnet-rehearsal/test_setup_page.js` | 8 of 8 steps, 8,311,298 gas |
| `../mainnet-rehearsal/test_relay_page.js` | 49 passed, 0 failed |
| `../mainnet-rehearsal/test_play_page.js` | 42 passed, 0 failed |
| `../together/test_together.js` (after land, rent and power rehearsals on the same copy: 20/20, 15/15 and 12/12 refused) | 28 passed, 0 failed |
| `../worlds/rehearse_worlds.js` | 15 of 15 checks, 25 of 25 wrong moves refused |
| `../worlds/test_world_pages.js` | 36 passed, 0 failed |
| `../worlds/test_play_hub.js` | 16 passed, 0 failed |

One run of `test_land_extras.js` failed once at the GWAT card (a read from the forked RPC came back empty) and
passed on a fresh copy; the test now prints the card when that happens. No page showed a script error.

# Retest after the review: gate v3 (2026-12-19)

Everything was reviewed before anything more is added: `../review/README.md` lists each finding and what changed.
The gate became v3 (moves recorded on chain, relay-only posting checked against the moves, fixed rules, stake
tokens listed, per-player refunds, add-ons registered on the gate), and LandDeeds, LandRent, PowerLog and PrizeHall
were fixed as the review asked. Every rehearsal and page test was rewritten for it and run on fresh local copies of
PulseChain mainnet (anvil fork, chain 31337, forked at blocks 28,348,936 to 28,349,083), compiled from one file set.
Nothing was sent to mainnet or testnet. Outputs: `v3/`, `../together/`, `../duel-safety/` and `../gate-v3/`.

| Suite | Result |
|---|---|
| `../gate-v3/test_gate.js` (the gate alone) | 63 passed, 0 failed |
| `../duel-safety/test_escrow_paths.js` | 16 passed, 0 failed: stakes refused until the escrow is given up; every outside call to the escrow's own refund and settle; a late post after a direct refund; a second escrow owner fools the gate's own check but not the play page (6b) |
| `../world-fixes/rehearse_land_duel.js` | 18 of 18 wrong moves refused (H2O was drawn, so the YUE refusal ran) |
| `../world-fixes/test_land_page.js` | 26 passed, 0 failed |
| `../world-fixes/test_land_setup_page.js` | 23 passed, 0 failed (seven steps, 18,744,362 gas; a second market on the same World 1,092,636) |
| `../world-fixes/test_land_extras.js` | 18 passed, 0 failed |
| `../world-fixes/rehearse_land_rent.js` | 12 passed, 0 failed; 16 of 16 wrong moves refused |
| `../world-fixes/test_land_rent_pages.js` | 34 passed, 0 failed |
| `../world-fixes/rehearse_power.js` | 16 passed, 0 failed; 12 of 12 wrong moves refused |
| `../world-fixes/test_power_pages.js` | 44 passed, 0 failed: the desk deploys and registers PowerLog in two steps; one made for another gate is refused; a second registration is refused; the shared rule decides at once when no seal could turn the duel and waits while one could |
| `../mainnet-rehearsal/test_setup_page.js` | 8 of 8 steps, 8,311,298 gas; a move window too long for the refund window refused; nothing left to send after a reload |
| `../mainnet-rehearsal/relay_prep.js` | all steps ok |
| `../mainnet-rehearsal/test_relay_page.js` | 49 passed, 0 failed |
| `../mainnet-rehearsal/test_play_page.js` | 42 passed, 0 failed (a site's `market.json` refuses another gate's link) |
| `../prize-hall/rehearse_prize_hall.js` | 32 passed, 0 failed; 36 of 36 wrong moves refused |
| `../prize-hall/test_arcade_pages.js` | 58 passed, 0 failed: the host registers the hall on the gate and both links carry only the gate; 4 of 8 bot runs won and were awarded, Cat's copy refused; a day-0 duel recorded on day 1; Ann's day-0 claim paid exactly her share |
| `../together/test_together.js` (one market with all four add-ons, after land, rent and power rehearsals on the same copy: 19/19, 17/17 and 12/12 refused) | 28 passed, 0 failed: the desk, given only the gate, finds all four add-ons and gives one link with only the gate; the players' pages show land, rent and power-ups from it; one duel with land at stake and both players sealed, paid as Charge times (1 + boost) says; the holder collects rent; the hall records the duel |

No page showed a script error.

Found while retesting, all fixed before these results (also in `../review/README.md`):

- The land setup page never marked its register step as done.
- The relay desk said "connected" before it had read the gate's add-ons.
- A PowerLog registered from the desk's recovery button was not used until the desk reconnected.
- The arcade page asked for `market.json` when opened from disk.

Test changes, not page or contract bugs: the escrow test now gives each LAU a starter pack (an empty LAU scores 0,
so every duel tied); the power and together tests work out from chain data whether the desk should decide at once
or wait, instead of always expecting it to wait; the power rehearsal seals just over what is free instead of a fixed
25 Fornax.

The arcade page test needed two runs besides the one above. The first stalled inside a wait in the test script
after section D, with nothing left pending on the chain (51 checks had passed); it was stopped and the runner now
gives that test 40 minutes before stopping it. The second passed every check (56) but failed the "no page errors"
check, because the browser logs a 404 when a site has no `market.json` and the arcade page asks for one. The pages
treat a missing file as "no list" on purpose (the play page test covers both cases), so the test now ignores that
one 404. The third run, above, passed everything.

# Retest after power-ups (2026-12-19)

New: `contracts/PowerLog.sol` (ours), the "Power-ups" panel on `relay.html`, and sealing and opening a power-up on
`play.html`; see "Power-ups (PowerLog, ours)" in `../world-fixes/README.md`. Every suite ran again on fresh local
copies of PulseChain mainnet (anvil fork, chain 31337, forked at blocks 28,345,595 to 28,346,274), compiled from one
file set with PowerLog added (DuelGate, LandDeeds and LandRent came out byte for byte the same). The power-up chain
ran on its own copy after a land rehearsal, with no rewinds. Nothing was sent to mainnet or testnet. Outputs:
`power-ups/`, `../duel-safety/` and `../prize-hall/`.

| Suite | Result |
|---|---|
| `../world-fixes/rehearse_land_duel.js` | 10/10 refusals as they should be; 1,200 AFF in, 1,200 AFF accounted for. WAR.Faa drew no H2O this run, so the "more H2O than the YUE holds" refusal had nothing to test |
| `../world-fixes/test_land_page.js` | 21 passed, 0 failed (World took every claim on the first try) |
| `../world-fixes/test_land_setup_page.js` | 19 passed, 0 failed (full setup 18,399,437 gas; second room 747,711) |
| `../world-fixes/test_land_extras.js` | 18 passed, 0 failed |
| `../world-fixes/rehearse_land_rent.js` (on its own copy after a second land rehearsal, which drew H2O: 11/11 refused) | 12 passed, 0 failed; 14 of 14 wrong moves refused; every one of the five tokens adds up (sent in = collected + taken back + still set aside). Ann won both challenge duels on this copy, so the deed never changed hands and the two refusals that need a new holder had nothing to test (the last run, where Ben took the square, refused 16 of 16) |
| `../world-fixes/test_land_rent_pages.js` | 33 passed, 0 failed |
| `../world-fixes/rehearse_power.js` (new, on its own copy after a third land rehearsal, which drew H2O: 11/11 refused) | 16 passed, 0 failed; 9 of 9 wrong moves refused (a player listing a token, a cap over +50%, a seal on someone else's duel, a second seal, an opening with the wrong amount, opening after the result, and more); a seal for more than is free counted for nothing; borrowed tokens and a seal never opened were caught by the relay's rule; the cooldown held the used Fornax for 300 blocks, then let it go; no token moved. Deploy 1,560,228 gas; seal about 96,200; open 172,819 to 175,245 when counted, 133,231 when not, 68,223 for "no power-up" |
| `../world-fixes/test_power_pages.js` (new) | 38 passed, 0 failed: the desk listed tokens by "% a token" and by "% for 1% of supply" (Eris: 992.79 gives +10%), refused a reveal window that does not fit before refunds, raised the cap, was read-only for the relay wallet and deployed a second PowerLog; the play page sealed and opened power-ups for both players (sealing first when a player moved without it), refused amounts over what is free, showed the cooldown and when it ends, and said so when the choice was in another browser; the relay desk waited for the openings, posted with both boosts, and dropped a seal never opened; the shared rule flips a 100 vs 95 duel with +6% and not with +5% |
| `../mainnet-rehearsal/test_setup_page.js` | 8 of 8 steps, 7,142,168 gas; nothing left to send after a reload |
| `../mainnet-rehearsal/relay_prep.js` | all steps ok |
| `../mainnet-rehearsal/test_relay_page.js` | 44 passed, 0 failed |
| `../mainnet-rehearsal/test_play_page.js` | 40 passed, 0 failed |
| `../duel-safety/test_escrow_paths.js` | 11 passed, 0 failed |
| `../prize-hall/rehearse_prize_hall.js` | 31 passed, 0 failed; 34 of 34 wrong moves refused (no tie this time); the farmer's wallets took 58.3% of day 0's prize |
| `../prize-hall/test_arcade_pages.js` | 55 passed, 0 failed (3 of 8 bot runs won; each won run adds a check) |

No page showed a script error.

Things that came up while building power-ups, all fixed before these results:

- **A lapsed duel held up a promise on the relay desk.** The desk gives each duel it can accept one of the relay's
  open promises. A duel from the land rehearsal had both stakes in but was past its refund point, and it still took
  the only free promise, so the next real duel's "Accept" stayed greyed out. A duel that is too late to play no
  longer takes a promise.
- **"+10% for 1% of supply" came out as +9.99%.** The desk turned the percentage into a per-token value by rounding
  down. It now rounds up, and the test checks that 1% of supply gives exactly +10%.
- **One id for two things on the play page.** The "Seal" button and the "sealed" line shared an id. The line is now
  `sealed-<n>`.
- **The test runner waited on the chain copies.** The regression's first run waited for the local copies to time out
  between phases and ran out of time before the last phase. The last phase (prize hall, arcade, power-ups) was run
  again by itself, on copies forked at block 28,346,274, waiting on the tests only.

# Retest after land rent (2026-12-19)

New: `contracts/LandRent.sol` (ours), the "Land rent" panel on `relay.html`, the rent line and "Collect today's rent"
on `play.html`, and the optional rent step on `land-setup.html`; see "Land rent" in `../world-fixes/README.md`.
`scripts/lib.js` can now be pointed at another local copy (`LOCAL_RPC`), so the rent chain ran beside the escrow
test. Every suite ran again on fresh local copies of PulseChain mainnet (anvil fork, chain 31337, forked at blocks
28,345,195 to 28,345,220), compiled from one file set with LandRent added (DuelGate and LandDeeds came out byte for
byte the same). Nothing was sent to mainnet or testnet. Outputs: `land-rent/`, `../duel-safety/` and
`../prize-hall/`.

| Suite | Result |
|---|---|
| `../world-fixes/rehearse_land_duel.js` | 11/11 refusals as they should be (WAR.Faa drew H2O this run, so the "more H2O than the YUE holds" refusal ran too); 1,200 AFF in, 1,200 AFF accounted for |
| `../world-fixes/test_land_page.js` | 23 passed, 0 failed (World refused Cat's claim on one block: the page said so and sent nothing, and the claim went through after Ben's move) |
| `../world-fixes/test_land_setup_page.js` | 19 passed, 0 failed (full setup 18,399,437 gas; second room 747,711) |
| `../world-fixes/test_land_extras.js` | 18 passed, 0 failed |
| `../world-fixes/rehearse_land_rent.js` (new, on its own copy after a second land rehearsal) | 12 passed, 0 failed; 16 of 16 wrong moves refused; every one of the five tokens adds up (sent in = collected + taken back + still set aside) |
| `../world-fixes/test_land_rent_pages.js` (new) | 33 passed, 0 failed: the desk read, set, stocked and took back, refused a take-back of more than the free stock and was read-only for another wallet; the holder collected exactly what was set aside, then the next day at the new rent, then was told the win was too old; the setup page's rent step deployed LandRent for a second market's land and put `&rent=` in the link and `land.json` |
| `../mainnet-rehearsal/test_setup_page.js` | 8 of 8 steps, 7,142,168 gas; nothing left to send after a reload |
| `../mainnet-rehearsal/relay_prep.js` | all steps ok |
| `../mainnet-rehearsal/test_relay_page.js` | 44 passed, 0 failed |
| `../mainnet-rehearsal/test_play_page.js` | 40 passed, 0 failed |
| `../duel-safety/test_escrow_paths.js` | 11 passed, 0 failed |
| `../prize-hall/rehearse_prize_hall.js` | 31 passed, 0 failed; 34 of 34 wrong moves refused (no tie this time, so one check and one refusal fewer than last run); the farmer's wallets took 50% of day 0's prize |
| `../prize-hall/test_arcade_pages.js` | 55 passed, 0 failed (3 of 8 bot runs won; each won run adds a check) |

No page showed a script error.

Three things came up while building land rent, all fixed before these results:

- **Three of the five tokens have the same name on chain.** Fomalhaute, Fornax and Eris all call themselves
  "CHATLOG Shio" (SHIO), so the first rent pages listed "SHIO" three times. The desk and the play page now name the
  five tokens by address.
- **A name clash on the play page.** The card that draws "Ready to play" used the same short name as the rent
  contract, so the rent line read the wrong thing. Renamed.
- **The local copy forgets old blocks after rewinds.** After a few rewinds the copy no longer answered reads more
  than about 1,600 blocks back, and a page that checks an old duel's moves could not load. The rent chain now runs on
  its own copy with no rewinds, as above. This is the test copy, not the pages: the public PulseChain RPC answered reads 500,000 blocks back.

# Retest after the rest of World went on the pages (2026-12-19)

`play.html` got Found a room (GWAT) and Sell back (VITUS for WM, H2O for Call); `relay.html` got the "Land: pay
your landholders" panel (World's `Distribute`). See "The rest of World on the pages" in
`../world-fixes/README.md`. Every suite ran again on fresh local copies of PulseChain mainnet (anvil fork, chain
31337, forked at blocks 28,344,945 to 28,344,965), with the new test added. Nothing was sent to mainnet or
testnet. Outputs: `land-extras/`, `../duel-safety/` and `../prize-hall/`.

| Suite | Result |
|---|---|
| `../world-fixes/rehearse_land_duel.js` | 10/10 refusals as they should be; 1,200 AFF in, 1,200 AFF accounted for. WAR.Faa drew no H2O this run, so the "more H2O than the YUE holds" refusal had nothing to test |
| `../world-fixes/test_land_page.js` | 21 passed, 0 failed (World took every claim on the first try) |
| `../world-fixes/test_land_setup_page.js` | 19 passed, 0 failed (full setup 18,399,437 gas; second room 747,711) |
| `../world-fixes/test_land_extras.js` (new) | 18 passed, 0 failed: Zurich refused for GWAT (547 tokens, needs 777); a 1 VITUS payout gave the two landholders exactly their Buzz (0.0222 VITUS); floor refused; non-owner told; VITUS taken out and sold for WM 1:1; in MrStu a claim, a founded room, the card showing it, and a second one refused |
| `../mainnet-rehearsal/test_setup_page.js` | 8 of 8 steps, 7,142,144 gas; the host no longer controls the escrow; nothing left to send after a reload |
| `../mainnet-rehearsal/relay_prep.js` | all steps ok |
| `../mainnet-rehearsal/test_relay_page.js` | 44 passed, 0 failed |
| `../mainnet-rehearsal/test_play_page.js` | 40 passed, 0 failed |
| `../duel-safety/test_escrow_paths.js` | 11 passed, 0 failed |
| `../prize-hall/rehearse_prize_hall.js` | 32 passed, 0 failed; 35 of 35 wrong moves refused; a tied duel handled (see below); the farmer took 61.5% of day 0's prize |
| `../prize-hall/test_arcade_pages.js` | 56 passed, 0 failed (4 of 8 bot runs won; each won run adds a check) |

No page showed a script error.

Two things came up and were fixed before these results:

- **A tied duel.** On the copy forked at block 28,344,965 the farmer's two wallets, which hold the same starter pack,
  scored exactly the same Charge in a duel, and the arcade rehearsal stopped: it had never met a tie. It now follows
  the relay desk's rule: nothing is posted, and once the refund window is over anyone can send both stakes back (each
  wallet got its 100 AFF back, with no cut). The hall refuses to record the tie. The two wallets then play a new duel. The arcade rehearsal and pages
  above were run again on a copy forked at that same block, and the tie came up again.
- **World refusing claims.** On one copy World refused every land claim in the rehearsal (its META divides by zero on
  some blocks), so nobody held Buzz to be paid. The new test now has two players claim from the play page first, with a
  move in between when World refuses, as a player would.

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
