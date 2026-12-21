# Worlds: one template everyone launches, and a hub that joins them

Anyone can launch their own World from one agreed template: Maria's World, WAR and GWAT with our seven fixes
(`../world-fixes/`), byte for byte the same for everyone. A World can stay on its own, or its owner can connect it to a
hub. Connected Worlds share players: one transaction claims a square in all of them, and a duel market can put
squares from any of them on its duels. Nobody is left out for not running "the" World, because every World is the
same World.

Nothing here has been sent to mainnet or testnet. Every test ran on local copies of PulseChain mainnet.

## How the pieces connect

```
                      the agreed template (5 code fingerprints, printed on world-launch.html)
                                         │ launched by anyone, any number of times
          ┌──────────────────────────────┼──────────────────────────────┐
   World 0 (host's)               World 1 (Ben's)               World C (Cat's)
   WORLD·VITUS·WAR·H2O·GWAT       WORLD·VITUS·WAR·H2O·GWAT       stays on its own
          │ connectWorld (owner only, for good)  │
          └──────────────► WorldHub ◄───────────┘
                             │  checks each World's code against the template it was started from
                             │
     players ── claimEverywhere(square, [0,1,...]) ──► World.Code in each picked World (their own move each time)
                             │
     duel market ── HubDeeds (the gate's land add-on) ── a square from any connected World on each side of a duel
                             │                           the winner takes both deeds and a claim in each World
                       DuelGate (unchanged) ── stakes, moves, 180/20 exactly as before
```

| Piece | Whose | What it does |
|---|---|---|
| WORLD, VITUS, WAR, H2O, GWAT | Maria's, 7 fixes | the template. None has immutables, so every launch has exactly the same code on chain |
| `contracts/WorldHub.sol` | ours | the list of connected Worlds. Started from its first World, whose five code fingerprints become the hub's template. No owner, no switches, no way to leave |
| `contracts/HubDeeds.sol` | ours | the land add-on for a duel market whose land spans a hub: each side of a duel can carry a square from a different World |
| `contracts/HubRent.sol` | ours | land rent for HubDeeds land: LandRent with a World number on each square. The deed holder of a listed square, in any listed World, collects a daily rent after a land win |

The template's fingerprints (keccak256 of each contract's code on chain):

| | |
|---|---|
| WORLD | `0xc8e2db9afb5003e1d5b8b25b1b96a5c096ee210a291342d78f5b140666b5552c` |
| VITUS | `0x0e2975107bf48cb22614a311b4dc6a7c04b64fa97cd57807583c244245c26206` |
| WAR | `0xe4230d15493410346bd7ec89811f4066cdb434eba11a5769455b48c668cd7635` |
| H2O | `0x020bd7cff7ddd4d2adbc6ac6ccfbc967b306631c6ed55a609f5c8978476e5ba4` |
| GWAT | `0xa4fb02cf06ff55f5e6019aa7f14107a89cb9ad481af65d8c5d3c7823e744aa90` |

Anyone can check a deployed contract with `cast keccak $(cast code ADDRESS)`, or read a hub's `WorldCode()`,
`VitusCode()`, `WarCode()`, `WaterCode()` and `GwatCode()`.

## Connecting: the benefit and the risk

- **Optional.** A World works the same on its own. Its owner decides.
- **For good.** A hub has no way to leave, and no owner who could remove a World.
- **You keep your World.** Connecting changes no ownership; the hub has no power over a World.
- **The benefit:** players claim their square in every connected World in one transaction (`worlds.html`), so a
  connected World gets played.
- **The risk:** a duel market that registered HubDeeds lets its players put squares of any connected World on their
  duels; the winner takes that square's deed in that market.

What the hub refuses (each tested): a non-owner; a WAR or GWAT from another World; a VITUS or H2O that is not the
World's own; a World of different code (even the same source compiled with other settings); a World pointed at
another game (another CHEON, META or MAP); connecting twice; an empty name or one over 40 bytes.

## The pages (`../mainnet-setup/`)

