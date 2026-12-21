# How it all fits together, and the launch checklist

One page for the whole thing as it stands (gate v4). Details are in the folder READMEs linked
below. Nothing here has been sent to mainnet or testnet; every test ran on local copies of PulseChain mainnet.

## The pieces

| Piece | Whose | On mainnet today | What it does |
|---|---|---|---|
| CHEON, SEI, CHAN, XIA, the rooms (QINGs), the LAU factory, PKMinter | Maria's | yes, live | a move is `CHEON.Su(room)`; it returns the Charge. Players' LAUs and usernames. The market token is registered through PKMinter |
| Market token | made by you through Maria's PKMinter | made at setup | the register: you are level 255, the relay 5, the gate 5, players 1. Your payout promises (`ho`) and the posted results live on it. It never holds money |
| Z-Machine | Maria's, unmodified | deployed at setup | the escrow's judge slot; setup points the escrow at the gate instead. Its property 31 turns a token held into an item carried: the play page's Items panel links the five power tokens to her items and shows them (`zmachine-items/`). Open to anyone: it must never hold a token or be approved |
| Escrow (`CABSMarketMachine`) | Maria's, unmodified | deployed at setup | holds the stakes, releases 90% to the gate and pays its 10% fee to whoever settles (the relay). Setup gives up control of it for good |
| Gate (`contracts/DuelGate.sol`) | ours, v4 | deployed at setup | the hub: takes stakes, locks each loadout when the relay accepts, records moves, checks every result, sends refunds, and lists the add-ons. Optional high tables (a rank needed for bigger stakes) and home turf (up to +10% for defending your own square): `gate-v4/README.md` |
| LandDeeds (with Maria's World, WAR, GWAT, plus 7 fixes) | ours + Maria's | add-on | the room's square can be put on a duel; the winner takes the deed |
| LandRent | ours | add-on | you stock tokens; the deed holder collects a daily rent for a few days after each land win |
| PowerLog | ours | add-on | a sealed power-up per duel: it only logs, no token moves; the boost multiplies the Charge |
| PrizeHall (with Calm the Machine) | ours + your game | add-on | daily arcade: a pass bought with tokens, runs on chain seeds, prizes from stock you set aside |
| WorldHub | ours | optional, anyone starts one | joins Worlds launched from the one template; a player claims a square in many Worlds in one transaction. No owner, no leaving |
| HubDeeds | ours | add-on, instead of LandDeeds | a market's land across a hub: each side of a duel can carry a square from a different World |
| HubRent | ours | add-on, instead of LandRent | land rent for land across a hub: a square is a World and a spot, and its deed holder collects as with LandRent |
| RoomToken | ours | optional, any builder | a plain token that names its builder, so Maria's `MAP.New` opens a room they own (a personal minter's token has no owner) |
| Targets | ours | optional, one per hub | a World's owner posts goals with prizes in their World: a square, a Charge, a Yuan to enter. Players win with what is on their own LAU and YUE |
| RoomWatch | ours | optional, with Targets | a public record of what each room holds; any drop is flagged for good |
| Treasury (`contracts/Treasury.sol`) | ours | optional, one per market, not deployed | the relay pays each duel's cut into it; it splits the cut by fixed shares into gas, land rent, hall prizes, targets and locked PulseX liquidity, and shows the cut owed against the cut paid, duel by duel. Its LP bucket can also pay a pool you charter (1 to 366 days, at most 2% of the pool's side a day), which pays every liquidity provider of that pool |
| PowerBundle (`contracts/PowerBundle.sol`) | ours | optional, anyone makes one, not deployed | one token for a fixed basket of power tokens: made by handing in the basket, unmade by handing the bundle back. No owner, no fee. PowerLog can list it as one power-up |
| LoanDesk (`contracts/LoanDesk.sol`) | ours | optional, one for everyone, not deployed | lenders offer tokens or bundles for AFF collateral and a daily fee; borrowers use them as power-ups and repay; a lender keeps the collateral of a loan not repaid. No owner |

| Page | Who opens it | Link |
|---|---|---|
| `setup.html` | you, once | served from your computer |
| `relay.html` | you and your relay wallet | `relay.html?gate=<gate>` |
| `play.html` | players | `play.html?gate=<gate>` |
| `land-setup.html`, `hall-setup.html` | you, once each | served from your computer |
| `calm.html` | players | `calm.html?gate=<gate>` |
| `world-launch.html` | anyone with a World, once | `world-launch.html?hub=<hub>` to connect to a hub |
| `worlds.html` | players | `worlds.html?hub=<hub>` |
| `targets.html` | players and builders | `targets.html?hub=<hub>&targets=<targets>` |

Every page reads the market from the gate: its rules, its stake tokens and every add-on. Links carry only the gate
address. A `market.json` next to the pages makes your site refuse a link to any other gate.

## How a duel runs

