# Prize hall

`../contracts/PrizeHall.sol` is a new contract of ours (it changes none of the dev's contracts, nor DuelGate). It
lets a market's host pay out tokens as weekly prizes, so that playing the side games earns the tokens that make you
stronger in the main duel (Fomalhaute raises your Charge ceiling, the room token is the exponent, Fornax builds rank).
It is **not deployed and not audited**, and it has no page yet.

## How it works

- **A weekly pass, payable with any listed token.** The host lists pass tokens (for example Fomalhaute, Eris, Fornax
  and Tethys/CHO) at a starting price each. Every week each price moves with how much it was used: a token used for
  more than its share of last week's passes costs 25% more, one used for less costs 20% less, never below a quarter
  or above four times its starting price. A popular token gets dearer, the others cheaper.
- **Entries are one-way.** The hall never sells or buys a token back, so it cannot be used to swap one token for
  another (the catch with a room that lists two market rates).
- **The prize is fixed before anyone plays.** The host sets a weekly prize per token and sends the tokens to the hall.
  When a week opens, its prize is set aside; the host cannot take that back. The host can take back everything else
  (unpromised stock and the pass fees).
- **Points only come from play that cost something.**
  - A settled duel on this market's gate, staked in AFF: each player holding that week's pass gets the stake as
    points (100 for a 100 AFF duel). Both players paid the 10% cut to get there. A duel counts for the week it was
    staked and is recorded in the week after, by anyone.
  - A side-game run that the relay checked (for example a Calm the Machine run replayed from its seed): a fixed number
    of points per run, at most a set number of runs per pass per week. Only a relay wallet can award it, never to
    itself.
- **Claims open two weeks after a week starts.** Each player gets the week's prize times their share of that week's
  points. A week with no points, or one left unclaimed for 26 weeks after claims open, goes back to the host's stock.
- **Nothing can pay out more than the week's prize, however many wallets play.**

## Rehearsal on a local copy of mainnet

`rehearse_prize_hall.js` builds a market and its hall on an anvil fork of PulseChain (chain 31337) with the live
Fomalhaute, Eris, Fornax, Tethys (CHO) and AFF, from the host wallet impersonated locally. Three people (Ann, Ben, Cat)
and a farmer with three wallets (Bot1, Bot2, Bot3) play four weeks of 200 blocks each. Output:
[`rehearse_prize_hall.out.txt`](rehearse_prize_hall.out.txt).

Result: **10 checks passed, 0 failed; 19 of 19 wrong moves refused.** Nothing was sent to mainnet or testnet.

| What | Result |
|---|---|
| Prices | Start 2 each. Week 0 had 4 passes in Fomalhaute and 1 in Eris, so week 1 cost Fomalhaute 2.5 and the rest 1.6. Week 1 had one pass each in Eris, Fornax and Tethys, so week 2 was back to 2 each. |
| Refused | a hall opened by anyone but the market creator; a second pass in a week; a price over the buyer's limit; the host taking back a week's set-aside prize; recording a duel during its own week, twice, or one that never happened; a duel staked in Eris instead of AFF; a run beyond 3 per pass, twice, for a wallet with no pass, by a non-relay, or by the relay for itself; claiming early, twice, or with no points; closing a week that can still be claimed; the host taking back more than the free stock |
| Week 0's prize | 50 Fomalhaute and 100 Fornax, paid out exactly, never more |
| Gas | opening the hall 2.59M; a pass 90k to 234k; recording a duel 100k to 297k; a run 83k to 134k; a claim 128k to 298k |

### What the farmer got, and the two settings that stop it

With only three real players, the farmer's two passed wallets took **54% of week 0's prize** (26.9 Fomalhaute and
53.8 Fornax). It paid 4 Fomalhaute for passes, 50 AFF in duel cuts (which went to the host's relay) and 20 Eris for a
duel that earned nothing. It could not take more than the week's prize, but it took a big share of it. Two settings
decide whether farming pays:

1. **Keep each week's prize worth less than the cut real players pay you that week.** A farmer playing its own
   wallets pays 10 AFF in cuts for every 100 points. When the prize is worth less than a tenth of an AFF per point
   that real play earns, every extra point the farmer buys costs more than it wins.
2. **Make side-game runs worth fewer points.** In the rehearsal a run was worth as much as a 100 AFF duel, and three
   runs came with a 2 Fomalhaute pass, so runs were the cheapest points (Bot1 took 300 of its 500 points that way).
   Set runs much lower (for example 10 points each) or allow one run per pass.

Both are the host's settings (`setBudget`, `setRuns`); neither needs a new contract.

## Run it

```bash
anvil --fork-url https://rpc.pulsechain.com --chain-id 31337 --port 8545 --gas-limit 100000000 --code-size-limit 24576
node own-chain/prize-hall/rehearse_prize_hall.js GATE_AND_LANDDEEDS.json /path/to/solc-0.8.21
```

`GATE_AND_LANDDEEDS.json` is the same build of DuelGate used by `../world-fixes/rehearse_land_duel.js` (solc 0.8.21,
optimizer 200 runs, shanghai). The script compiles `PrizeHall.sol` itself with the same settings.