| Page | Who | What |
|---|---|---|
| `world-launch.html` | anyone | 1. launch a World (5 transactions, or 1 with the World launcher), or bring one you launched before, checked against the template. 2. start a new hub with it, or connect it to the hub in the link (`?hub=`), after naming it and ticking that connecting is for good. 3. for a duel market host: deploy HubDeeds for your gate and register it as the market's land. 4. optional: land rent across the hub (HubRent, the room's square in every World), registered on the gate; a World that joins later is added with one button |
| `worlds.html` | players | the hub's Worlds, each square's height and your Buzz per World; tick Worlds and claim in all of them at once, with a free check first |
| `targets.html` | players and builders | targets on the hub, with a free check and a try; rooms with their record and withdrawals; builders open a room and post targets (see Targets below) |
| `play.html` | players | unchanged for a one-World market. In hub mode a World picker on the Territory card chooses the World to see and play, and each duel shows both sides' squares. With HubRent the card shows that World's rent and the deed holder collects it |
| `relay.html` | the host | the land rent panel reads HubRent as it reads LandRent: set a rent per token, stock it, take back stock nobody is owed |

Build the two new pages with `node build_world_pages.js <world build dir> <combined json> <launcher json>`: DuelGate, LandDeeds,
WorldHub, HubDeeds and HubRent compiled together, and WorldLauncher with its runtime code.

## Gas (rehearsal, mainnet copy)

| Action | Gas | PLS at 855,696 gwei |
|---|---:|---:|
| Launch a World (5 transactions) | 17,651,726 | about 15,100 |
| Launch a World with WorldLauncher (1 transaction) | 16,723,492 | about 14,300 |
| Start a hub | 1,904,106 | about 1,630 |
| Connect a World | 208,103 | about 180 |
| Claim in 2 Worlds at once | about 4.8M | about 4,100 |
| HubDeeds for a market + register | 1,330,661 + 52,740 | about 1,180 |
| HubRent for a market (2 squares) + register | 2,306,098 + 52,763 | about 2,020 |
| Add a World's square to HubRent | 124,245 | about 106 |
| Put a square on a duel | about 160,000 to 200,000 | about 150 |
| Winner claims 2 squares | 4,992,457 | about 4,270 |

## A fix made on the way: a claim can no longer lose a World claim to low gas

Found by the page test. WorldHub, HubDeeds and our older LandDeeds call `World.Code` inside `try`, so one World
refusing does not stop the rest. A wallet estimates gas as the least that does not fail, and a `try` that runs out
of gas does not fail the call. So the estimate came out too low: the last World ran out of gas and was skipped as
"refused", and in the two deeds contracts the winner's one World claim was marked used. All three now check, after
a World's call fails, whether it ran out of gas, and revert the whole call if so. (The check was first "less than
1/32 of the gas left". That was too loose: each call level keeps back 1/64 of its gas, and World nests several calls,
so running out deep inside it can leave more than 1/32 behind. On a later copy of mainnet a call at exactly the
wallet's estimate skipped World 1 that way. All three contracts now use 1/4, which covers up to 16 levels.) A wallet's estimate therefore covers every World as the chain stands when it estimates, and the pages
send that estimate plus a quarter. If the chain moves before the claim lands and a World now needs more gas, the
claim reverts with "not enough gas": only the fee is lost, never the claim, and the player sends it again. Tested
both ways: too little gas reverts with "not enough gas", and a call at exactly the estimate goes through with the
same results as one with 30 million gas.

## The World launcher contract: a whole World in one transaction

`../contracts/WorldLauncher.sol` (ours) does in one call what `world-launch.html` does in five: it builds WORLD, runs
its Genesis (VITUS), builds WAR, runs its Genesis (H2O), and builds GWAT, from the same bytes as the page. The
wallet that calls `launch()` ends up owning WORLD, WAR and GWAT, exactly as after the page: the launcher adds the
caller as an owner of each, then takes itself off. VITUS stays owned by WORLD and H2O by WAR, as in Maria's code.
The origin mints go to the calling wallet. The launcher has no owner and no switches, holds no tokens and owns
nothing it built. It does not connect the World to a hub: the owner does that from their own wallet, as today.

The template is too big to sit inside one contract, so the launcher keeps it in four code stores it makes itself
(WORLD, WAR, GWAT in two halves). Each part is loaded once with `put(part, code)`. Anyone can load a part, and the
launcher takes only the template's exact bytes: each part is checked against its keccak256 in the contract.

| Step | Gas (mainnet copy) | PLS at 855,696 gwei |
|---|---:|---:|
| Deploy the launcher (once) | 1,007,684 | about 860 |
| Load the four parts (once) | 4,593,304 + 4,054,845 + 2,899,942 + 2,904,966 | about 12,400 |
| `launch()`, per World | 16,723,492 (block limit 45M) | about 14,300 |