```
Player A ──approve + stake──▶ GATE ──▶ ESCROW (Maria's)          stakes sit here
Player B ──approve + join───▶ GATE ──▶ ESCROW
You ──────ho(promise 90%)───▶ MARKET TOKEN
Relay ────open(duel, promise)▶ GATE                                checks promise, LAUs, time left; move window starts
Player A ──move────────────▶ GATE ──Su(room)──▶ CHEON (Maria's)    Charge recorded on chain
Player B ──move────────────▶ GATE ──Su(room)──▶ CHEON
Relay ────post(winner)──────▶ GATE                                  checks the recorded moves
                              GATE ──▶ ESCROW: 180 to the gate ──▶ winner;  20 fee ──▶ relay ──send cut──▶ you
No result in time:            anyone ──refund──▶ GATE ──▶ each player gets their own stake back, no fee
```

With add-ons on the same duel: the square can be on it (LandDeeds), either player can seal a power-up before
moving and open it after (PowerLog), the deed holder collects rent the next day (LandRent), and the next day the
desk records the duel for the arcade's points (PrizeHall).

## Where the money goes

| Flow | Path | Who can move it |
|---|---|---|
| Stakes | player → gate → escrow → 90% to the winner, 10% to the relay → you | only the relay's post, checked by the gate; or each player's own refund after the refund window |
| Your cut | 10% of the pot, in the stake token | fixed in the gate: the promise must equal 90% of the pot or the relay cannot accept |
| Land | no money; the deed changes hands | the duel's winner claims it |
| Land across a hub | no money; each side's deed goes to the winner | the duel's winner claims both |
| The cut, with a Treasury | relay → Treasury (`payFor`, on `treasury.html`) → GAS to the relay, RENT to LandRent or HubRent, ARCADE to PrizeHall, TARGETS to targets, LP into PulseX pools | anyone releases gas, rent and arcade, only where they are fixed to go and only up to what is needed; you post targets and add liquidity; the pool tokens never leave |
| Rent | your stock in LandRent → the deed holder | the holder collects; you can take back only stock not set aside |
| Power-ups | nothing moves | PowerLog only logs; tokens stay in the player's wallet and LAU |
| Bundles | basket → PowerBundle → bundle to the maker; bundle back → basket back | whoever holds the bundle; nobody else |
| Loans | lender's tokens → LoanDesk → borrower; borrower's collateral → LoanDesk; fee → lender at once | the borrower (or anyone) repays; the lender claims the collateral only after the due time |
| Charters | Treasury LP bucket → a chartered PulseX pool (no pool shares made) | you pay, within the charter, the day's cap and the price bounds; every share of the pool is paid |
| Arcade passes | player → PrizeHall; you withdraw the fees | you |
| Arcade prizes | your stock in PrizeHall → players by points | players claim after the day; nothing pays out more than was set aside |
| Target prizes | a builder's stock in Targets → each winner | the winner, by winning; the builder takes back only what was not won, after the end |
| A builder's room | its tokens sit on Maria's room | its owners can withdraw them (if in the game); RoomWatch flags it and the room logs it |

## Who is trusted, for what

- **The relay**: to post at all, and on time. It cannot pay a winner who did not move or had the lower Charge. With
  power-ups registered, inside the 1.5x band the gate relies on the desk's reading of the boosts. If it never posts,
  players refund after the refund window.
- **You, the host**: you set the rules once at setup and cannot change them later. You cannot touch stakes. You can
  never swap an add-on once registered. You do keep the 10% cut and the pass fees: say so to players.
- **Maria's contracts**: live and unmodified, except World, WAR, GWAT, VITUS and H2O, which carry the seven
  numbered fixes (`world-fixes/fixes.diff`).
- **Our contracts**: reviewed independently (`review/README.md`), tested on local copies, not audited.
- **Maria's Z-Machine**: trusted for nothing. Anyone can re-link its items, send out what it holds and pull from a
  wallet that approved it. The play page checks every item link and shows the right numbers either way; no money
  path reads it.

## What has been tested

