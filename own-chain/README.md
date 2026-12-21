# own-chain kit

Everything needed to bring back the private chain built in this session. It is a local chain
(chain-id 31337) running the dev's contracts compiled from this repo. Nothing here was ever sent to
PulseChain mainnet, and no file outside this folder was changed.

## Restart the chain

Needs Foundry `anvil` 1.5.x.

```
gunzip -k own-chain/state/state_latest.json.gz
anvil --host 127.0.0.1 --port 8545 --chain-id 31337 --hardfork shanghai \
      --gas-limit 30000000 --code-size-limit 49152 \
      --load-state own-chain/state/state_latest.json
```

`--code-size-limit 49152` is required: the dev's `zmachineParser.yul` is 25,535 bytes, over the standard
24,576-byte limit. Every address is in `state/addresses.json`. Check it came back with
`node own-chain/scripts/verify_state.js http://127.0.0.1:8545` (needs `ethers` v6).

Save again after any new work: call the `anvil_dumpState` RPC, gunzip the hex it returns, and store the
JSON. anvil is a development node. Do not expose it to other people: anyone who can reach it can rewrite
any contract or balance.

## What is on the chain

| Piece | Source | Notes |
|---|---|---|
| Tower (VMREQ ... CHEON) | dev, unmodified | deployed with the dev's `scripts/deploy_dysnomia_system.js` |
| ZI, PANG, RING, META | dev, unmodified | ordinary deployments |
| WORLD + VITUS | dev, unmodified | placed by the chain operator, see below |
| WM, WITHOUT, CROWS, CALL, AFFECTION | live mainnet bytecode | placed at their hardcoded addresses; balances are this chain's own |
| Math library at `0xB680...f05D` | clone of this chain's VMREQ | the dev's PK token hardcodes that address |
| PKMinter + PK token ("PKI Tester") | dev, unmodified | the mailbox: levels, promise, `TTDATA` |
| CABSMarketMachine | dev, unmodified | the escrow, fixed 10% fee |
| zmachine.yul, zmachineParser.yul, WinchesterMQ.yul | dev, unmodified | game layer |
| DuelGate | **ours, new** | `contracts/DuelGate.sol` |

