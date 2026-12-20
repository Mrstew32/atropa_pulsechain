# The economy: the minters, the game and the money as one loop

Each World is a small economy. Every number below comes from `model.js` in this folder and can be recomputed. The
facts about Maria's minters were read from the live contracts (read-only) and checked on local copies of mainnet.
Nothing here was sent to mainnet or testnet.

## 1. The idea

- **The host is the treasury.** It collects the 10% from every duel and spends all of it back into the game: land
  rent, prizes and market depth. It works like a government that taxes and spends, with a budget that must balance.
- **Maria's minters are the economy's institutions**, and each one has a real-world twin: a central bank, a currency
  board, a mint whose price rises, a passport office, a credit bureau.
- **Players are the citizens.** They duel, hold land, climb ranks and trade.
- **Nothing is printed without backing.** Every unit of World money is 1 AFF sitting in a reserve, and every rank
  locks power tokens for good.

## 2. The loop

```
 AFF ──(1) mint 1:1──► WORLD MONEY ──(2) stake──► DUEL ──90%──► the winner
  ▲                        │                        │
  └──(7) cash out 1:1──────┤                        └──10%──► (3) TREASURY: gas first, then
                           │                                     ├─ 40% land rent ──► land holders     (4)
           (5) PulseX: arbitrage pulls the                       ├─ 20% targets ────► players who reach them
               price back to 1 AFF                               ├─ 20% arcade ─────► arcade winners
                           ▲                                     └─ 20% liquidity ──┐
                           └──────────────── (6) locked LP ◄─────────────────────────┘

 FORNAX ──(R) mint a rank: each one costs more, it cashes out for 1, the rest stays locked──► RANK (opens the high tables)
```

1. A player turns AFF into World money at 1:1.
2. Players stake World money on duels.
3. The winner gets 90%. The host's 10% goes to the treasury, which pays the host's and relay's gas first.
4. The rest goes back out: rent to land holders, prizes to target and arcade winners.
5. When a winner sells and the price drops below 1 AFF, anyone can buy on PulseX and cash out 1:1 for a profit. That
   pulls the price back up. When it trades above 1 AFF, anyone can mint and sell, which pulls it back down.
6. 20% of the treasury goes into locked liquidity. A deeper market means less slippage, and it raises the prize caps.
7. A player who leaves cashes out 1:1 back to AFF. The supply of World money grows and shrinks with play.

- **(R) Rank.** Players climb by minting ranks on a power token. Each rank costs more than the last, and almost all
  of what is paid stays locked, so power tokens get scarcer as the game grows.

## 3. The institutions

| Minter (live) | What its code does (checked) | Real-life twin | In the game |
|---|---|---|---|
| **FederalMinter** `0xc15c…4354` | Prints at 1 per 1 parent, with no limit. A Federal token pays out its parent 1:1 for **any** family token. On a fork, TLRz paid out 100 PARADE for 100 of a token made a minute earlier from FED. Its first token, FDIC, has 469 quadrillion supply and 0 reserve. | The central bank and deposit insurance: unlimited printing at par, and insurance that pools every member's reserve, so the weakest member can draw on all of them | The central bank in the background. Yes, minting a lot is its purpose. The pooled reserve is why nothing of ours is kept in it |
| **IndexMinter** `0x0c4F…5ddC` | 1 unit per 1 parent until a token reaches 1.11 billion units, then 2, then 3. Siblings (same creator, same parent) cash each other out 1:1, and another creator's token is refused. If the creator withdraws handed-in siblings, that token's claims switch off for good. The fork confirmed all of this. | A currency board, or an ETF: money issued only against a reserve, redeemable at par, and held at par by arbitrage. Switching claims off is like leaving the gold standard in 1971 | **World money**: one sibling per season, used for stakes, rent and prizes |
| **PersonalMinter** `0x394c…1cc7` | Each unit costs ⌊supply ÷ seed⌋ + 1 of the parent, cashes out for 1, and the creator can never take the parent. On a fork the costs were 0.003, then 0.004 Fornax and up; 0.024 of 0.025 Fornax stayed locked. Live: 8.16 billion FED are locked behind 124,697 NOTS, and each NOTS cashes out for 1 FED. | A seat whose price rises with every new member (an exchange seat, a taxi medallion). Or mining difficulty: each new unit costs more, and what is paid leaves circulation like gold in a vault | **Rank**, on a power token. Each rank costs more, it shows on the map, and it opens the high tables |
| **PKMinter** `0x9f4E…dE2B` | Tokens on your LAU, one minted per set of valid signatures. Levels are 255, 5 and 1, and promises are recorded with `ho`. | A passport office and a notary | **Who you are**: the market token (host 255, relay 5, players 1) and the host's "180 to the winner" promise |
| **Bureau** (the BUREAU token `0x0b92…0Ff5` is live; the factory in `bureauminter.sol` was not found deployed) | From the source: tokens on BUREAU that nobody can withdraw or cash out | A credit bureau: a record of what you have put in, not money | Later and optional: a player's lifetime record |
| **TreasuryMinter v1** `0xC7bD…430B` | The original registry that every family falls back to | The title and company registry | Nothing to do; the others rely on it |

