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
| `world-launch.html` | anyone | 1. launch a World (5 transactions), or bring one you launched before, checked against the template. 2. start a new hub with it, or connect it to the hub in the link (`?hub=`), after naming it and ticking that connecting is for good. 3. for a duel market host: deploy HubDeeds for your gate and register it as the market's land |
| `worlds.html` | players | the hub's Worlds, each square's height and your Buzz per World; tick Worlds and claim in all of them at once, with a free check first |
| `play.html` | players | unchanged for a one-World market. In hub mode a World picker on the Territory card chooses the World to see and play, and each duel shows both sides' squares |

Build the two new pages with `node build_world_pages.js <world build dir> <WorldHub+HubDeeds combined json>`.

## Gas (rehearsal, mainnet copy)

| Action | Gas | PLS at 855,696 gwei |
|---|---:|---:|
| Launch a World (5 transactions) | 17,651,726 | about 15,100 |
| Start a hub | 1,904,106 | about 1,630 |
| Connect a World | 208,103 | about 180 |
| Claim in 2 Worlds at once | about 4.8M | about 4,100 |
| HubDeeds for a market + register | 1,330,661 + 52,740 | about 1,180 |
| Put a square on a duel | about 160,000 to 200,000 | about 150 |
| Winner claims 2 squares | 4,992,457 | about 4,270 |

## A fix made on the way: a claim can no longer lose a World claim to low gas

Found by the page test. WorldHub, HubDeeds and our older LandDeeds call `World.Code` inside `try`, so one World
refusing does not stop the rest. A wallet estimates gas as the least that does not fail, and a `try` that runs out
of gas does not fail the call. So the estimate came out too low: the last World ran out of gas and was skipped as
"refused", and in the two deeds contracts the winner's one World claim was marked used. All three now check, after
a World's call fails, whether it ran out of gas (it then leaves at most 1/64 of the gas behind) and revert the whole
call if so. A wallet's estimate therefore covers every World as the chain stands when it estimates, and the pages
send that estimate plus a quarter. If the chain moves before the claim lands and a World now needs more gas, the
claim reverts with "not enough gas": only the fee is lost, never the claim, and the player sends it again. Tested
both ways: too little gas reverts with "not enough gas", and a call at exactly the estimate goes through with the
same results as one with 30 million gas.

## Tests

| Run | Result |
|---|---|
| `rehearse_worlds.js` (contracts, 3 launches, hub, claims, 3 land duels) | 15 of 15 checks, 25 of 25 refusals |
| `test_world_pages.js` (launch page, Worlds page) | 36 of 36 |
| `test_play_hub.js` (play page in hub mode, relay desk) | 16 of 16 |
| Land, rent and every-feature suites rerun with the fixed LandDeeds | all pass (`../retest/v3/`, `../together/`) |

Run them on a fresh local copy: `rehearse_worlds.js WORLD_BUILD HUB_JSON SOLC MODIFIED_WORLD_JSON OUT_JSON`, then
`test_world_pages.js OUT_JSON HUB_JSON SOLC RPC`, then `test_play_hub.js OUT_JSON RPC` (the last needs Dan's World
from the second).

## Limits

- Only the template. A modified World (Clad's, for example) cannot join a hub of this template; it could start a
  hub of its own.
- Land rent does not work with HubDeeds yet (the play page says so).
- A gate takes one land add-on, for good: a market that registered LandDeeds cannot switch to HubDeeds.
- World refuses some claims on some blocks (a division inside Maria's META hits zero); the pages say so, and the
  next move changes it.
- Not audited.
