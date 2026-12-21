# Review: every finding and what was done about it

Two independent read-only reviews were run on 2026-12-19, before any of this goes near real stakes:

- **Contracts**: DuelGate, LandDeeds, LandRent and PowerLog (ours). 9 findings and 5 notes.
- **Pages**: `mainnet-setup/` (relay desk, player page, shared reading code). 12 findings and 3 notes.

Every finding is listed below with what was done about it and the test that shows it. Gate v3 (`../contracts/DuelGate.sol`)
came out of this review: moves now go through the gate and are recorded on chain, a market's rules are fixed in its gate,
and add-ons are registered on the gate. All tests were then rerun on fresh local copies of mainnet; see
`../retest/README.md`.

Verdicts:

- **Fixed**: the problem is gone, and a test shows it.
- **Reduced**: the main path is closed and a smaller risk remains, written down here.
- **Open**: not fixed; it is a known limit and listed under "Still open" at the end.

## Contracts

| # | Finding | Verdict | What changed | Shown by |
|---|---|---|---|---|
| C1 | HIGH. Any token could be a stake. Its code then ran inside the relay's and the creator's transactions, and the market token trusts `tx.origin`, so a hostile token could raise its own level, forge a promise or demote the relay. | Fixed | The gate takes stakes only in the 1 to 4 tokens fixed when it is built (`stakeTokens`). Accept and post need level 5 exactly, so the creator wallet (255) never accepts or posts. Players must be level 1 to 4. | `gate-v3/test_gate.js` (a token not on the list is refused; the creator cannot post) |
| C2 | MEDIUM-HIGH. The opponent's deed could be put on a duel just before they matched it. | Fixed | LandDeeds v2: a square nobody holds can be put on only by the player who started the duel. A held square can be put on only by its holder, and only if they are in that duel. Either way, only before the match. The play page reads the duel again right before a match and stops if it changed. | `world-fixes/rehearse_land_duel.js` sections 4 and 5; `world-fixes/test_land_page.js` sections C and D |
| C3 | MEDIUM. Nothing on chain showed the host had given up control of the escrow. | Reduced | `stake` is refused until the escrow points at the gate and the market creator is no longer an owner (`escrowTied`). The gate cannot list the escrow's other owners. The pages do that: they read every `OwnershipUpdate` event of the escrow and refuse a market where anyone still owns it. | `duel-safety/test_escrow_paths.js` sections 0, 6 and 6b |
| C4 | MEDIUM. A refund was all-or-nothing, and opened later than the pages said. | Fixed | Each stake comes back on its own, as soon as its own escrow lock ends. One failing transfer no longer blocks the other player. The pages show each player's own time. | `gate-v3/test_gate.js`; `duel-safety/test_escrow_paths.js` sections 3 to 5 |
| C5 | LOW-MEDIUM. Duel ids can be squatted or front-run. | Open (accepted) | Kept as it is. Squatting now costs a real stake in one of the market's own tokens, and the squatter only gets it back after the refund window. The page moves on to the next free id. | none |
| C6 | LOW. The relay and the creator could play, and the host's second wallet could post its own win. | Fixed | Stake and join need level 1 to 4. Post refuses any sender or `tx.origin` that is a player in the duel. The gate checks the result against the recorded moves (C9 / P2). | `gate-v3/test_gate.js` |
| C7 | LOW. One bad rent token could lock LandRent for good. | Fixed | `free()` cannot underflow. Each payment and withdrawal is tried on its own (`_trySend`), and a failure is logged (`RentFailed`) instead of stopping the rest. `MAX_TOKENS` stays 8 (the five game tokens fit). | `world-fixes/rehearse_land_rent.js` |
| C8 | LOW. The land rules could be dodged: a holder could lose the square to their own second wallet in a parallel duel; void claims counted as land wins for rent; junk self-duels refreshed rent days. | Reduced | A square can be on only one unfinished duel at a time (`activeDuel`). A void land claim gets its own status (3), and rent does not count it. Anyone can settle a finished land duel (`resolve`). Junk tokens are gone (C1). A holder can still refresh their rent days by dueling a friend, but each such duel costs the 10% cut. | `world-fixes/rehearse_land_duel.js` sections 5 and 5b; `world-fixes/rehearse_land_rent.js` |
| C9 | LOW. Thin timing guards: the refund window had no bounds, `post` had no deadline, and raising the reveal window after accept could push a post past the refund time. | Fixed | Refund window 100 to 100,000 blocks; move window at least 10, and at least 40 blocks shorter than the refund window. `playBlocks()` (move window + 40 + the power-up reveal window) must fit before a join or an accept. PowerLog refuses settings that would not fit. The relay uses the power-up rules as they were at the accept block. | `gate-v3/test_gate.js`; `mainnet-rehearsal/test_setup_page.js` (the page refuses a window that does not fit) |