Maria's other money pieces fit the same way:

| Piece | Real-life twin | In the game |
|---|---|---|
| WORLD, WAR and GWAT sell and buy back at 1 AFF (`Purchase`/`Redeem`), with no withdraw | A peg backed by a reserve | The World's shop |
| Rooms (QING): rates can only go up, a door charge to join, and GWAT rooms cannot be withdrawn from | A club with a door charge; an endowment that cannot be spent down | A builder's shops and clubs |
| PulseX pairs and their 0.29% fee | The open market, and market makers' income | Where prices move; the LP fees |
| Power tokens: Fornax, Fomalhaute, Eris, Tethys, Phobos | Capital goods: you need them to produce | Your tools. A World claim needs Fornax on your LAU; Charge, reach and power-ups also use them |
| The 10%, land rent, targets, arcade, gas | Tax, land rent, grants, a state fair, transaction costs | The treasury's income and spending; gas is friction |

## 4. The numbers for one World

**Defaults:** 500 AFF a side, 20 duels a day, gas at 850,000 gwei, prices from a PulseX snapshot.

| Piece | Number | What it means |
|---|---:|---|
| A duel | pot 1,000 AFF; 900 to the winner; 100 to the treasury | the fixed spec |
| Host and relay gas per duel | 11.7 AFF | paid first from the 100 |
| A player's gas per duel | 29 AFF, 5.8% of the stake | stake or match, then move |
| Win rate to break even, before anything comes back | 58.8% | |
| Treasury per day | 2,000 in, 233 gas; 707 rent, 353 targets, 353 arcade, 353 LP; 0 kept | |
| Rent per square per day, 8 squares | 88 AFF | a holder needs at least 22.7 AFF a day to cover claim and collect gas |
| One land win, over 5 days, after gas | +328 AFF | the reason to fight for land |
| Arcade, 30 players, pass 10 AFF | 653 AFF of prizes, 21.8 each on average | an average player ends about −4 AFF a day, which is gas |
| Target prizes, 4 a day | 88 AFF each, against 74 AFF of gas to hit one | too thin: use 2 a day at 177 AFF |
| A duelist's cost per duel, after rent and targets come back | 52 AFF, 10.5%, of which 5.8% is gas | |
| The week | 16,100 in, 16,100 out | balanced |
| One-time cost to join (LAU, name, SEI, market) | 351 AFF | |

**The stake decides everything.** Gas costs the same whatever the stake, so below about 600 AFF a side gas is the
biggest cost, not the 10%.

| Stake a side | Gas share | Cost per duel after what comes back | One land win, over 5 days |
|---:|---:|---:|---:|
| 100 AFF | 28.9% | 36.4% | −72 AFF (land loses money) |
| 250 AFF | 11.6% | 17.0% | +78 AFF |
| 500 AFF | 5.8% | 10.5% | +328 AFF |
| 1,000 AFF | 2.9% | 7.2% | +828 AFF |
| 2,000 AFF | 1.4% | 5.6% | +1,828 AFF |

**Arbitrage** (World money):
- **The example:** someone sells 1,000 into a pool of 20,000 / 20,000. The price drops to 0.907.
- **Bringing it back pays the arbitrageur 47 AFF:** (√y − √(1·x))², where x and y are the pool's World money and
  AFF after the sale.
- **The LP holders** earn about 6 AFF in fees on the round trip.

**Ranks** (seed 0.001 on Fornax):
- **The price:** rank 1 costs 0.003 Fornax, and rank 100 costs 0.102.
- **What gets locked:** 100 ranks take in 5.25 Fornax. At most 0.1 Fornax can ever come back out, so 98% is locked
  for good.

## 5. The rules that keep the numbers sensible

1. **Minimum stake:** 20 × a player's gas, about 580 AFF at today's gas price. Pages show the gas share live.
2. **The treasury's split:** gas first, then 40% rent, 20% targets, 20% arcade and 20% liquidity, with 0% kept.
   You said you pay yourself other ways.
3. **Rent:** a square earns at least (claim gas + days × collect gas) ÷ days a day, about 23 AFF. List no more
   squares than the rent budget ÷ that figure.
