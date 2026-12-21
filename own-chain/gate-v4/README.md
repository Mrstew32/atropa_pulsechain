# Gate v4: loadouts locked at acceptance, high tables, home turf

`../contracts/DuelGate.sol` is now v4. It adds three things to v3. Stakes, escrow, refunds, relay-only posting,
the 180/20 payout and the add-on slots all work as before. Nothing has been sent to mainnet or testnet; every test
ran on local copies of PulseChain mainnet (anvil fork, chain 31337).

## Why: the second player could load up after seeing the first move

A move is the dev's `CHEON.Su(room)`. Its Charge is worked out from balances, not from luck:

```
Charge = b ^ e mod m
  b = Eris in the room / the room's Entropy        (QI.ReactWaat)
  e = room QING on the player's LAU / the player's Entropy   (MAI.React)
  m = Fomalhaute on the player's LAU               (XIA.Charge, the ceiling: Charge < m)
```

In v3 the player who moved second could see the first Charge on chain, then add Fomalhaute (or other tokens) to
their LAU and move. The review's open item 1 was this. v4 closes it in three ways:

| Rule | What the gate does |
|---|---|
| Loadout lock | When the relay accepts (`open`), the gate notes the Fomalhaute on each player's LAU (`locks[duelId]`). A move counts at most that, less one smallest unit. Anything added after acceptance does not count. |
| Cap, not refusal | A move above the cap still goes through and counts at the cap (`ChargeCapped` logs both numbers). So nobody can block a move by sending dust to someone's LAU. |
| Seals close at acceptance | PowerLog now takes seals only before the relay accepts (gate states 1 and 2). Both power-up choices are fixed before anyone can move. |

**What is still open:** the dev's `CHO.React` is public, and every `GetUser` call refreshes a player's Entropy from
it. So a player can still reroll their own Entropy before moving. That is her live code and nobody can stop it.
The cap makes a reroll worth less, because the Charge can never pass the Fomalhaute that was locked in.

## High tables (optional)

A market can say "stakes of N or more need rank R". The rank is a token the host names, such as a PersonalMinter
token on Fornax. A player's rank is what they hold in their wallet plus their LAU.

- Up to 4 tiers. Stakes rise from tier to tier and ranks never drop. Both are above 0.
- Checked when a player stakes, when the opponent joins, and again for both when the relay accepts. One rank token
  passed from one player to the other cannot serve both sides.
- `tiers()`, `rankFor(amount)` and `rankOf(player)` show the rules to the pages.

Setup page inputs: **Rank token** (an address), and **Tiers** written as `500:0.002, 2000:0.005`, meaning stakes of
500 or more need 0.002 rank and stakes of 2,000 or more need 0.005. Leave both empty for no tiers.

## Home turf (optional)

A market can give a player defending their own square a bonus of up to 10% (`HomeBps`, at most 1,000 basis points).
When the relay accepts, the gate asks the land add-on `defends(duelId, player)`:

- **LandDeeds:** the player put the square on this duel and still holds it.
- **HubDeeds:** the same, for the player's side of the duel.

If the land add-on fails, nobody gets home turf and the duel still goes ahead. The relay's rule and the gate's
check both count a home player's Charge times (1 + HomeBps / 10,000).

Setup page input: **Home turf** in percent, 0 to 10.

## The rule the gate checks (v4)

```
hw = 10000 + HomeBps if the winner is home, else 10000     (hl the same for the loser)
no power-ups:   winner.charge * hw  >  loser.charge * hl
power-ups on:   winner.charge * hw * (10000 + 5000)  >  loser.charge * hl * 10000    (+50% is the most a power-up adds)
```

Each `charge` here is the counted one, stored in `moves[duelId][player]`. The relay desk and the pages read the
same numbers through `duel-common.js` (`decide`, which takes each player's home bonus).

## What changed elsewhere

| File | Change |
|---|---|
| `contracts/PowerLog.sol` | seals only in gate states 1 to 2: "seal before the relay accepts the duel" |
| `contracts/LandDeeds.sol`, `contracts/HubDeeds.sol` | new `defends(duelId, player)` view |
| `contracts/LandDeeds.sol`, `contracts/HubDeeds.sol`, `contracts/WorldHub.sol` | the claim gas guard is 1/4 of the gas sent, not 1/32 (found in the v4 rerun: `../retest/README.md`) |
| `mainnet-setup/setup.template.html` (and `setup.html`) | rank token, tiers and home turf inputs; read back after deploy |
| `mainnet-setup/relay.html` | rules list; seal status while waiting to accept; the caps and home turf on each duel; "+home" and "+cap" in the posted rule |
| `mainnet-setup/play.html` | rank checked before staking or joining; the power-up picker shows only before acceptance; matching the stake seals first (step 1 of 2) when no seal is in yet; moving no longer seals; caps and home turf on the duel card |
| `mainnet-setup/duel-common.js` | v4 reads; `decide` takes the home bonus; a v3 gate is refused by the pages |
| `scripts/market.js` | passes the v4 rules (none, by default) |

## Tested

`test_gate.js`: **94 passed, 0 failed** (`test_gate.out.txt`). The v4 sections:

- **11, loadout lock.** After seeing Ann's Charge, Ben loaded 1,000 Fomalhaute onto his LAU. The dev's move gave him
  341,321,954,865,759,324,757. The gate counted 4,999,999,999,999,999,999, his cap of 5 less one unit. A result
  naming the lower counted Charge was refused.
- **12, dust.** An outsider sent 1 smallest unit of Fomalhaute to Ann's LAU. Her move still went through.
- **13, high tables.** A rank token was made on the dev's PersonalMinter (parent Fornax, seed 0.001), with one tier:
  200 and up needs 0.002. Staking with no rank was refused, and so was joining. Accepting while one 0.002 served
  both sides was refused. Rank held on the LAU counted. The winner of the 200 table got 360.
- **14, home turf.** This used a stand-in land add-on. Ann was capped at 5.2 and Ben at 5.0 with +10% home, so Ben
  won with 5.5. A result naming Ann was refused. A land add-on that fails gave nobody home turf, and the duel went ahead.
- **15.** Neither gate holds any AFF at the end.

`test_v4_pages.js`: **14 passed, 0 failed** (`test_v4_pages.out.txt`), on the land rehearsal's copy, with a rank
token made on the dev's PersonalMinter and a second land add-on on the same World. The setup page's rules show on
the play page and the desk. A 200 stake with no rank was refused by the page before anything was sent; with 0.002
rank it went through, and the other player was refused at join. Ben put the square he held on Cat's challenge: the
gate noted home turf for Ben only and caps of 5.2 and 5.1, and both cards said who defends. Cat loaded 1,000
Fomalhaute after acceptance and was counted 5.2 less one unit. The desk decided with Ben's home turf, posted
`+home+cap`, and the gate paid Cat. Screenshots: `v4_play_card.png`, `v4_desk_card.png`.

The real `defends()` on LandDeeds and HubDeeds is checked in `../world-fixes/rehearse_land_duel.js` and
`../worlds/rehearse_worlds.js`. Every other suite was rerun on v4: see `../retest/README.md`.

Sizes (runtime): DuelGate 16,815 bytes (v3 13,926), under the 24,576 limit. Gas: deploy 3.84M (3.93M with tiers
and home turf); `open` 211k to 265k; a move about 683k to 702k.
