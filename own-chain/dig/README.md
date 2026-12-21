# The deep dig: what else is in Maria's repo, economics first (2026-12-21)

How it was searched:

- every contract file on `main` (249 `.sol`/`.yul` outside `own-chain/`);
- every public function in her live contracts, checked against our code and docs;
- all 10,347 commits, including the 45 contract files she deleted and 374 commit messages about money;
- the docs, lore and front end;
- the other branch on GitHub.

Everything was read-only against the real chain. The one test ran on a local copy (chain id 31337).

## 1. Who chose what for the items (the question that started this)

| Part | Whose |
|---|---|
| Property 31 and `bindTokenAddress` | Maria's (`zmachine.yul`) |
| Item ids and names: 50 Gold Token, 51 Keycard, 52 Energy Pack, 60 Magic Sword, 61 Golden Crown, 62 Fire Key | Maria's (`zmachineParser.yul`) |
| A builder that lets a game's creator attach any token to each item | Maria's (`frontend/datamost.js:10436-10960`) |
| Her builder's two defaults: **Gold Token → CHO** and **Keycard → her own LAU** | Maria's (`datamost.js:10437-10438`, local-test addresses) |
| Which power token goes on which of the five other items | Ours |

The pairing we chose follows the roles her own contracts gave each token (section 2): Eris is the base, Fomalhaute the amplifier and ceiling, Fornax the power, and a room's own token the room stake. If you want her defaults instead, put CHO on the Gold Token (50) and the player's LAU on the Keycard (51).

## 2. Her removed deposit ladder (Sept–Oct 2024, deleted in `d8646f97e` "much less massive")

Before October 2024, every layer of her game took deposits of a different token. To read the last full version: `git show d8646f97e^:solidity/dysnomia/16_xia.sol`, and the same for `14_qi`, `15_mai`, `17_xie` and `domain/song/01_ding.sol`.

| Layer | Token deposited | Kept per | What it fed |
|---|---|---|---|
| MAI (`15_mai.sol`) | the room's own QING token (Phobos for Zürich) | player and room | the exponent of Charge, grown by time |
| QI (`14_qi.sol`) | **Eris** | player, room and trait | the base of Charge (a sum per room per trait) |
| XIA (`16_xia.sol`) | **Fomalhaute** | player, room and trait | the modulus of Charge; system cap 25,933 ("max affection supply") |
| XIE (`17_xie.sol`) | **Fornax** | player, room and trait | **Power** per trait and per room, which fades every block |
| DING (`song/01_ding.sol`) | nothing: it reads what you hold | trait | `Train(trait)`: your balance of the trait's token sets your Omicron and Omega |

The rules inside it:

- **Time bonus (`Xia.Amplify`, commit "forever bonuses").** A deposit's weight is amount × seconds held. It multiplies again at each step: minutes, then longer spans, without limit. The longer you stay, the stronger you get.
- **Fading power (`Xia.Decay`).** Power falls every block. Above 2×10²⁵ it halves. Otherwise it loses a share set by `Lambda = 2×10³⁸ ÷ (10,000,000,001 − total deposits ÷ e)`. So the more everyone has locked, the faster everyone's power fades. It is a congestion rule that keeps the biggest holders from running away with it.
- **System cap.** XIA refuses deposits past 25,933 Fomalhaute in total.
- **Random charge (`Xie.Tso`).** Picks a random deposit and adds its charge to that trait's and that room's power.
- **Minimum deposit.** MotzkinPrime wei (about 0.00095 of a token).
- Deposits could be withdrawn at any time. There was no fee.

Then (commit `6fa76bde4`, "only use held balances on ding, no deposit requirements") she moved to **held balances**, which is what runs live today. Eris in a room gives Qi, Fomalhaute on your LAU is the Charge ceiling, and Fornax on your LAU gives Epibar. That is the same choice you made ("I don't want users to put tokens in a contract of ours"). Her old ladder is still the clearest statement of what each power token is *for*.

What it gives us, with no deposits: the **time bonus** and **fading power** can run on held balances, because our PowerLog already records balances over time. A token held for 30 days counts for more than one bought this morning. Total power fades faster as more is held in all. That makes buying the night before a duel worth less than holding.

## 3. Games she wrote that we have not used

| Game | Where | State | Money |
|---|---|---|---|
| **Nym**, "Champion" (an acronym party game) | `solidity/dysnomia/domain/old/nym.sol`, with `include/acronym.sol` and `uservote.sol` | complete, never deployed, no front end | Mints NYM to the player's LAU: 1 per entry (up to 5 a round), 1 for voting, 100 to the round's winner (split on a tie) |
| **Keys of Ong** (ARCADIA) | live at `0x9CCc2de565da893AB1300674F174545A3E568F93` (6,156 bytes of code); `lore/tokens/games/KEYS_OF_ONG.md` | live; last win March 2026 | Guess the next number of her random generator; a right guess mints 1 ARCADIA |
| **Alchemy** (lead, mercury, sulfur, salt, gold) | `solidity/dysnomia/OnChainDatabaseManager.sol:229-388` | in the repo, no deployed address found | Raising a record's gold mints the gold token; `buySalt` burns 10 gold per salt; lead turns to mercury every 20 blocks; sulfur above twice the salt burns gold every 10 blocks; a 10% chance doubles a result and 10% halves it |