4. **Arcade:** pass fees all go back as prizes. The duel share covers players' gas, so an average player ends
   about even.
5. **Targets:**
   - each prize is at least 2 × the gas to hit it, so post fewer, bigger targets;
   - a day's prizes in a token stay under 5% of that token's PulseX depth.

   The Fornax pair holds 31 of 50,977 Fornax, so this cap protects a thin market.
6. **Rooms:** a rate goes up only as far as reserve ÷ tokens out. Otherwise late holders find the room empty.
7. **World money:**
   - it is minted with 0 up front, so every unit is backed;
   - the builder never withdraws handed-in siblings, because that switches claims off for good. Pages show the
     switch.
8. **Ranks:** the seed sets the price step. With a seed of 0.001 Fornax, each rank costs 0.001 Fornax more than
   the last.
9. **The weekly balance:** what goes out never exceeds what came in. LandRent, PrizeHall and Targets already
   cannot pay out more than was put in.

## 6. What makes it fun

| Loop | How long | What you do | Real-life twin | What keeps it fun |
|---|---|---|---|---|
| Duel | minutes | stake, move, maybe seal a power-up | a match with a wager | the winner takes 90%, and a sealed power-up is a surprise |
| Land | days | win squares, collect rent, defend them | being a landlord | a holder who dodges challenges stops earning after 5 days, so the best squares keep changing hands |
| Rank | weeks | climb, each rank costing more | an exchange seat, a club | the badge on the map; high tables mean bigger stakes and bigger rent |
| World | seasons (about 4 weeks) | play for your World | a league | Worlds are rated against each other, there are season prizes, and new season money comes in while the old cashes out 1:1 |
| Market | any time | trade World money when it is off 1 AFF | arbitrage traders | the page flags a "sale" (below 1) or a "boom" (above 1), and anyone can take it |
| Arcade | daily | buy a pass, play runs | a fair | every pass fee goes back as prizes, and the price moves with demand |

**Bots** are welcome to do arbitrage, because that keeps prices honest. Prizes need play: duels need moves, the
arcade needs runs, and land needs wins.

## 7. Your position

You hold a lot of power tokens. Three things make them worth more here:
- players need them to play;
- ranks lock them for good;
- prizes paid in them are capped by their market depth, so prizes never dump them.

Your 10% goes back into the game in full, and you are paid through your holdings and LP fees. Tell players this
plainly, in the same way the 10% is disclosed: the host holds power tokens and gains when they are in demand and
when ranks are minted.

## 8. Risks found

1. **Federal reserves are pooled** (proved on a fork). Anyone can make a family token from the cheapest parent and
   draw any Federal token's reserve 1:1, so keep nothing in one.
2. **An Index builder can switch claims off** by withdrawing handed-in siblings. After that, the reserve stays locked
   and nobody can cash out.
3. **An Index token minted with something up front starts unbacked.** The up-front mint is paid to the minter in WM,
   not into the reserve. Use 0.
4. **Gas.** Small stakes lose most of their value to gas, and land loses money below about 200 AFF a side. Gas
   prices move, so recompute with `model.js`.
5. **Thin power-token markets.** One Fornax was about 834,000 PLS in the snapshot, and its pair holds 31 Fornax. So
   ranks are sold in small units and prizes are capped.
6. **Not audited, and not legal advice.** Rent and LP fees look like yield; the legal question is still open.

## 9. What exists and what is new

| | What |
|---|---|
| Ours, tested | DuelGate, LandDeeds, HubDeeds, LandRent, PowerLog, PrizeHall, Targets, RoomWatch, WorldHub, WorldLauncher |
| Maria's, live | the six minters, World, WAR and GWAT, QING rooms, PKMinter |
| New, no contract needed | World money: siblings from Maria's IndexMinter, added to the gate's token list. Rank: tokens from Maria's PersonalMinter |
| New, to build | **Treasury**: receives the 10% and splits it on chain by fixed shares, so the recycling is visible. The host forwards the cut to it; we would check whether the escrow can pay it there directly. **High tables**: a duel needs rank ≥ k (gate v4). **World rating**. **Pages**: a par meter, rank badges and a treasury view |

## 10. The files

- `model.js`: the calculator. `node model.js [overrides.json]`; its output is in `model.out.md`.
- `minters_read.js`: reads the minters' live state (read-only); output in `minters_read.out.txt`.
- `prices.js`: reads the PulseX snapshot (read-only); output in `prices.out.json`.
- `fed_claim_fork.js`: on a local fork, shows that a Federal token's reserve pays out for a fresh family token.
- `minters_fork.js`: on a local fork, checks World money and rank on the live Index and Personal minters (12 of 12).