Compiler: solc 0.8.21, `--optimize --optimize-runs=200 --evm-version=shanghai` (the repo's own recipe).
Yul files: `solc --strict-assembly --evm-version shanghai` as in the dev's scripts.

## What was proven (logs in `logs/`)

1. **World cannot be deployed by a normal transaction** (`world_revert_trace.txt`). Its constructor
   creates VITUS, and VITUS calls back into World before World has code.
2. **World placed without changing it** (`scripts/hosted_world.js`, `scripts/host.yul`). The operator
   puts World's code at its address while the real constructor runs, then sets the final code. The result
   is byte-identical to the compiled source. Only possible on a chain you operate.
3. **`cheon.su -> World.Code -> VITUS`** (`code_proof_4.log`). A player minted 18,281 wei of VITUS.
   The player must deploy their own YUE and a CHAN owner registers it with `CHAN.AddYue`; a YUE made by
   `SEI.Start` is rejected because RING is not one of its owners.
4. **Duel payout 100 + 100 -> 180 winner, 20 cut** (`duel_180_20.log`). Stakes sit in the dev's escrow,
   the owner's promise and the result go through the dev's PK token, only the approved relay can post.
   `duel_build.log` is the first version (190/10) and also holds the setup of escrow, mailbox and players.
5. **Dev's Z-Machine + message-queue test passes** (`dev_test_zmachine_mq.log`).

## Known limits

- On the own chain the duel score is typed in by the relay script. On the mainnet pages (gate v3) each player
  moves through the gate, which calls `CHEON.Su` and records the Charge on chain.
- The relay still chooses when to post, but the gate v3 refuses a result that does not match the recorded moves.
- The escrow pays its fee to whoever sends the settlement, so the cut lands in the relay wallet and the
  relay forwards it to the owner.
- AFF and the power tokens here are this chain's own balances, not mainnet tokens.
- `solidity/bin/folklore.yul` does not compile as committed (invalid `else` at lines 721, 740, 948).
  `notes/bridge_harness/fix_else.py` is the syntax-only rewrite used for an earlier local test.
- `World._cauda` is never written, so GWAT and the WAR rewards stay dead even with World in place.
- Only CHEON and CHOA match mainnet bytecode; the rest of the tower in this repo is a later revision.
- **YUE withdrawal does not work for any real token** (`logs/withdraw_test.log`). `YUE.Withdraw` requires
  `hasMint(token)`, which looks for a function named `Mint(address, uint256)` with a space (selector
  `0x7a2dd71a`; the real one is `0x0f6798a5`). No token has it, so every withdrawal reverts
  `OnlyGameTokens`. The live mainnet YUE bytecode has the same selector. VITUS minted by `Code()` stays
  in the player's YUE. `LAU.Withdraw` does work for the LAU's owner.

## Scripts

Saved exactly as they were run, so the paths at the top of each (`/home/user/atropa_pulsechain`, the
compiler location) need adjusting on another machine. Run order from an empty chain:
dev's `scripts/deploy_dysnomia_system.js` -> `assemble_tail.js` -> `hosted_world.js` ->
`fetch_live_code.js` (+ `live_externals.json`) -> `code_proof_4.js` -> `duel_build.js` -> `duel_180_20.js`.
`duel_build.js` was written for the first DuelGate version; its setup half is still what creates the
escrow, mailbox and players, but its duel half does not match the current `DuelGate.sol`.

## Mainnet rehearsal (`mainnet-rehearsal/`)

Run on a **local copy of PulseChain mainnet** (anvil `--fork-url https://rpc.pulsechain.com --chain-id 31337`,
fork block 28329150). Nothing was sent to the real chain. The host is wallet `0x7654...40BE`, impersonated
locally; the relay and both players are anvil throwaway accounts. Outputs are the `*.out.txt` files.

1. `rehearse_deploy.js` - the host deploys the dev's `PKMinter`, `zmachine.yul` and `CABSMarketMachine`
   (unmodified) and our `DuelGate`. All went through: 11,431,499 gas in total.
2. `rehearse_duel.js` - two new players join through the live LAU factory and `SEI.Start` (a username of
   at most 12 characters must be set on the LAU first), the host puts a starter pack in each LAU
   (qZu, Fomalhaute, Eris, Fornax), each stakes 100 AFF, both send a real `CHEON.Su(Zurich room)`, the relay
   reads both results from the mined transactions, and the escrow pays 180 / 20. 7/7 cheating attempts blocked.
   A new player with an empty LAU scores Charge 0.
3. `rehearse_register.js` - the host registers the world's PK token through the dev's **live PersonalMinter**
   (`0x394c3D5990cEfC7Be36B82FDB07a7251ACe61cc7`, `New(name, symbol, initialMint, parent)`, cost 1 WM,
   2,385,754 gas) instead of deploying a PKMinter. Players register with `ha()` (level 1); the gate now
   refuses a stake from an unregistered wallet. Duel again 180 / 20. A second wallet registered its own
   world token the same way (same code, level 255 on its own token, level 0 on the host's).

4. `check_pkminter_live.js` + `rehearse_live_pkminter.js` - the dev's **PKMinter is live on mainnet** at
   `0x9f4E1471e614747A9a56A33eb0338671ebA1dE2B` (13,956 bytes, same size as the repo build; 84 bytes differ).
   From the host wallet, `New(name, symbol, 1, [signer], nonce, [signature])` made a PK token parented to the
   host's LAU (2,083,710 gas, no WM), level 255, registered to the host. The duel ran again with that token as
   the market's mailbox: 180 / 20. This is the cheapest route: about 7.04M gas for the whole host setup, and
   no PKMinter of our own is needed. The host wallet already has level 1 on the dev's own "PKI Tester" token.

Findings:
- The second player's Su result changed after the first player played (both runs), so the winner was not
  the one a simulation named before anyone moved.
- `ha()` sets the caller's level to 1 whatever it was. A host who calls it on their own token drops from 255 to 1.
- Host setup through the PersonalMinter route: about 7.37M gas (approve, New, zmachine, escrow, gate, three settings).
- A brand-new player needs about 13.9M gas once (LAU 10.9M, username 0.16M, Start 2.86M).

`contracts/DuelGate.sol` is now the version with the registration check; `contracts/DuelGate_v2_no_registration.sol`
is the version the own-chain scripts (`duel_180_20.js`) were run with.

## Gate v3 and the review (`review/`, `gate-v3/`)

Before adding more, every contract, the relay's rule and every page went through an independent review. What it
found and what changed is in `review/README.md`. The biggest change is gate v3 (`contracts/DuelGate.sol`): players
move through the gate, which records each Charge on chain; only the relay (level exactly 5) can post, and the gate
checks the result against the recorded moves; the room, the move window, the refund window and the stake tokens are
fixed when the gate is deployed; stakes are refused until the escrow is tied to the gate for good; refunds go per
player; and land, land rent, power-ups and the prize hall are registered on the gate once, so the players' link
carries only the gate. `gate-v3/test_gate.js` tests the gate alone (63 checks); every page and rehearsal was rerun on
it (`retest/README.md`).

## Mainnet setup page (`mainnet-setup/`)

`mainnet-setup/setup.html` is the page the market creator opens with their own wallet to do the host setup
in eight confirmed transactions (register the market token with the live PKMinter, deploy the dev's
Z-Machine and escrow, deploy our gate, bind, set relay and gate levels, give up control of the escrow). Tested end to end on the local
mainnet copy; see `mainnet-setup/README.md`. The Z-Machine is not on mainnet: every address the repo and
Clad's update name for it is empty there (`scripts/live_zmachine_check.js`).

`mainnet-setup/relay.html` is the desk for running the market afterwards. The market creator wallet declares
promises; the relay wallet accepts duels, reads both players' moves as the gate recorded them, posts the result
(the gate checks it against those moves) and sends the cut on. Rehearsed on a local mainnet copy through five duels:
a win, a forfeit, no moves, a balance change in the same block as a move, and one never accepted. 49 checks passed
(`retest/v3/test_relay_page.out.txt`). Rules and limits are in `mainnet-setup/README.md`.
`mainnet-setup/play.html` is the page players open: it walks a new wallet through LAU, username, entering the
game and registering on the market, shows what a move would score, and handles staking, moving and refunds.
42 checks passed on the same local copy (`retest/v3/test_play_page.out.txt`). The top of
`mainnet-setup/README.md` explains in plain terms how the game works, how to host it and what it costs.

## Land: Maria's World with seven fixes (`world-fixes/`)

Maria's World, VITUS, WAR, H2O and GWAT as she wrote them, with seven small numbered fixes so they deploy and run
on mainnet, plus our `contracts/LandDeeds.sol`, which lets a duel put the room's square on the line. A market adds
land with `mainnet-setup/land-setup.html`. On the play page players claim squares on World, try WAR.Faa for H2O,
take VITUS or H2O out of their YUE, sell them back 1:1 for WM or Call, and found a room with GWAT (rooms of 777
tokens or more). On the relay desk the host pays landholders their Buzz in VITUS or H2O through World's own `Distribute`.
Land rent (`contracts/LandRent.sol`, ours, not audited, optional) lets the host pay the deed holder a daily rent in
tokens they stock and choose (Fomalhaute, Fornax, Eris, Tethys, the room's token): the holder collects it on the
play page, for a set number of days after each land duel they win on the square, so a holder who refuses every
challenge stops earning. Every part is tested on local mainnet copies; see `world-fixes/README.md`.

Power-ups (`contracts/PowerLog.sol`, ours, not audited, optional) let either player seal a boost before moving: a
listed token and an amount, opened after both moves. It counts if their own wallet and LAU hold that much and they
have not used it within the cooldown, and their Charge is multiplied by one plus the boost. No tokens are deposited,
spent or sold: PowerLog only logs what was used. The host lists the tokens and their values and sets a cap, a
cooldown and a reveal window. See "Power-ups" in `world-fixes/README.md`.

## Worlds: one template, and a hub that joins them (`worlds/`)

Anyone launches their own World from one agreed template (Maria's World, WAR and GWAT with the seven fixes, the same
code for everyone; its five code fingerprints are in `worlds/README.md`) with `mainnet-setup/world-launch.html`, and
can connect it to a hub (`contracts/WorldHub.sol`, ours, not audited): optional, owner only, template only, for good.
On `mainnet-setup/worlds.html` a player claims their square in every World they pick in one transaction. A duel market
can register `contracts/HubDeeds.sol` as its land so each side of a duel carries a square from any connected World;
the play page then gets a World picker. The page test also found that a wallet's gas estimate could make a `try`
around `World.Code` run out of gas and lose the winner's World claim; WorldHub, HubDeeds and LandDeeds now revert in
that case. See `worlds/README.md`.

Targets (`mainnet-setup/targets.html`, `contracts/Targets.sol`, `RoomWatch.sol`, `RoomToken.sol`, ours, not
audited): a World's owner posts goals with prizes in their World, in a room they open on Maria's map. Players win with
what is on their own LAU and YUE: reach grows with the room's token in their Yuan, a Charge needs Fomalhaute on their
LAU, and every claim needs Fornax, Tethys and the Zurich room's token. RoomWatch keeps a public record of what each
room holds and flags any drop. See "Targets" in `worlds/README.md`.

The economy (`economy/ECONOMY.md`, design, nothing deployed): how the duel cut, land rent, prizes and liquidity form
one loop, what each of Maria's six minters does (read live, checked on local copies of mainnet) and its real-life
twin, and the numbers for one World from `economy/model.js`.

The Treasury (`contracts/Treasury.sol`, ours, not deployed): the relay pays each duel's 10% cut into it, and it splits
the cut at once by shares fixed when it is made: gas to the relay, rent to LandRent, prizes to PrizeHall, targets in
the host's World, and PulseX liquidity whose pool tokens stay locked. It keeps a public tally of the cut owed against
the cut paid, duel by duel. Tested on a local copy of mainnet with real duels (`economy/rehearse_treasury.js`: 42 of
42 checks, 48 of 48 refusals, with charters). See section 10 of `economy/ECONOMY.md`.

Four more pieces from Maria's code, made to work (ours, not deployed; section 11 of `economy/ECONOMY.md`):
- **What play mints**, checked on a fork: Fornax, Fomalhaute, Eris and Tethys are minted out for good; each move or
  chat mints 1 unit into the player's own LAU; the 1-AFF `Redeem` is far below market.
- **PowerBundle** (`contracts/PowerBundle.sol`): one token for a basket of power tokens, always fully backed (the
  working BAIL).
- **Charters** in the Treasury: its LP bucket pays a chartered pool's liquidity providers (the working Incorporation).
- **LoanDesk** (`contracts/LoanDesk.sol`): loans of power tokens or bundles against collateral, used as power-ups (the
  working AD).
Tested in `economy/rehearse_stock_bundle_loan.js` (22 of 22 checks, 20 of 20 refusals) and `economy/rehearse_treasury.js` (charters, section 14).

## Duel safety: the escrow's own doors (`duel-safety/`)

The escrow is Maria's code and two of its functions are open to anyone: `evaluateAndSettle` and, once a stake's
window is over, `refundEscrow` (which pays the depositor, the gate). The first gate's `refund` only asked the
escrow, so after someone called `refundEscrow` directly both stakes were stuck in the gate. Fixed on 2026-12-19:
the gate pays a stake that is already back from its own balance, and `join` is refused when fewer than 10 blocks of
the window are left. Setup step 8 gives up control of the escrow, so its owner can no longer point it at another
contract. `duel-safety/test_escrow_paths.js` tries every path on a local mainnet copy: old gate 7 passed, 3 failed
(stakes stuck); fixed gate 11 passed, 0 failed; gate v3 16 passed, 0 failed. See `duel-safety/README.md`.

## Prize hall: the daily arcade (`prize-hall/`, `calm-arena/`)

`contracts/PrizeHall.sol` (ours, not deployed, not audited) runs a daily arcade for a market. Players buy a pass for
the day with any listed token (each token's price moves with how much it is used), start a few Calm the Machine runs
on chain (the seed comes from the start block, and once a pass's runs are started the player is done for the day),
play the real game in `mainnet-setup/calm.html`, and hand in won runs on chain. The relay replays each run with the
game's own engine and awards points; settled AFF duels earn points too. The day's prize, in the tokens that make a
player stronger in the duel, is fixed and set aside before anyone plays, and nothing can pay out more. The host keeps
the pass fees. The game is a byte-for-byte copy of Calm the Machine (`calm-arena/game/`, the original repository
untouched). Pages: `mainnet-setup/hall-setup.html` (host), `calm.html` (players), the "Prize hall" panel of
`relay.html` (relay). Rehearsed on a local mainnet copy with real runs and a farmer (32 checks passed, 36 of 36 wrong moves
refused, on gate v3), and the three pages driven in a browser (58 checks passed): `prize-hall/README.md`.

## Items: Maria's property 31 (`zmachine-items/`)

Maria's Z-Machine answers property 31 of an item with the player's balance of the token linked to it, so a token
held is an item carried. The Items panel of `mainnet-setup/play.html` links her Magic Sword, Energy Pack, Fire Key,
Golden Crown and Keycard to Fornax, Eris, Fomalhaute, Tethys and Phobos, and shows each player's wallet and LAU. It
checks every link first, because her Z-Machine lets anyone re-link an item. Rehearsed on a local mainnet copy (35
checks, 6 open doors of her Z-Machine shown) and driven in a browser (19 passed): `zmachine-items/README.md`. It also
records the search for "Rule 31": no numbered rule 31 exists; property 31 is the only 31 that is a game rule.

## TSFI2 engine build (Linux, native)

From `tsfi2-deepseek/`, with `-Werror` relaxed on the command line (no repo file edited):

```
PK='-DTSFI_PROVENANCE_KEY=\"SIG_2026_USLM_AFFIRMED\"'
CF="-Wall -Wextra -Wno-error -std=c11 -D_POSIX_C_SOURCE=200809L -Iinc -I../inc -Isrc -Iplugins -Iplugins/vulkan -Iplugins/window_inc -Iplugins/window_src -Iassets/sd_cpp/include -Isrc/firmware -O3 -g -march=native -flax-vector-conversions -fstack-protector-strong -D_FORTIFY_SOURCE=3 -fPIC $PK"
make -j"$(nproc)" tsfi2 libtsfi2.so CFLAGS="$CF"
gcc -O2 -fPIC -c -o /tmp/ce_memory_shim.o ../own-chain/tsfi2-build/ce_memory_shim.c
LF="-L/usr/local/lib -ljpeg -rdynamic -lwayland-client -lvulkan -Wl,-z,noexecstack -lm -lrt -lpthread -ldl -lstdc++ -lasound -lssl -lcrypto -lpulse-simple -lpulse /tmp/ce_memory_shim.o"
make -j"$(nproc)" VPATH=src bin/cics_cli CFLAGS="$CF" LDFLAGS="$LF"
```

If the system Vulkan headers are too old, append `tsfi2-build/vulkan_core_shim_appended.h` to
`/usr/include/vulkan/vulkan_core.h`. `bin/cics_cli write tsq NAME VALUE` only round-trips key names under
6 characters and values of about 60 characters or less.

## notes/

Earlier write-ups from the same work: the live contract map, the CABS bridge test, the dungeon demo
transcript, the spin-off design. `notes/bridge_harness/*.cjs` contain only the public anvil test keys.