Tested in `rehearse_launcher.js`: the code is refused if one byte differs or the part is wrong, and a loaded part
cannot be replaced. Two launches by two wallets: each wallet owns its own World and the launcher owns nothing.
All five code fingerprints match a World built the page's way, and WorldHub connects it from its owner.

On the page: step 1 of `world-launch.html` has "Or launch it in one transaction with the World launcher". The page
uses a launcher only if its code is exactly the page's (keccak256 of its runtime code; it has no immutables, so every
copy is the same) and its four part hashes are the page's template bytes. With no launcher named, anyone can deploy
one and load its four parts from the page; that is done once on mainnet, for everyone. After that a launch is one
transaction. The page then checks the World as it checks any World: the template's five fingerprints, wired to each
other, owned by this wallet, and not owned by the launcher. The link the page gives for the hub also names the
launcher (`world-launch.html?hub=...&launcher=...`), and such a link opens the panel by itself.

Tested on a fresh mainnet copy (`test_launcher_page.js`, output in `../retest/launcher-page/`): 25 of 25, no page
errors. Maria's CHEON named as a launcher is refused. Dan deploys a launcher from the page and loads the four parts.
Ben launches in one transaction: all five steps show done, he owns WORLD, WAR and GWAT, and the launcher owns none.
He starts a hub with that World, and the hub's fingerprints equal the launched World's. Cat follows the hub link,
launches in one transaction, and connects as World 1.

![The World launcher on the launch page](world_launcher_page.png)

## Targets: goals with prizes in a builder's World

A World gets played when there is something to win in it. A World's owner posts a **target**: a square near one of
the rooms on Maria's map, sometimes with a Charge to reach or a Yuan to enter, and a prize they stock. Players win it
with what they hold on their own LAU and YUE, so the power tokens decide who can win. Nobody deposits anything to play,
and nothing is sold.

### What Maria's live code does (checked on a mainnet copy)

| Finding | What it means for a target |
|---|---|
| Yuan of a token = wallet + 10 x LAU + 40 x YUE (`CHOA.Yuan`, every read matched) | Tokens on your YUE count most. They stay there for good: a YUE has no withdraw |
| Reach: her live META computes Yeo = Iota / Chao. Her source divides the other way; 21 of 21 traced calls match the live way | Iota grows with your Yuan of the room's token; Chao is your Charge in the Zurich room (Phobos), below your Fomalhaute. The room's token widens your reach, and Fomalhaute narrows it |
| Every World claim needs Fornax on your LAU, Tethys, and the Zurich room's token in your Yuan | Her range is worked out in Phobos from all three. With none of any one of them it is 0, and the claim divides by zero (found by this rehearsal: the probe's players all held Fornax) |
| Charge = b^e mod m, with m = the Fomalhaute on your LAU | A Charge of N needs more than N Fomalhaute on your LAU. Charge and reach pull opposite ways |
| A GWAT room refuses Withdraw, but no move can be played in one (Su fails) | A builder's playable room is a map room: `MAP.New(token)` |
| `MAP.New` makes the token's `owner()` the room's owner. A personal minter's token has no `owner()` | We launch a plain RoomToken that names its builder |
| A room's owners can withdraw its tokens if they are in the game (a LAU). Each withdrawal is logged on the room (`Withdrawal`) | Withdrawals can't be stopped, only shown. That is RoomWatch's job |

Sources: `probe_reach.js` / `probe_reach.out.txt` (19 of 19) and `rehearse_targets.js` / `rehearse_targets.out.txt`.

### The pieces (`../contracts/`, ours)

| Contract | What it does |
|---|---|
| `RoomToken.sol` | a plain token with `owner()` = its builder. Fixed supply, all to the builder; no mint, no fees |
| `Targets.sol` | one per hub. A World's owner posts targets in their World; the prize is held here until the end; a player wins in one transaction from their own wallet (their move in the room if a Charge is asked, then a claim on the target square). Each wallet wins a target once. After the end the builder takes back what was not won. No owner, no fee |
| `RoomWatch.sol` | a public record of what a room holds (Eris, Fornax, Tethys). Anyone can record a room, and every win records it. Any drop since the last record is flagged for good and restarts the room's "steady since" clock. Holds nothing, no owner |

### How it runs

```
Builder ── RoomToken ── MAP.New ──► their room on Maria's map ◄── list a rate, stock Eris (the base), Fornax, Tethys
   │                                   ▲  players buy the room's token at the rate, onto their LAU or YUE
   └── approve prize + post ──► Targets (one per hub): World, room, square, Charge?, Yuan?, winners, 1 hour to a year
                                   ▲
Player ── free check, then try ────┘  one tx: Su in the room (if a Charge) + World.Code on the square
                                      ──► prize to the player's wallet, and RoomWatch records the room
After the end: the builder closes the target and takes back what was not won
```