Notes from the contract review:

- **The 20 cut goes to the relay wallet** (`tx.origin` of the post), not the market owner. The desk has a "Send the cut"
  button. Whether it was sent is remembered only in that browser. *Kept; it is how Maria's escrow pays its fee.*
- **`claim` needs `tx.origin == winner`**, so a smart-contract wallet that wins land cannot claim it. *Kept; players
  use ordinary wallets. Void land is returned without a claim.*
- **The `MAX_COOLDOWN` comment assumed 12-second blocks.** *Fixed:* the comment now says about 23 days of 10-second
  blocks.
- **Post forwards the raw result to the mailbox.** *Fixed:* the result must start with `{"` (a JSON object), so it
  cannot call any function on the token.
- **A player who opens their seal second can see the first boost and choose not to open.** That only saves their own
  cooldown. *Kept.*

Checked and found sound: the payout math (180 / 20 exactly), the escrow releasing only during the relay's own post and
only for that duel's two trades, the reentrancy locks, the three contracts reading `duels()` the same way, LandRent's
set-aside bookkeeping, PowerLog arithmetic.

## Pages

| # | Finding | Verdict | What changed | Shown by |
|---|---|---|---|---|
| P1 | CRITICAL. One failed RPC read could drop a move, and the desk would then post the wrong winner. | Fixed | Pages no longer hunt for moves in a wallet's history. A move is `gate.move(duel)`: the gate calls the dev's `CHEON.Su` in the market's room and records the block and the Charge on chain. The pages read `gate.moves(duel, player)`. | `mainnet-rehearsal/test_relay_page.js` section B |
| P2 | HIGH. A losing player could always force a refund: an extra transaction in the same block, emptying the YUE, or a flaky read. | Fixed | The Charge is recorded at the moment of the move. Nothing later changes it, and the gate checks the result against it: the winner must have moved and have the higher Charge. With power-ups registered, the winner's Charge must be high enough to win with at most +50%. | `mainnet-rehearsal/test_relay_page.js` section E (a balance change in the same block no longer matters) |
| P3 | HIGH. A link sent by the opponent changed the rules the victim's page applied (room, move window, power-ups). | Fixed | Room, move window, refund window and stake tokens are fixed in the gate when it is built. Power-ups, land, rent and the prize hall are add-ons registered on the gate, once each, for good. Links carry only `?gate=`. | `mainnet-rehearsal/test_setup_page.js`; `mainnet-rehearsal/test_play_page.js`; `together/test_together.js` section B |
| P4 | HIGH. A crafted `?gate=` (or `?hall=`) link on the host's real domain could get players to approve tokens to a hostile contract. | Reduced | The host can put a `market.json` next to the pages, listing the site's gates. The play page and the arcade page then refuse a link to any other gate. The pages also refuse an old gate, an escrow not tied to the gate, and an escrow that still has an owner. Approvals are always for the exact stake. A site without `market.json` still trusts whatever gate the link names. | `mainnet-rehearsal/test_play_page.js` (market.json section); `duel-safety/test_escrow_paths.js` section 6b |
| P5 | MEDIUM. Link parameters overrode the relay desk's saved contracts (`&power=`, `&rent=`, `&land=`). | Fixed | The desk reads every add-on from the gate and takes none from the link. | `world-fixes/test_power_pages.js`; `world-fixes/test_land_rent_pages.js` |
| P6 | MEDIUM. Land could be put on a duel between the opponent loading the page and matching. | Fixed | Contract rule as in C2, and the page reads the duel again right before the match. | `world-fixes/test_land_page.js` section D |
| P7 | MEDIUM. Each duel's rules lived only in the relay's browser storage and could be wiped. | Fixed | The rules are on chain (P3). A rescan resets only the scan position, never the record of cuts sent. | `mainnet-rehearsal/test_relay_page.js` (reload) |
| P8 | LOW-MEDIUM. Countdowns and buttons ran 3 blocks behind. | Fixed | Countdowns and button cut-offs use the newest block. The gate itself refuses a late move or opening. | `mainnet-rehearsal/test_relay_page.js` section C |
| P9 | LOW. The loser could stall by never opening a seal. | Fixed | The desk decides as soon as no opening could change the winner: an unopened seal counts as anything up to the cap. A seal opened late is refused by PowerLog and not counted. | `world-fixes/test_power_pages.js` sections B and C; `world-fixes/rehearse_power.js` |
| P10 | LOW. One `Su` counted as the move in every duel that player had open. | Fixed | Each move is for one duel (`gate.move(duel)`). | `gate-v3/test_gate.js` |
| P11 | LOW. Sealing again overwrote the stored salt. | Fixed | Sealed choices are stored by their hash, before the seal is sent, so a second try never replaces the first. | code change in `play.html`; no test sends two seals for one duel yet |
| P12 | LOW. The relay accepted duels in any token. | Fixed | Same as C1: the gate's token list. | `gate-v3/test_gate.js` |

