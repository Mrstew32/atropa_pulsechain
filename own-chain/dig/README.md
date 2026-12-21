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

## 7. The front end and scripts (`frontend/`, `scripts/`, `Wallet/`): 74 money features

Most of them are simulations in the browser. These touch real money, and we must not copy them:

| What | Where | Checked |
|---|---|---|
| Gauntlet asks players for an **unlimited approval of OTRT** to a "Diyat" spender | `frontend/gauntlet.html:1527, 1637-1639` | OTRT `0x26D5…fB0b` is live (12,322 bytes). The spender `0xa082…ee09` **has no code on mainnet**. Approving it gives open-ended rights to whoever later controls that address. Combined with section 6, never |
| Her dev server hands out private keys and config to any caller (`/api/vanity-keys`, `/api/config`, `/api/save-keys`); `/api/write-file` lets anyone overwrite files, including the addresses payments go to | `scripts/server.js:327-340, 504-547, 840-905`, with `Access-Control-Allow-Origin: *` (`:205`) | Read in the code. Her server must never face players; our pages do not use it |
| A "vanity key storefront" sells private keys through the CABS escrow | `frontend/ledger.html:276-285, 1251-1314` | Every key it sells is also served free by the route above |
| Oregon Trail OTRT rewards and the Star Castle harvest are counted in the browser and then written to chain | `datamost.js:9764-9785`; `star_castle.html:375-425` | They can be faked by anyone |
| `CHOA.Chat` pays up to 1 CHOA to your YUE per chat | `domain/sky/02_choa.sol:42-52` | Live CHOA `0x0f5a…6197` holds **0** of its own stock, so it pays nothing now |

Game designs in her pages worth borrowing. All run off chain in her code, so the rules are hers and the money would be ours:

- **A crafting shop** (`star_castle.html:691-741`). Arcade play drops lead, mercury and sulfur. Recipes: Shield = 5 lead + 5 sulfur; Speed ×1.65 = 5 mercury + 5 lead; Mines = 5 sulfur + 5 mercury. With the alchemy rules in section 3, this makes a full loop: arcade play drops ingredients, and ingredients craft power-ups for duels.
- **Lemonade Stand demand** (`datamost.js:5454-5531`). Glasses sold = max(0, 30 − price in cents ÷ 2), times the weather: hot 1.5, cloudy 0.8, rain 0.2. It is a ready price-and-demand rule for any shop a builder runs.
- **Oregon Trail supplies** (`datamost.js:1331-1347, 5359-5432`). Wagons, oxen, axles, tongues, wheels and clothing. A wheel breaks 20% of the time and uses up a spare. It is wear and tear: a sink for items.
- **Validator stakes and slashing** (`datamost_diagnostics.js:1881-1990, 10273-10552`). Stake 32, lose 8 for a forged signature, and lose 4 stake and 10 reputation for a wrong vote. At zero you are jailed. This is the **judge and witness** game you asked about earlier: witnesses put up a bond and lose it for a false report.
- **A prediction market** (`yi_keyboard_demo.html:1632-1664`). 1,000 credits, 100 a bet, 200 for a win. It resets you to 500 when you are broke, so as written it prints money.
- **A shop with stock** (`protecto.html:407-435`): prices in OTRT and a stock count per item.

The NoNukes onboarding page (`nonukes_dashboard/app.js:506-509`) and several pages point at addresses with no code on mainnet: SEI `0xfDFB…c46A`, CHOA `0xe4BD…8F61`, and CABS `0x74ef…4865`. They are from her local and test chains.

## 8. The docs and lore (96 findings, 53 backed by code)

Most of it is about her C simulations (Saat, the Hogan bank, tax-rule checkers) or ideas with no code. These matter to us:

- **Her duel design is ours.** In `lore/cabs_tcg_interactions.md:30-37`, both players stake into the CABS escrow, the Z-Machine judges, the winner takes the stakes, and a **10% fee goes to the treasury**. That is the 100 + 100 → 180 / 20 flow we built, in her own words.
- **She meant LAU and YUE to trade separately** (`lore/lore_speculation.md:32-34`): keep the LAU and lease or hand over the YUE. `CHAN.TransferYue` (section 4) is the live way to do it.
- The CABS fee goes to whoever sends the settle transaction (`CABSMarketMachine.sol:140`), confirmed again in her own `lore/cabs_security_recommendations.md:9-29`. Our setup already has the relay settle.
- `RandomGenerator.sol:35-41` sends `tx.gasprice × 50,000` wei to her wallet from the contract's own balance on each call. The caller pays nothing extra, but the contract drains itself.
- Her tax docs give three different COMTAX rules (`msd_tax_and_security_analysis.md`, `coprocessor_designs_analysis.md`, `yul_accounting_and_matrix_coprocessors.md`), and none matches `cpu6502.yul`. Several fees in the docs have no code at all.
- The ㈞ treasury share is 87.83% in its own note but 0% in `lore/tokens/README.md:14`.
- The 410 token files in `domain/data/` hold art and names only, with no economic fields.