| To win | You need |
|---|---|
| any target | Fornax on your LAU, Tethys, and the Zurich room's token in your Yuan |
| a square N away | a reach of at least N this roll: the room's token in your Yuan (your YUE counts 40 x), little Fomalhaute |
| a Charge of N | more than N Fomalhaute on your LAU, and a lucky roll |
| a Yuan to enter | that much of the named token, counted wallet + 10 x LAU + 40 x YUE |

### What RoomWatch flags, and what it does not

- Flagged for good: any drop in a room's Eris, Fornax or Tethys between two records. That covers owners' withdrawals
  and players selling the room's token back.
- Not flagged: tokens taken out and put back between two records. Maria's room still logs each owner's withdrawal,
  and `targets.html` lists the last 7 days of them.
- Additions are never flagged.

### The page: `../mainnet-setup/targets.html?hub=<hub>&targets=<targets>`

- Players: your Fomalhaute, Fornax and Yuans, with a warning if a claim can't work. Then the hub's targets, each with
  a free check and a try. The check explains a "no" in plain words: out of reach this roll, Charge too low (or never
  reachable with what is on your LAU), Yuan too low, or a missing Fornax, Tethys or Zurich token. The rooms panel
  shows what each room holds, its rates, its RoomWatch record, Maria's withdrawal log and your reach there this block.
  It also has a button to record the room and a form to buy its token onto your wallet, LAU or YUE.
- Builders: launch a RoomToken, open its room, list a rate, put tokens on it, post targets, and close ended ones.
- Anyone, once per hub: deploy RoomWatch and Targets, then share the link.
- There is no re-roll button. `CHO.React` is public, so every move anyone makes changes the roll; the page says to
  check again.

Build it with `node build_targets_page.js <combined json>` (solc 0.8.21 over Targets, RoomWatch and RoomToken).

### Gas (rehearsal, mainnet copy; PLS at 855,696 gwei)

| Action | Gas | PLS |
|---|---:|---:|
| RoomWatch + Targets for a hub (once) | 725,898 + 1,859,255 | about 2,210 |
| RoomToken | 511,896 | about 440 |
| Open the room (`MAP.New`) | 3,013,550 | about 2,580 |
| List a rate / put tokens on the room | 51,846 / 51,514 | about 45 each |
| Post a target (plus an approval) | 476,287 to 510,377 | about 410 to 440 |
| A try that wins | 2,780,476 to 3,116,580 | about 2,380 to 2,670 |
| Buy the room's token (Maria's `Purchase`) | 76,550 to 98,450 | about 66 to 84 |
| Record a room | 65,894 to 146,650 | about 56 to 125 |
| Close a target | 35,155 to 48,280 | about 30 to 41 |
| An owner's withdrawal (Maria's `Withdraw`) | 223,292 to 245,192 | about 191 to 210 |

A free check costs nothing. A try that would fail is stopped by the page before anything is sent; one that fails
because the roll moved before it landed costs its gas.

### Limits of targets

- A builder can pull Eris out of their own room to make a Charge target harder, then take back the prize at the end.
  RoomWatch flags the pull and the page shows it, but nothing stops it. Players should check a room's record first.
- Anyone can re-roll, so a target goes to whoever holds the right mix and tries first.
- Prize tokens that take a fee on transfer are refused.
- The page lists withdrawals for the last 7 days only (a public node limits how far back a log read goes).

## Land rent across the hub (HubRent)

LandRent pays rent on one World's land. A market whose land is HubDeeds has squares in many Worlds, so it needs a
rent that knows which World each square is in. `HubRent` is LandRent with one change: a square is (World, latitude,
longitude), and a claim checks the holder of that square in that World. Everything else is LandRent's, unchanged:

- The host lists squares (at most 16) and sets a rent per token (at most 8). The host stocks the tokens. A deed
  holder who won the square in a duel collects that day's rent, every day, for a set number of days after the win.
  A void or refunded duel earns nothing. The host can take back only stock nobody is owed.
- The host can add a square for a World that joined the hub later (`addSquare`). It earns rent from the next day,
  so nobody collects on a square added the same day.