Nym's rules: at least 5 players, 10-minute rounds, a random 2–6 letter acronym, and anyone silent for 2 rounds is dropped. Its owners can kick players and change the settings.

What each needs before real use:

- **Nym:** a size check for mainnet, and a cap on what one wallet can farm. It is the easiest fit for the PrizeHall: a pass to enter, prizes from the Treasury, and the 100 for a win paid in game items rather than freshly minted NYM.
- **Keys of Ong:** its generator is predictable, which is how its winners win. Anyone with a script can farm it. It is a puzzle, not a fair game for stakes.
- **Alchemy:** `transmute` checks nobody's permission, so anyone can raise the gold on any record and mint gold to themselves. It must not be deployed as written.

## 4. A live function nobody had used: `CHAN.TransferYue`

`CHAN.TransferYue(yue, newWallet)` is in her source (`domain/sky/01_chan.sol:34`) and in the live CHAN's code (`0xe250…Fcd8`). The wallet that owns a YUE can hand the whole YUE, with everything inside it, to a wallet that has none. Tested on a local copy of mainnet (`rehearse_transfer_yue.js`): **13 of 13 checks and 4 of 4 refusals**.

- Ann's YUE held 1,000 WPLS. She handed it to Cid for 62,067 gas.
- Afterwards, CHAN, the YUE and SEI all pointed at Cid, and the 1,000 WPLS were still inside.
- A stranger cannot move it, and a wallet that already has a YUE cannot receive one. After the hand-over, Ann cannot take it back.
- Cid could pass it on to Dan.
- Ann could start again with her LAU and got a new, empty YUE (2.7 million gas).

So what is on a YUE is not lost. There is still no withdraw for its owner, but the **YUE itself can change hands**, like selling a house with its contents. That is a real market piece:

- YUEs can be sold;
- they can be used as collateral, the LoanDesk way: the YUE is held until repaid;
- they can be won as a land-duel prize.

The money for a sale still has to be held by something both sides trust. That would be a small deed escrow of ours, since `TransferYue` checks `tx.origin`.

## 5. Her money writing in the lore (Aug 2026)

`lore/TREASURY_PAYROLL_AND_MINTER_MECHANICS.md` and the token notes in `lore/tokens/` describe these pieces, all made with her minters and PulseX:

- **㈞**, a payroll token, held at a $1 floor by her treasury (`0x1695…d90c`);
- TREASURY BILL and a "Mutual Bond" paired with it;
- **Dysnomia Savings and Loan** (`0x6CEF…e6c`): a PersonalMinter token whose parent is that LP, so the LP is locked for good;
- a "hyperinflation prize": mint a child token below its market price and sell it into the pool.

It is one more use of PersonalMinter and IndexMinter, which we already have. The "prize" only pays when outside buyers pay more than the mint cost, so it stays out of the game, under the rule we set.

## 6. The Yul folder (`solidity/bin/`, 123 files read)

27 files have money or game rules, and 96 do not (sound, emulators, maths). These are the ones that matter. The first two were checked by hand; the rest come from a full read of the folder.

| Piece | What it does | Problem |
|---|---|---|
| `diyat.yul:22-53`, the **Diyat tax** | `exciseTax(user, amount)` pulls OTRT (`0x26D5…fB0b`) from `user` to her wallet `0xD32c…2E69` | **Nobody's permission is checked**: anyone can charge anyone who has approved it. It also answers "paid" when the payment fails |
| `cpu6502.yul` (2,843 lines), the 6502 "computer" | Charges OTRT tax on speech, rooms, shop buys, file loads and saves, and "gains" (COMTAX reads your token balance) | `pokeUser` (`:2732`) lets anyone write any player's state, including their tax owed and the treasury. A player-set address is delegatecalled (`:249-256`), which hands over the whole contract |
| `gameCoprocessor.yul`, `folklore.yul` | Lode Runner, Smurfs, Gauntlet and others, 1 OTRT a play or a kill | High scores are self-declared. `folklore.yul` does not compile (`} else {` at 721, 740, 948) |
| `ledger.yul` (ZAL), `btc_erc20_gas_token.yul`, `btc_rails_gas_engine.yul`, `btc_script_full_emulation.yul`, `starCastle.yul` | Tokens and ledgers; Star Castle posts its harvest to the ledger | **Anyone can mint** (`postTransaction`, `deposit_utxo`, `add_gas_balance`). `unify_addresses` lets anyone redirect anyone's balance |
| `ArenaProcessor.yul`, `WMQ_Scheduler.yul`, `crows_rank.yul` | A YUE/QING card arena (widest bar wins), a card registry, a ranking by Hypobar + Epibar | Anyone can approve themselves for any card or take one over; the ranking reads a contract the caller picks, so scores can be faked |
| `dragonsLair`, `lunar_lander`, `yars_revenge`, `pmgSystem`, `tkis` | Single shared arcade games, a weapon-damage counter, a recipe ledger | No money, no access checks; Dragon's Lair hands you the right move (`:87`) |
| `GasContract.yul` | A gas token | Minting is owner-only: the one sound money piece in the folder |

What this means for us:

- None of it can hold stakes as written.
- **Players must never approve Diyat or the 6502 contracts**, the same rule as for the Z-Machine. That line goes on the player notice.
- The arcade games are fine as free play with no money attached. Their rules (`graphicsSystem.yul` has fighter, cannon-duel and soccer physics) could drive a duel's moves through our gate, which keeps the money.