Every suite on fresh local copies of mainnet with gate v4, rerun after hub rent, the Treasury page and the
launcher panel were added: `retest/README.md`. In short: the gate alone 94 checks; the v4 pages 14; escrow paths 16;
setup page 8 of 8 steps; relay desk 50; play page 42; land 26 + 23 + 18 (and 3 of 3 home turf reads); rent 12 + 34;
power-ups 16 + 47; prize hall 32 checks and 36 refusals; arcade pages 59; one market with every add-on 28; Worlds
and the hub 17 checks and 25 refusals, their pages 36, the play page in hub mode 16; hub rent 14 checks and 24
refusals, its pages 29; the Treasury 42 checks and 48 refusals, its page 42; the World launcher page 25; bundles and
loans 22 and 20; items 19; the LAU retry 6. Earlier, on gate v3: the reach probe 19; targets 17 checks and 16
refusals, their page 36 (`worlds/README.md`); items (property 31) 35 checks with 6 open doors shown
(`zmachine-items/README.md`).
Nothing failed. A few counts move by one or two from block to block, because some checks only run when the dice give
them something (H2O to take out, a won arcade run to hand in). The first gate v4 run found two things: identical
holdings can tie exactly (the dev's Charge), and the World claim gas guard in LandDeeds, HubDeeds and WorldHub was
too small; it is now 1/4 of the gas sent.
Not tested: a real wallet extension, and real mainnet.

## Still open (decide before real stakes)

From `review/README.md`:

1. The second player to move can see the first player's Charge. Mostly closed by gate v4: loadouts and power-up
   seals are locked when the relay accepts. Left: the second player can still choose not to move, and anyone can
   reroll their Entropy through the dev's public `CHO.React` before moving. The cap limits what that gains.
2. The host can shorten the power-up reveal window in the middle of a duel; a very late opening might be refused.
3. Duel ids can be taken first by someone else (at the cost of a real stake).
4. A site without `market.json` trusts whatever gate a link names.
5. The relay can choose not to post (players then refund).
6. An optional extra check on World fix 7 was not added.
7. Not audited.
8. A builder can pull tokens out of their own room to make a Charge target harder. RoomWatch flags it; nothing
   stops it.
9. Maria's Z-Machine has no owner check (`zmachine-items/README.md`): anyone can re-link an item. The play page
   flags it and anyone can put it back. Her command parser is too big for mainnet, so her text-adventure commands
   do not run there.

## Launch checklist

In order. Nothing goes to mainnet until you decide to send it from your own wallet.

**Before building**

- [ ] Check whether a staked game with a host cut counts as gambling where you and your players live.
- [ ] Accept what is left of the second-mover issue (open item 1: the Entropy reroll), or keep stakes small.
- [ ] Get an outside audit of `DuelGate`, `LandDeeds`, `LandRent`, `PowerLog` and `PrizeHall` (and `Treasury`,
      `PowerBundle` and `LoanDesk` if you use them), or keep stakes small until you do.
- [ ] Write the plain-words notice for players: you keep 10% of each pot (and the pass fees), the market token and
      the five tokens are game items, not investments, prizes are game tokens. Never send tokens to the Z-Machine
      or approve it, and never approve Maria's Diyat tax or 6502 contracts (`dig/README.md` section 6).

**Wallets**

- [ ] Main wallet (the market creator) with its own LAU and PLS for about 5,600 PLS of setup gas (more with
      add-ons).
- [ ] A separate relay wallet with PLS. It never plays and never calls `ha()`.
- [ ] Two small test player wallets for the first duel.

**Build** (from your own wallet; PLS at the gas price measured once, it moves)

- [ ] `setup.html`: the eight steps (8,997,016 gas, about 5,600 PLS). Choose the refund window, room, move window
      and stake token carefully: they are fixed for good. Keep `addresses.json`.
- [ ] Optional, each once, for good: land (`land-setup.html`, 18,826,212 gas, about 11,800 PLS), land rent, power-ups
      (relay desk), arcade (`hall-setup.html`).
- [ ] Optional, instead of one-World land: launch a World from the template (`world-launch.html`, 17,651,726 gas in five
      transactions, or 16,723,492 in one with the World launcher once its code is on mainnet: deploy 1,007,684 and
      load 14,453,057, once for everyone), start a hub or join one (connecting is for good), and register HubDeeds as
      your market's land (1,483,775 gas). Land rent across the hub is step 4 of the same page (HubRent, 2,306,098 gas,
      plus 52,763 to register; 124,245 for each World that joins later).
- [ ] Optional, once per hub: RoomWatch and Targets (`targets.html`, 2,585,153 gas). Builders then open their rooms
      and post targets from the same page.
- [ ] Optional, once per market: the Treasury (`treasury.html`, 4,659,215 gas). Set rent and the hall's prize in the
      stake token first, choose the shares for your stake (`economy/ECONOMY.md`, sections 4 and 10), and make it an
      owner of your World if it is to post targets.
- [ ] Optional: link the five items from the Items panel of `play.html` (five transactions, about 44,000 gas
      each, about 140 PLS in all).
- [ ] Optional: a PowerBundle (1,534,217 gas) for a basket you choose, listed in PowerLog; a LoanDesk (1,557,955 gas)
      if anyone will lend. Set loan collateral well above the bundle's value (`economy/ECONOMY.md`, section 11).
- [ ] Put `play.html`, `duel-common.js`, `arena.js`, `ethers.umd.min.js` and `market.json` online (plus `calm.html`,
      `arena.css` and `calm-arena/` for the arcade).

**First run, yourself**

- [ ] Declare a promise. Play one duel between your two test wallets at the smallest stake and check 180/20 was
      paid and the cut reached you.
- [ ] Play one duel nobody finishes and check both stakes come back after the refund window.
- [ ] If you added them: put the square on a duel, seal a power-up, collect a day's rent, buy a pass and play one
      arcade run.

**Open it**

- [ ] Share the link with the notice above.
- [ ] Keep the relay desk open while people play: accept, post, send the cut (with a Treasury, the relay pays the
      day's cuts in on `treasury.html` instead). Check the hall a few times a day.