- A square in a World the rent does not list earns nothing, and the play page says so.
- It keeps LandRent's views (`rent`, `free`, `squareCount`, `currentDay`, `roll`), so the Treasury tops it up
  exactly as it tops up LandRent.

On the launch page this is step 4. The page deploys HubRent with the room's own square in every World on the hub
(up to 16), registers it on the gate, and later adds each World that joins. It also recognises a HubRent already
on the gate. The host sets the rent and stocks it on the relay desk.

Rehearsed on a mainnet copy, then through the pages (`../retest/hubrent/`):

- The rehearsal: 14 of 14 checks and 23 of 23 refusals (24 of 24 on a later block, when the other player won the
  World duel and its old winner also tried to collect after losing the deed). Rent was paid on day 0 for the squares won in duels.
  The same latitude and longitude in another World was refused, and so was a void duel. A World added later earned
  from the next day. A duel with a square on each side paid both. The rent stopped when its days ran out. The
  Treasury topped it up as it tops up LandRent. Every token balance matched to the wei.
- The pages: 29 of 29, no page errors. On the launch page, HubRent was deployed and registered, then World 3 was
  added when it joined. On the relay desk, the rent was set and stocked, and another wallet could only read. On
  the play page, the winner collected; the World without rent said so; and the loser was told only the deed holder
  collects.

![HubRent on the launch page](hub_rent_launch.png)

## Tests

| Run | Result |
|---|---|
| `rehearse_worlds.js` (contracts, 3 launches, hub, claims, 3 land duels) | 15 of 15 checks, 25 of 25 refusals |
| `test_world_pages.js` (launch page, Worlds page) | 36 of 36 |
| `test_play_hub.js` (play page in hub mode, relay desk) | 16 of 16 |
| Land, rent and every-feature suites rerun with the fixed LandDeeds | all pass (`../retest/v3/`, `../together/`) |
| `probe_reach.js` (Yuan, reach over many rolls, a builder's room, a GWAT withdraw) | 19 of 19 |
| `rehearse_targets.js` (RoomToken, room, RoomWatch, Targets, wins, flags, closing) | 17 of 17 checks, 16 of 16 refusals |
| `test_targets_page.js` (targets page: setup, builder, players, rooms, the end) | 36 of 36 |
| `rehearse_launcher.js` (WorldLauncher: loading the code, two one-transaction launches, ownership, fingerprints, hub) | 31 of 31 checks, 7 of 7 refusals |
| `rehearse_hub_rent.js` (HubRent after the worlds rehearsal: rent across Worlds, a World added later, expiry, the Treasury) | 14 of 14 checks, 23 or 24 refusals (one depends on who wins) |
| `test_hub_rent_pages.js` (launch page step 4, relay desk, play page in hub mode) | 29 of 29 |
| `test_launcher_page.js` (the World launcher from the launch page: deploy, load, two launches, a hub) | 25 of 25 |

Run them on a fresh local copy: `rehearse_worlds.js WORLD_BUILD HUB_JSON SOLC MODIFIED_WORLD_JSON OUT_JSON`, then
`test_world_pages.js OUT_JSON HUB_JSON SOLC RPC`, then `test_play_hub.js OUT_JSON RPC` (the last needs Dan's World
from the second). Targets: `rehearse_targets.js WORLD_BUILD REACH_JSON OUT_JSON`, then
`test_targets_page.js OUT_JSON RPC` on the same copy. The probe: `probe_reach.js WORLD_BUILD ROOMTOKEN_JSON [ROLLS]`. The launcher:
`rehearse_launcher.js WORLD_BUILD LAUNCHER_JSON` (WorldLauncher.sol and WorldHub.sol compiled together). Hub rent, after
the worlds rehearsal on the same copy: `rehearse_hub_rent.js OUT_JSON HUB_JSON HUBRENT_JSON ECO_JSON RENT_JSON`, then
`test_hub_rent_pages.js RENT_JSON HUB_PAGES_JSON WORLD_BUILD SOLC RPC`. The launcher page, on a fresh copy:
`test_launcher_page.js RPC`.

## Limits

- Only the template. A modified World (Clad's, for example) cannot join a hub of this template; it could start a
  hub of its own.
- One HubRent lists at most 16 squares and 8 tokens. A World that joins later earns rent only once the host adds
  its square, and only from the next day.
- A gate takes one land add-on, for good: a market that registered LandDeeds cannot switch to HubDeeds.
- World refuses some claims on some blocks (a division inside Maria's META hits zero); the pages say so, and the
  next move changes it.
- Not audited.
