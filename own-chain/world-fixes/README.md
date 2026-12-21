# World, WAR and GWAT: Maria's code plus seven numbered fixes, and land you win in a duel

Maria's World layer (`WORLD`, `VITUS`, `WAR`, `H2O`, `GWAT`) is in this repository, but it has never been on
PulseChain mainnet. As written, it cannot be deployed there. This folder holds copies of her five files with
the fewest changes needed to make it run on mainnet. Every other line is hers. Everything these contracts call
is her own code that is already live on mainnet: CHEON, META, MAP, SEI, CHAN, CHO and XIAO.

**Status:** rehearsed on a local copy of mainnet (anvil fork, chain id 31337). Nothing has been sent to mainnet.

## The fixes

The full diff against her files is in [`fixes.diff`](fixes.diff); each changed line is marked `FIX n`.

| # | File | What is wrong in hers | Our change |
|---|---|---|---|
| 1 | `world.sol` | The constructor builds VITUS, and VITUS calls back into World before World has code. The deploy reverts on any chain | VITUS is built in a one-time `Genesis()` call, made by World's owner right after deploy |
| 2 | `world.sol` | `_cauda` is read by `Tail` and `Distribute` but never written, so both always find nobody. That also leaves WAR and GWAT dead | `Code` records each latitude a room is claimed at (one new mapping so a latitude is listed once) |
| 3 | `vitus.sol`, `04_war.sol`, `h2o.sol` | Each constructor runs `Chan().addOwner(this)`, which only a CHAN owner (Maria's side) can run | Line commented out. Clad's mainnet VITUS is not a CHAN owner either, so he had to drop it too |
| 4 | `04_war.sol` | Same as #1: WAR builds H2O, which calls back into WAR before WAR has code | H2O is built in a one-time `Genesis()` call |
| 5 | `04_war.sol` | `_taan` is read by `Faa` but never written, so a spot could be farmed for H2O without limit | `Faa` records the Waat it paid on; a later call pays only if it beats that |
| 6 | `07_gwat.sol` | `Gwat` runs `Cho().addOwner(newRoom)`, which only a CHO owner (Maria's side) can run | Line commented out. A room never needs it: every CHO call a room makes is open to anyone |
| 7 | `vitus.sol`, `h2o.sol` | VITUS and H2O are minted into the player's YUE and can never leave it. `VITUS.Withdraw` goes through `CHAN.YueWithdraw`, which only Maria's contracts may call, and YUE's own check looks for `Mint(address, uint256)` with a space, so it refuses every token. H2O has no `Withdraw` at all | Each token moves the player's balance out of their own YUE on its own ledger. The YUE is found from the sending wallet, and the call must come straight from that wallet, so nobody can reach anyone else's YUE |

Fix 3 is the same line in three files and fix 7 is in two, so the diff touches 10 places for 7 fixes.

Fix 7 only helps VITUS and H2O, because they are our deployments. Tokens of hers that already sit in a YUE (qZu and
the rest) stay stuck: only CHAN can ask a YUE to release them, CHAN only obeys Maria's contracts, and the YUE's
spelling check refuses them anyway.

## How to rebuild and rehearse

```bash
# 1. build hers and ours with her own settings (solidity/compile_linux.sh: solc 0.8.21, optimizer 200 runs, shanghai)
own-chain/world-fixes/build.sh /path/to/solc-0.8.21 /tmp/worldbuild
# 2. a local copy of mainnet
anvil --fork-url https://rpc.pulsechain.com --chain-id 31337 --port 8545
# 3. the rehearsal (refuses to run unless the chain id is 31337)
node own-chain/world-fixes/rehearse_world.js /tmp/worldbuild
```

Her originals, rebuilt this way, come out at exactly the sizes of her own build files in `Wallet/bin/Contracts`
(WORLD 20,777, WAR 18,204, GWAT 26,509, VITUS 9,490 and H2O 9,307 bytes of initcode), so the settings match hers.
All of ours fit under the 24,576-byte limit; GWAT is the closest at 23,924 bytes of runtime code.

## What the rehearsal showed

Full output: [`rehearse_world.out.txt`](rehearse_world.out.txt). Fork of mainnet block 28,340,905.

1. **Hers, as written.** Deploying her WORLD reverts (the VITUS build inside it fails). `CHAN.addOwner` and
   `CHO.addOwner` from the host wallet revert with `OwnableUnauthorizedAccount`.
2. **Ours deploys.** WORLD → `Genesis()` (VITUS) → WAR → `Genesis()` (H2O) → GWAT, all from the host wallet. A
   second `Genesis()` is refused, and so is `Genesis()` from a stranger.
3. **Two new players** (anvil test accounts) make a LAU, set a username and run `SEI.Start`. The host gives each
   a starter pack in their LAU.
4. **Land (World.Code)** in the Zürich room and in the MrStu room. Both players claim each room's own square. The
   square's Bun grows, each gets Buzz (Zürich 11,112,006,825,558,016; MrStu 3,274,345,789,399,515,136) and VITUS
   (80 each after two claims apiece), and `Tail(room, 1)` and `Tail(room, 2)` now return the two claimers (fix 2). A
   claim outside the room's reach is refused (`OutOfRange`).
5. **WAR.Faa on Zürich.** Ben gets H2O on position 1, and again when his next call beats the recorded Waat. Ann's
   lower Waat on the same position pays nothing (fix 5). Ann gets H2O on position 2. An unclaimed position pays nothing.
6. **GWAT.Gwat.** Off Zürich it is refused by her own rule (see below). Off MrStu, Ann and Ben each found a
   sub-room ("AnnWorld's MrStu GWAT", symbol 骨🕊️). Each has `GWAT() = true`, a Waat that is not a multiple of
   Offset, sits on GWAT's own map and is owned by its founder, who also receives that room's supply in GWAT
   tokens. A second GWAT off the same room is refused.

## Things that are hers and stay as they are

- **Players need CHO and the room's token.** Her META works out a claim's reach from what the player holds
  (`CHOA.Yuan`: wallet + 10 × LAU + 40 × YUE). With no CHO, the reach is 0 and META divides by zero. The room's
  own token is weighed the same way. So a player needs a little CHO and a little of each room they claim in.
- **World claims fail on some blocks.** Even with CHO and the room's token, META's `Beat` divides by values
  that come out of `modExp` (`Pang.Push`'s Iota, and the reach above as the modulus), and on some chain states one
  of them is 0. World.Code then reverts with Panic 0x12. It depends on the room's state, so it passes again after
  the next move in the room. A round holding makes it more likely: on the local copy, 40 moves in a row failed
  7 times for a player holding exactly 0.2 of the room token and once for one holding 0.20123457. LandDeeds
  already catches it (the deed moves, `WorldClaimed(ok=false)`), and the play page says so in plain words.
- **Claiming land is not a contest.** A claim wins when the player's Su Charge is at least the square's Bun. Charges
  are around 10^17 to 10^18, while each claim adds only the room's Hypobar to the square (54,146 in Zürich, 66 in
  MrStu). In practice every claim with a nonzero charge wins, and every claimer earns Buzz and VITUS. Our escrow
  duel stays the place where two players actually compete.
- **WAR pays whoever calls it, not the earlier claimer.** `Faa` needs a claimer at that position, but pays the
  caller's YUE.
- **GWAT needs a room with at least 777 tokens.** The new room lists its parent at rate 1, and her
  `AddMarketRate` caps a rate at supply ÷ 777. Zürich (547) is too small; MrStu (2,244) and Illinois Coin (5,123)
  are big enough. 721 of the 945 rooms MAP has made pass this check.
- **You can't play Su inside a GWAT room.** Her live MAP doesn't list GWAT rooms, so CHEON can't find them.
- **Her YUE withdrawals are broken on mainnet** (see fix 7). Our VITUS and H2O get out on their own ledger; her tokens
  in a YUE do not.

## Gas (from the rehearsal; PLS at 683,937 gwei, mainnet's price when this was written)

| Step | Gas | PLS |
|---|---:|---:|
| Host setup: WORLD + Genesis + WAR + Genesis + GWAT (5 transactions) | 17,587,131 | ~12,000 |
| Player setup: LAU + username + SEI.Start | 13,941,411 | ~9,500 |
| Claim a square (World.Code) | 2.65 to 2.78 million | ~1,800 to 1,900 |
| WAR.Faa | 1.28 to 1.37 million | ~875 to 935 |
| Found a GWAT room | 4.20 to 4.31 million | ~2,900 to 2,950 |

## Land you win in a duel (LandDeeds)

[`../contracts/LandDeeds.sol`](../contracts/LandDeeds.sol) is new and ours. It hooks World into the escrow duel without
touching DuelGate, the escrow or the 180/20 payout.

- The player who starts a duel can put the room's square on it, before the opponent matches the stake, so the
  opponent sees what they are fighting for.
- A square nobody holds can go on any duel. A held square can only go on a duel the holder is in: to take land you
  have to beat whoever holds it.
- After the duel is paid out, the winner claims from their own wallet. The deed becomes theirs, and in the same
  transaction the square is claimed on World (`World.Code`), which puts VITUS in their YUE.
- If the square changed hands in another duel while this one ran, this duel no longer decides it (`DeedVoid`).
- One LandDeeds per market. It checks at deploy that the WAR and GWAT it is given belong to its World.

[`rehearse_land_duel.js`](rehearse_land_duel.js) runs it all on a local copy of mainnet: the host's market as
`setup.html` makes it, then World, WAR, GWAT and LandDeeds, then three players and five duels. Output:
[`rehearse_land_duel.out.txt`](rehearse_land_duel.out.txt) (block 28,341,052). All 11 things that must be refused are
refused: land from the wrong player, land twice, land after the opponent matched, a held square against someone who
doesn't hold it, a claim before the result, by the loser, by the relay, or twice. In that run the holder lost a
second duel while a third was still open, and the third's claim correctly came back void. VITUS and H2O come out of the
YUE into the wallet. The AFF adds up: 1,200 lent, 1,200 accounted for (players, the relay's 10%, and two unplayed
duels still in the escrow).

### The play page

`../mainnet-setup/play.html` shows a land card when the market has LandDeeds registered on its gate (gate v3: the link
carries only the gate). The page checks that the land contract belongs to the same gate and room. The card shows the deed holder, the square's Bun, your Buzz,
and your VITUS and H2O in the YUE and in the wallet. Its buttons claim the square on World directly, try WAR.Faa for
H2O, and take VITUS or H2O out of the YUE. Start a duel has a box to put the square on it. Each duel shows whether land
is on it, and the winner gets a Claim the land button.

[`test_land_page.js`](test_land_page.js) drives the page in a headless browser, with relay.html for the host's side,
after a replay of the rehearsal ([`rehearse_land_duel.replay.out.txt`](rehearse_land_duel.replay.out.txt), block
28,341,245; in that run the holder won the second duel, so no claim came back void). Rerun on the game look after a
later replay (block 28,341,943): World refused both the winner's claim and one direct claim on those blocks, and the
test checks that the page says so and that nothing else changed; the direct claim then went through after one more
move in the room. Output: [`test_land_page.out.txt`](test_land_page.out.txt), 26 passed, 0 failed (gate v3). Screenshot:
[`land_page.png`](land_page.png).

```bash
node own-chain/world-fixes/rehearse_land_duel.js /tmp/worldbuild GATE_AND_LANDDEEDS.json /path/to/solc-0.8.21 /tmp/land.json
node own-chain/world-fixes/test_land_page.js /tmp/land.json
```

### The host's setup page

`../mainnet-setup/land-setup.html` deploys all of this from the host's wallet, step by step, and gives the players'
link at the end. A second room can reuse the same World and only deploy a LandDeeds. Tested in
[`test_land_setup_page.js`](test_land_setup_page.js): 23 passed, 0 failed (gate v3)
([`test_land_setup_page.out.txt`](test_land_setup_page.out.txt), screenshot [`land_setup_page.png`](land_setup_page.png)).

### The rest of World on the pages: founding a room, paying landholders, selling items back

These use Maria's World, GWAT, VITUS and H2O as they are (with our seven fixes). Nothing new on chain.

- **Found a room (play page, land card).** `GWAT.Gwat(room, position)` lets each player found one new room off a
  room where someone has claimed. The founder owns the new room and gets its GWAT tokens. Maria's GWAT only
  allows it in a room of at least 777 tokens: the Zurich room has 547, so the card says it is not possible there
  and shows no button. The MrStu room (2,244) works. Once a player has founded a room off it, the card says so and
  the button goes away (GWAT keeps this private, but its first check is one room per player per parent room, so a
  read-only call shows it); GWAT itself refuses a second one (`YourGwatAlreadyExists`). The founder got between
  10,551 and 66,541 GWAT tokens in our runs: the amount depends on the draw. Moves can't be played inside a GWAT
  room yet, because Maria's live map does not list GWAT rooms.
- **Pay your landholders (relay desk, "Land" panel).** World's own `Distribute(room, token, amount)` pays each
  claim position its Buzz, counted in the token's smallest units, from the payer's wallet into the landholder's
  YUE, and sets that Buzz to 0. The token must be allowed for the room first (`World.Whitelist`: World's owner or
  the room's owner only; the panel does it if you are World's owner and tells anyone else so). The panel reads
  every position's Buzz, buys any VITUS or H2O it is short of from Maria's own reserve, approves World and pays.
  World pays nothing for an amount of 1,111,111,111 smallest units or less; the panel refuses those before
  sending. The desk finds the LandDeeds registered on the gate.
- **What a payout is worth.** One claim in Zurich leaves about 0.011 of Buzz, so the payout is about 0.011 VITUS a
  claim. In MrStu one claim leaves about 3.27. A payout uses up the Buzz it pays, so the same claim can't be paid
  twice. Founding a room and WAR.Faa (H2O) need a claim position that still holds Buzz, so a payout ends both for
  that position; pay landholders after they have used them.
- **Sell back (play page).** VITUS sells for WM and H2O for Call, both 1:1 at Maria's rate (`Purchase` /
  `Redeem` on the item's own contract). Once a landholder has taken VITUS or H2O out of the YUE (fix 7), the card
  shows a button to sell it back. Selling is paid from the WM or Call that buyers paid in.

[`test_land_extras.js`](test_land_extras.js) tests all of it in a headless browser after the land rehearsal: the
Zurich refusal, a 1 VITUS payout to the two Zurich landholders (they got exactly their Buzz, 0.0222 VITUS in all;
the rest stayed with the host), the floor refusal, a wallet that isn't World's owner, a landholder taking VITUS out
and selling it for WM, and in MrStu a claim, a founded room, the card afterwards and a refused second one. If World
refused the rehearsal's claims on those blocks, the test first has two players claim from the play page, with a
move in between when World refuses (one more check). Output: [`test_land_extras.out.txt`](test_land_extras.out.txt),
18 passed, 0 failed. Screenshots: [`land_pay_relay.png`](land_pay_relay.png),
[`land_sell_play.png`](land_sell_play.png), [`land_gwat_play.png`](land_gwat_play.png).

```bash
node own-chain/world-fixes/test_land_extras.js /tmp/land.json GATE_AND_LANDDEEDS.json
```

`GATE_AND_LANDDEEDS.json` is solc's `--combined-json bin,abi` output for `own-chain/contracts/DuelGate.sol` and
`LandDeeds.sol` (solc 0.8.21, optimizer 200 runs, shanghai).

| Step (land) | Gas | PLS |
|---|---:|---:|
| Deploy LandDeeds | 1,073,633 | ~730 |
| Put the square on a duel | ~144,000 | ~98 |
| Winner claims (deed + World claim) | 2.42 to 2.83 million | ~1,650 to 1,930 |
| Claim that came back void | 63,164 | ~43 |
| Take VITUS or H2O out of the YUE | ~107,000 to 112,000 | ~73 to 77 |

LandDeeds' claim reverts with "not enough gas for the World claim" when it is sent with too little gas for
`World.Code`, so a low wallet estimate can no longer use up the winner's one World claim (see
[`../worlds/README.md`](../worlds/README.md#a-fix-made-on-the-way-a-claim-can-no-longer-lose-a-world-claim-to-low-gas)).
The play page sends the estimate plus a quarter. The check counts a failed World call as out of gas when less than
a quarter of the gas is left (it was 1/32, which missed running out several calls deep inside World).

## Land rent (LandRent, ours)

The host pays whoever holds a square's deed a daily rent, in tokens the host chooses and stocks from their own
wallet (Fomalhaute, Fornax, Eris, Tethys, the room's token or any other). It gives the deed a steady value, gives
the five tokens a use, and moves them out to players without selling them on the market.
[`../contracts/LandRent.sol`](../contracts/LandRent.sol) is new and ours. It changes none of Maria's contracts, nor
DuelGate or LandDeeds, and it is not audited.

- **One per market.** Only the market creator can deploy it (it checks the gate's market token), for their own
  LandDeeds, listing the squares that earn rent (the land setup page lists the room's own square). The host can
  list more squares later (16 at most) and use up to 8 rent tokens.
- **A day** is a fixed number of blocks set at deploy (8,640 is about a day), counted from the deploy block.
- **The host** sets the rent per square per day for each token (it applies from the next day), stocks it with a
  plain transfer, and can take back anything not yet set aside for today.
- **When a day opens** (the first time anyone uses the contract that day), each token's rent for every listed
  square is set aside: the rent, or an equal share of the free stock if there is less. The host can't take back
  what is set aside. Rent nobody collects goes back to the host's free stock when the next day opens.
- **The deed holder collects** that day's rent for the square, once, straight to their wallet. They must name a
  land duel on that square that they won (settled, paid out) and that was staked within the last ActiveDays
  days (fixed at deploy, 1 to 365; the land setup page suggests 7). If the deed changes hands during a day,
  whoever collects first gets that day's rent.
- **Why the active days.** Without them a holder could refuse every challenge and collect forever. With them, a
  holder who stops taking land duels stops earning. A holder could still keep their win fresh by duelling a
  second wallet of their own: each such duel costs them the 10% cut of the pot plus about 3 million gas. Keep a
  day's rent below that cost and it does not pay.
- **It never** pulls tokens from anyone, buys, sells or swaps anything, or pays out more than was sent in.

On the pages:

- **Land setup page:** an optional last step, "Land rent", once LandDeeds is built: the length of a rent day and
  how many days a land win keeps paying, then a deploy and a register on the gate. `land.json` gets the address;
  the players' link does not change.
- **Relay desk, "Land rent" panel:** reads the day, each token's rent today and from the next day, the free stock
  and your balance; sets the rent, sends tokens in and takes free stock back. Taking back more than the free stock
  is refused before anything is sent. A wallet that is not the host can read it but every button is off. The desk
  finds the LandRent registered on the gate.
- **Play page, land card:** when the market has LandRent registered, a line shows what the square pays its holder today and when
  the day ends. The holder gets a "Collect today's rent" button, found from their newest land win on the square;
  otherwise the card says why not (not the holder; already collected, come back tomorrow; the win is too old).
- Fomalhaute, Fornax and Eris all call themselves "CHATLOG Shio" (SHIO) on chain, so the pages name the five tokens
  by their addresses.

[`rehearse_land_rent.js`](rehearse_land_rent.js) runs on the local copy after the land rehearsal, with 200-block days
and 3 active days, in five tokens: rent set and stocked, the holder collecting on day 0, a rent change that waits for
the next day, a day nobody collects (its rent goes back to the free stock), a challenger who takes the square and is
refused the same day (the old holder already collected), then collects the next day while the old holder is refused,
a win that gets too old and a fresh win, and the host taking back free stock. Every token adds up: sent in =
collected + taken back + still set aside. Output: [`rehearse_land_rent.out.txt`](rehearse_land_rent.out.txt),
12 checks passed, 16 of 16 wrong moves refused (gate v3).

[`test_land_rent_pages.js`](test_land_rent_pages.js) then drives the three pages in a headless browser: the desk
(read, set, stock, take back, a refused take-back, a read-only wallet), the holder collecting on the play page
(exactly what was set aside), the next day at the new rent, the last paying day and a win that is too old, a player
who doesn't hold the deed, and the setup page's rent step for a second market's land (refused with 0 active days,
then deployed, listing MrStu's square, with the link and `land.json`). Output:
[`test_land_rent_pages.out.txt`](test_land_rent_pages.out.txt), 34 passed, 0 failed (gate v3). Screenshots:
[`rent_desk_relay.png`](rent_desk_relay.png), [`rent_collect_play.png`](rent_collect_play.png),
[`rent_setup_page.png`](rent_setup_page.png).

```bash
node own-chain/world-fixes/rehearse_land_rent.js /tmp/land.json GATE_LAND_RENT.json /tmp/land_rent.json
node own-chain/world-fixes/test_land_rent_pages.js /tmp/land_rent.json GATE_LAND_RENT.json
```

`GATE_LAND_RENT.json` is solc's `--combined-json bin,abi` output for `DuelGate.sol`, `LandDeeds.sol` and
`LandRent.sol` (solc 0.8.21, optimizer 200 runs, shanghai). DuelGate and LandDeeds come out byte for byte the same
as before.

| Step (land rent) | Gas | PLS |
|---|---:|---:|
| Deploy LandRent (the room's square listed) | 1,995,657 | ~1,365 |
| Set a rent for a new token | ~98,000 to 115,000 | ~67 to 79 |
| Change a rent already set | 30,821 | ~21 |
| Open a day (the first use of the day does it; anyone can) | ~307,000 to 424,000 | ~210 to 290 |
| The holder collects (opening the day too, if nobody has) | ~329,000 to 578,000 | ~225 to 396 |
| Take back free stock, per token | ~54,500 | ~37 |

## Power-ups (PowerLog, ours)

Either player can add a power-up to a duel: a boost to their Charge that the other player only sees once both have
moved. A player's power is what their own wallet and LAU hold of the tokens the host lists. Nothing is deposited,
spent or sold: the tokens never leave the player, and the host sells nothing. A small player who holds a few power
tokens can catch a bigger one off guard, and a player who used theirs recently has less to use until it cools down.
[`../contracts/PowerLog.sol`](../contracts/PowerLog.sol) is new and ours. It changes none of Maria's contracts, nor
DuelGate, LandDeeds or LandRent. It holds no tokens and it is not audited.

- **One per market.** Only the market creator can deploy it (it checks the gate's market token). The host lists up
  to 8 power tokens, each with a value: the boost one whole token gives. The relay desk takes it as "% a token" or as
  "% for 1% of the token's supply", so 1% of any token's supply can be made worth the same boost. The host also sets
  the most one power-up adds in a duel (the cap, at most +50%), the cooldown and the reveal window.
- **Seal before the move.** A player seals a choice: one token and an amount, or no power-up. Only a hash goes on
  chain (of the duel, the player, the token, the amount and a random salt), so nobody can tell what was chosen. The
  play page seals for every duel, even "no power-up" (if a player moves without sealing, the page seals their choice
  first), so sending a seal gives nothing away. The choice and its salt stay in that browser.
- **Open after the moves.** Once both players have moved, each opens their seal. PowerLog checks the choice against
  the hash and counts it if that much of the token is free: what the wallet and LAU hold, less what this player used
  in the last Cooldown blocks. If it is, the use is logged and the boost recorded (the amount times the value, at
  most the cap). If not, it counts for nothing. Either way nothing moves.
- **The cooldown.** A used amount counts as used for Cooldown blocks (the desk suggests 1,440, about 4 hours). Use 10
  of your 31 Fornax and only 21 are free for the next 4 hours. Each player's card shows what is free and when the
  rest comes back, for themselves and for their opponent.
- **The relay's rule** (in `duel-common.js`, used by both the desk and the play page): each Charge is multiplied by
  one plus the boost. A seal counts only if it was sent in a block before the player's move, opened within
  RevealBlocks after the move deadline, counted by PowerLog, and if that much was also free in the block it was
  sealed (so tokens borrowed just for the opening do not count). While a seal can still be opened the desk waits.
  A forfeit (one player never moves) ignores the seals. The posted result names the PowerLog and both boosts.
- **Known gaps, for later.** A player can move tokens to a second wallet to escape the cooldown, since the cooldown
  is per wallet. A player can borrow tokens before sealing (the check is at the seal block, not before it). The host
  can change a token's value while a duel runs; the boost is fixed when the seal is opened. The player who moves
  second still sees the first player's Charge, but not their power-up.

On the pages:

- **Relay desk:** reads the PowerLog registered on the gate, the power-up rule in its rules list, a line per player on each battle ("sealed, not opened yet", "10
  Fornax, +5%", "sealed but never opened"...), an "Opening seals" stage while it waits, and a "Power-ups" panel: the
  market creator deploys PowerLog from it and registers it on the gate (once, for good); the host lists tokens and their
  values and changes the settings (a reveal window that does not fit before refunds open is refused). Other wallets
  can only read it.
- **Play page:** when the market has a PowerLog registered, a "Power-ups" card lists each token's value and what you hold, have
  cooling down and have free. On each duel: your opponent's free power, a picker (token and amount, or no power-up)
  with "Seal my choice", then after both moves "Open my seal". The page refuses a choice larger than what is free.

[`rehearse_power.js`](rehearse_power.js) runs on the local copy after the land rehearsal (cooldown 300 blocks,
reveal window 30): both players boosted; a seal larger than what is free; a player who borrows Fornax just for the
opening (dropped); a seal never opened; a seal sent after the move; a seal opened too late; the cooldown running
out. Nothing moves: every player holds what they held before and PowerLog holds nothing. Output:
[`rehearse_power.out.txt`](rehearse_power.out.txt), 16 checks passed, 12 of 12 wrong moves refused (gate v3).

[`test_power_pages.js`](test_power_pages.js) then drives the pages in a headless browser: the host's panel (reads,
lists Eris as "+10% for 1% of its supply", refuses a reveal window that does not fit, raises the cap), a relay wallet
that can only read, a wrong PowerLog address refused; a full duel where Ann seals 10 Fornax, Ben's page seals 5
Tethys as he moves, neither page offers to open before both moved, the desk waits for both seals and posts the
winner by Charge times (1 + boost), checked against Charge read from the chain; a second duel with a choice larger
than what is free refused (for Cat, and for Ann while 10 of hers cool down), a browser without the choice, and a
seal never opened; the cooldown ending; and the market creator deploying a new PowerLog from the desk while a
player cannot. Output: [`test_power_pages.out.txt`](test_power_pages.out.txt), 44 passed, 0 failed (gate v3). Screenshots:
[`power_desk_relay.png`](power_desk_relay.png), [`power_duel_play.png`](power_duel_play.png),
[`power_card_play.png`](power_card_play.png).

```bash
node own-chain/world-fixes/rehearse_power.js /tmp/land.json GATE_POWER.json /tmp/power.json
node own-chain/world-fixes/test_power_pages.js /tmp/power.json GATE_POWER.json
node own-chain/mainnet-setup/build_powerlog.js GATE_POWER.json   # writes mainnet-setup/powerlog.js for the desk
```

`GATE_POWER.json` is solc's `--combined-json bin,abi` output for `DuelGate.sol`, `LandDeeds.sol`, `LandRent.sol` and
`PowerLog.sol` (solc 0.8.21, optimizer 200 runs, shanghai). The other three come out byte for byte the same as before.

| Step (power-ups) | Gas | PLS |
|---|---:|---:|
| Deploy PowerLog (host) | 1,560,228 | ~1,067 |
| List a power token (host) | ~98,000 to 115,000 | ~67 to 79 |
| Seal a choice (player) | ~96,200 | ~66 |
| Open a counted power-up (player) | ~173,000 to 175,000 | ~118 to 120 |
| Open a power-up that does not count | ~133,000 | ~91 |
| Open "no power-up" (optional; it lets the relay post without waiting for the reveal window) | ~68,200 | ~47 |

## Files

- `dysnomia/domain/...`: our five files, at the same paths as hers, so her import lines stay unchanged
- `fixes.diff`: our files compared with hers
- `build.sh`: builds hers and ours with her settings
- `rehearse_world.js`, `rehearse_world.out.txt`: the World rehearsal and its output (run before fix 7)
- `rehearse_land_duel.js`, `rehearse_land_duel.out.txt`, `rehearse_land_duel.replay.out.txt`: land duels and fix 7
- `test_land_page.js`, `test_land_page.out.txt`, `land_page.png`: the play page's land card in a browser
- `test_land_setup_page.js`, `test_land_setup_page.out.txt`, `land_setup_page.png`: the host's land setup page in a browser
- `test_land_extras.js`, `test_land_extras.out.txt`, `land_pay_relay.png`, `land_sell_play.png`, `land_gwat_play.png`:
  founding a room, paying landholders and selling items back, in a browser
- `rehearse_land_rent.js`, `rehearse_land_rent.out.txt`: land rent on the local copy
- `test_land_rent_pages.js`, `test_land_rent_pages.out.txt`, `rent_desk_relay.png`, `rent_collect_play.png`,
  `rent_setup_page.png`: land rent on the desk, the play page and the setup page, in a browser
- `rehearse_power.js`, `rehearse_power.out.txt`: power-ups on the local copy
- `test_power_pages.js`, `test_power_pages.out.txt`, `power_desk_relay.png`, `power_duel_play.png`,
  `power_card_play.png`: power-ups on the desk and the play page, in a browser