## 9. Checking an outside report on World (pasted in on 2026-12-21)

| Claim | What the chain and her code show |
|---|---|
| Fork1 21,582 bytes and 79 functions; Fork2 18,202 and 59 | **Wrong unit.** Those are hex characters. Fork1 "Entropy World" `0xa2F3…aA9e` is **10,790 bytes** and Fork2 "Dysnomia World" `0xC6DC…9704` is **9,100**. Their dispatchers list 34 and 32 functions |
| Fork2 dropped `Creator()` (`18bee97e`) and four others | **No.** Neither has `Creator()`. Fork1 has two that Fork2 lacks: `Gwat()` and one unnamed (`1e6a79f6`). Both keep the same game: `Code`, `Bun`, `Buzz`, `Tail`, `Distribute`, `Whitelist`, `Purchase`, `Redeem` |
| Both forks moved `new VITUS` into an `Init()` | **No.** Neither has `Init` or `Genesis`. Each VITUS (`0x3551…296d`, `0x5f9a…1241`) was created by its World. |
| Who deployed them | Not in the report. Fork1 is from Clad's wallet `0x1fbe…7E89`; Fork2 is from `0xEbE9…0980` |
| `Distribute` pays `credit % share`, lowers the land credit, and is paid from the caller's own tokens | **Right** (`world.sol:65-87`) |
| `Code` mints VITUS to the YUE | **Right**: to the YUE contract (`world.sol:108`), not to a wallet |
| The cover charge guards `Join` and `Chat` but not `Su` | **Right, and new to us.** `CHEON.Su(room)` (`domain/tang/02_cheon.sol:26-40`) checks nothing about the room. Anyone can pump any room's Hypobar without paying its door. A door charge protects the chat, not the pump |
| `CHAN.TransferYue` is one of the ways value leaves | **Right**, matching section 4 |
| "Front-run or sybil the farming" | Out: it takes from the other players, against our rules |
| Liquidity, active wallet counts, how fast backing drains, the `0x98dB…` and `0xB900…` contracts | Not checked here: partial addresses, or figures from earlier scans |

## 10. The DaiHard reward contract you sent (re-read 2026-12-21)

It is two contracts in one paste. The line numbers refer to the paste.

- **The token.** It takes a fixed **10% fee** on every buy, sell and transfer between wallets that are not excluded (`getFees()` returns 10 and cannot be changed, `:775`). The fees pile up in the token and are sold for PLS on sells, between 0.0001% and 0.5% of supply at a time. Then `taxSplit` (100% by default) goes to the distributor, and the rest to a tax collector.
- **The distributor.** It turns incoming PLS into the reward token on the PulseX router we already use (`0x165C…52d9`). It pays every holder in proportion to their balance, using a running "rewards per share" (×10³⁶). Payouts run by themselves on transfers, up to 800,000 gas each time, at most once every 30 seconds per holder; `claim()` takes them by hand. Anyone can add rewards with `manualDeposit`.
- **What its owner can do:**
  - freeze any wallet so it can only send to the owner (`transferProtection`, `:963`), until `disableProtection` is called;
  - move every undistributed reward to any address they name (`setDistributor(x, true)` → `migrate`);
  - take unclaimed rewards (`extractUnclaimed`) and stray PLS;
  - cut any holder out of rewards (`setDividendExempt`);
  - keep trading shut until `launch()`.

Can it help?

- **The token as written: no.** Its rewards come from trading volume, so holders are paid by whoever buys after them. That is the outside-buyers model we ruled out. The owner's freeze and move-everything powers would also have to be disclosed to players.
- **The distributor's maths: yes.** It is the cheapest honest way to pay a stream of rewards to many holders by share, with no locking. It answers our open RewardPool question if it is fed from money that already comes in (the Treasury's part of the duel 10%, pass fees, land rent), not from a trade tax.
- **The one rule it needs:** it updates shares on its own token's transfers. That only works for a token we control. Hook it onto Fornax or Eris and the same tokens could be counted in two wallets. **PWR5 (our PowerBundle) is the right share token:** shares update on every PWR5 transfer, exactly as in DaiHard, and every PWR5 is fully backed by the five power tokens. Chartered-pool LPs are already paid by the Treasury's charters (section 11 of `economy/ECONOMY.md`).
- **What changes from DaiHard:**
  - no trade tax;
  - no owner freeze, move-all or exempt;
  - rewards are paid in what comes in (AFF), with no swap;
  - optionally, a time weight from Maria's removed ladder (section 2), so PWR5 held longer earns more.