Notes from the pages review:

- **The pages showed refunds opening at the first stake plus the refund window.** *Fixed* with per-player refunds (C4).
- **The relay waits for 3 blocks, which is not finality.** *Kept*: blocks on PulseChain are final in practice well
  before a duel's refund time. Revisit if a deep reorganization is ever seen.
- Checked and found sound: chain and link text always go in as plain text; there are no unlimited approvals; no keys
  are stored; on mainnet the RPC cannot come from the link; a wrong chain is refused; both pages decide with the same
  code.

## Found while retesting (after the reviews)

| Finding | What changed | Shown by |
|---|---|---|
| The land setup page never marked "Register LandDeeds on your gate" as done, so the step stayed open after it went through. | The step now records itself as done. | `world-fixes/test_land_setup_page.js` |
| The relay desk said "connected" before it had read the gate's add-ons, so a quick click could read an empty panel. | The desk says "connected" only after everything is read. | `world-fixes/test_land_rent_pages.js` section A |
| A power-up contract registered from the desk's recovery button was not used for decisions until the desk was reconnected. | Registering it loads it at once; the market facts line updates too. | `world-fixes/test_power_pages.js` section F |
| The arcade page asked for `market.json` even when opened from disk. | It skips the check there, as the play page does. | `prize-hall/test_arcade_pages.js` |
| The gate's own "escrow tied" check only asks about the market creator. A host could add a second owner before renouncing. | The pages already list every owner from the escrow's events and refuse such a market. The test now shows the gate alone is fooled and the page is not. | `duel-safety/test_escrow_paths.js` section 6b |

## Still open

1. **The second mover sees the first mover's Charge.** *Mostly closed by gate v4* (`../gate-v4/README.md`). The
   loadout is locked when the relay accepts: each Charge counts at most the Fomalhaute on that LAU then. Power-up
   seals also close at acceptance. Still open: the second player can decide whether to move at all, and the dev's
   public `CHO.React` lets anyone reroll their Entropy before moving (her live code). The cap limits what a reroll
   can gain.
2. **The host can shorten the power-up reveal window in the middle of a duel.** PowerLog uses the current value; the
   relay uses the value from the accept block. The relay therefore never counts a late opening. A player who opens
   at the very end might still be refused by PowerLog.
3. **Duel ids can be squatted** (C5), at the cost of a real stake.
4. **A site without `market.json`** still trusts whichever gate a link names (P4). Put `market.json` online.
5. **The relay is still trusted to post.** It can no longer post a winner who did not move or had the lower Charge.
   It can still choose not to post, and then both players get their stakes back after the refund window.
6. **An optional `yue != 0` check suggested for World fix 7** (VITUS and H2O leaving a YUE) was not added.
7. **Not audited.** Everything here is ours, new and tested only on local copies of mainnet with stand-in wallets.
   Keep stakes small, and get an outside audit before real money.
