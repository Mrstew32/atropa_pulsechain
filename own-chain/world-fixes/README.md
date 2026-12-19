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

`../mainnet-setup/play.html` shows a land card when the host's link has `&land=<LandDeeds address>`. The page checks
that the land contract belongs to the same gate and room. The card shows the deed holder, the square's Bun, your Buzz,
and your VITUS and H2O in the YUE and in the wallet. Its buttons claim the square on World directly, try WAR.Faa for
H2O, and take VITUS or H2O out of the YUE. Start a duel has a box to put the square on it. Each duel shows whether land
is on it, and the winner gets a Claim the land button.

[`test_land_page.js`](test_land_page.js) drives the page in a headless browser, with relay.html for the host's side,
after a replay of the rehearsal ([`rehearse_land_duel.replay.out.txt`](rehearse_land_duel.replay.out.txt), block
28,341,245; in that run the holder won the second duel, so no claim came back void). Rerun on the game look after a
later replay (block 28,341,943): World refused both the winner's claim and one direct claim on those blocks, and the
test checks that the page says so and that nothing else changed; the direct claim then went through after one more
move in the room. Output: [`test_land_page.out.txt`](test_land_page.out.txt), 22 passed, 0 failed. Screenshot:
[`land_page.png`](land_page.png).

```bash
node own-chain/world-fixes/rehearse_land_duel.js /tmp/worldbuild GATE_AND_LANDDEEDS.json /path/to/solc-0.8.21 /tmp/land.json
node own-chain/world-fixes/test_land_page.js /tmp/land.json
```

### The host's setup page

`../mainnet-setup/land-setup.html` deploys all of this from the host's wallet, step by step, and gives the players'
link at the end. A second room can reuse the same World and only deploy a LandDeeds. Tested in
[`test_land_setup_page.js`](test_land_setup_page.js): 19 passed, 0 failed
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
  sending. Open it with `relay.html?gate=...&land=<LandDeeds address>`, or paste the address in the panel.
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
| Deploy LandDeeds | 747,711 | ~510 |
| Put the square on a duel | ~122,000 | ~83 |
| Winner claims (deed + World claim) | 2.62 to 2.84 million | ~1,790 to 1,940 |
| Claim that came back void | 63,164 | ~43 |
| Take VITUS or H2O out of the YUE | ~107,000 to 112,000 | ~73 to 77 |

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
