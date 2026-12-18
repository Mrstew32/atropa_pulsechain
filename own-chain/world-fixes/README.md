# World, WAR and GWAT: Maria's code plus six numbered fixes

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

Fix 3 is the same line in three files, so the diff touches 8 places for 6 fixes.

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
- **VITUS and H2O cannot leave the YUE.** `VITUS.Withdraw` needs CHAN ownership, and YUE withdrawals are already
  broken on mainnet. Both are scores, not money.

## Gas (from the rehearsal; PLS at 683,937 gwei, mainnet's price when this was written)

| Step | Gas | PLS |
|---|---:|---:|
| Host setup: WORLD + Genesis + WAR + Genesis + GWAT (5 transactions) | 17,587,131 | ~12,000 |
| Player setup: LAU + username + SEI.Start | 13,941,411 | ~9,500 |
| Claim a square (World.Code) | 2.65 to 2.78 million | ~1,800 to 1,900 |
| WAR.Faa | 1.28 to 1.37 million | ~875 to 935 |
| Found a GWAT room | 4.20 to 4.31 million | ~2,900 to 2,950 |

## Files

- `dysnomia/domain/...`: our five files, at the same paths as hers, so her import lines stay unchanged
- `fixes.diff`: our files compared with hers
- `build.sh`: builds hers and ours with her settings
- `rehearse_world.js`, `rehearse_world.out.txt`: the rehearsal and its output
