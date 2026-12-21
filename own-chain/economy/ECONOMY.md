# The economy: the minters, the game and the money as one loop

Each World is a small economy. Every number below comes from `model.js` in this folder and can be recomputed. The
facts about Maria's minters were read from the live contracts (read-only) and checked on local copies of mainnet.
Nothing here was sent to mainnet or testnet.

## 1. The idea

- **The Treasury contract holds the 10%.** The relay pays in the cut of every duel, and the contract spends it back
  into the game by fixed shares: land rent, prizes and market depth. It works like a government that taxes and
  spends, with a budget that must balance, and anyone can read its books (`contracts/Treasury.sol`, tested on a fork).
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
3. The winner gets 90%. The escrow pays the 10% to the relay wallet, and the relay pays it into the Treasury duel by
   duel. The Treasury pays the relay's gas first.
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

More of her money pieces, found later in her code and checked read-only on mainnet. Each now has a working twin of ours, tested on a fork (section 11):

| Piece | What the code does, and what is live | Real-life twin | Possible use |
|---|---|---|---|
| Play mints stock into every game token (`_mintToCap` + `Purchase`/`Redeem` in `01_dysnomia*.sol`) | Each action mints 1 token **into the token's own contract**, up to a random cap under 111,111. Anyone buys that stock at 1 AFF; the AFF stays inside and pays 1 AFF back on `Redeem` while it lasts. Each token also minted up to 10% of its cap to its deployer at launch, unpaid. Live: Fornax, Fomalhaute, Eris and Tethys (the CHO token) are all minted to their caps and sold out, with 92–99% of their supply in AFF inside; CHEON too (91,700, 85,006 AFF). Phobos, the Zürich room's token, is still minting (547 of 58,364). On a fork, each duel move minted 1 unit into the mover's own LAU, and so did a chat. On a LAU the owner can `Withdraw` that AFF. | A mint whose coins are paid for at a fixed price, with the payments kept as a reserve | The four power tokens are a fixed stock for good: their value comes from use, not from supply. The 1-AFF `Redeem` is no floor in practice: PulseX pays about 1,300 AFF for one Tethys. A player's LAU fills with 1 unit per move or chat, which costs more gas than the 1 AFF it sells for, so it is a play record, not income. Her `DysnomiaSelfSnipe.sol` chats and buys the new unit in one transaction so bots can't take it first (its LAU address is never set, so it does not work) |
| BAIL `0x8B16…5Af1` (`old/bail.sol`, live) | 1 BAIL = a fixed basket of 7 tokens. Cashing out returns most of it, but 50,000 Ying and 50,000 LOL go to her wallet and the BAIL goes to the owner instead of being burned. Live: 26 BAIL, 20 baskets inside, 5 cashed out, so 25 BAIL in hands against 20 baskets | A basket fund (ETF) with a cash-out fee paid in its own shares, which slowly makes it a fractional reserve | **PowerBundle** (ours): one token for a basket of the five power tokens, burned on cash-out, no owner, no fee |
| Incorporation and CLADE (`old/incorporation.sol`, `old/articleregistry.sol`, `old/atropa.sol`; no code at its listed address) | Tokens register PulseX pools as "articles" (commodity, hedge, subsidy, option, exchange, future, cap, climate, offset) for up to 366 days. Every transfer to or from a registered pool mints new tokens into the pools and syncs them; past the max supply the minting spills into CAP tokens | A transaction tax that pays liquidity providers, plus cap-and-trade (carbon credits) | Not as written: minting into pools on every transfer dilutes holders and breaks routers. **Charters** in the Treasury (ours) pay a pool's liquidity providers with money that came in |
| AD, "The Tigard Foundation" (`old/AD.sol`, not deployed) | Balances are negative: receiving AD lowers your balance. `transferFrom` checks no allowance, so anyone can move anyone's | A debt ledger: holding it means owing | **LoanDesk** (ours): loans of power tokens or bundles against collateral; a loan shows as a balance below zero, as in AD |

## 4. The numbers for one World

**Defaults:** 500 AFF a side, 20 duels a day, gas at 850,000 gwei, prices from a PulseX snapshot.

| Piece | Number | What it means |
|---|---:|---|
| A duel | pot 1,000 AFF; 900 to the winner; 100 to the treasury | the fixed spec |
| Host and relay gas per duel | 14.3 AFF | promise, accept, post, and paying the cut into the Treasury; paid first from the 100 |
| A player's gas per duel | 29 AFF, 5.8% of the stake | stake or match, then move |
| Win rate to break even, before anything comes back | 58.8% | |
| Treasury per day | 2,000 in, 286 gas; 686 rent, 343 targets, 343 arcade, 343 LP; 0 kept | |
| Rent per square per day, 8 squares | 86 AFF | a holder needs at least 22.7 AFF a day to cover claim and collect gas |
| One land win, over 5 days, after gas | +315 AFF | the reason to fight for land |
| Arcade, 30 players, pass 10 AFF | 643 AFF of prizes, 21.4 each on average | an average player ends about −4.5 AFF a day, which is gas |
| Target prizes, 4 a day | 86 AFF each, against 74 AFF of gas to hit one | too thin: use 2 a day at 171 AFF |
| A duelist's cost per duel, after rent and targets come back | 53 AFF, 10.6%, of which 5.8% is gas | |
| The week | 16,100 in, 16,100 out | balanced |
| One-time cost to join (LAU, name, SEI, market) | 351 AFF | |

**The stake decides everything.** Gas costs the same whatever the stake, so below about 600 AFF a side gas is the
biggest cost, not the 10%.

| Stake a side | Gas share | Cost per duel after what comes back | One land win, over 5 days | Treasury GAS share |
|---:|---:|---:|---:|---:|
| 100 AFF | 28.9% | 37.2% | −85 AFF (land loses money) | 7,151 (72% of the cut) |
| 250 AFF | 11.6% | 17.3% | +65 AFF | 2,861 |
| 500 AFF | 5.8% | 10.6% | +315 AFF | 1,431 |
| 1,000 AFF | 2.9% | 7.3% | +815 AFF | 716 |
| 2,000 AFF | 1.4% | 5.7% | +1,815 AFF | 358 |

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
   You said you pay yourself other ways. In the Treasury contract these are fixed shares in basis points, set once
   when it is made. At 500 AFF a side: gas 1,450, host 0, rent 3,420, arcade 1,710, targets 1,710, liquidity 1,710.
   The gas share depends on the stake (see the table in section 4); the rehearsal used 1,200.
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
| Rank | weeks | climb, each rank costing more | an exchange seat, a club | the badge on the map; high tables mean bigger stakes and bigger rent (built in gate v4: a market names its rank token and up to 4 tiers, `../gate-v4/README.md`) |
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

Your 10% goes back into the game in full through the Treasury (host share 0), and you are paid through your
holdings. The Treasury's pool tokens are locked, so nobody collects their fees; only liquidity you add yourself
earns you fees. Tell players this plainly, in the same way the 10% is disclosed: the host holds power tokens and
gains when they are in demand, when ranks are minted, and when the Treasury's locked liquidity deepens their markets.
Two more lines for that notice if you use them:
- a charter pays every liquidity provider of that pool, so it pays you too if you hold shares in it;
- if you lend on the LoanDesk, you earn the loan fees and keep the collateral of anyone who does not repay.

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
7. **The Treasury depends on the relay paying in.** No contract can receive the cut directly, because the escrow
   pays it to the relay wallet (tx.origin). The Treasury's tally shows any settled duel whose cut was not paid, and
   gifts never cover a missing cut.
8. **The host can take back stock from the land and the hall.** LandRent and PrizeHall let the host withdraw stock
   nobody has been promised, and that includes what the Treasury sent. The Treasury tops each up at most once a day
   (land) or once a period (hall), so the most that can leak this way is one day's rent and one period's prize.
   Every withdrawal shows on chain (tested).
9. **Maria's LAU factory can refuse a new player.** `LAUFactory.New` sometimes reverts with
   `SigmaAlreadyInstalled` (error `0xe9aacf8a`), when her random key repeats. One call to `Random()` on her math library
   (`0xB680…f05D`, public), then the same `New` again, gets past it. It happened on the fork; the tests and
   `play.html` now do this on their own.
10. **PulseX takes a protocol share of a pool's growth.** Its pair code mints its fee address 7/29 (24.1%) of any
   growth in a pool's √k at the next deposit or withdrawal, and a charter payment is growth. The fork test measured
   24.2%. So about three quarters of a charter payment reaches the pool's liquidity providers.
11. **A loan is only as safe as its collateral.** If the borrowed tokens come to be worth more than the collateral,
   a borrower gains by not repaying. Set collateral well above the value (about 150%) and take back and re-offer
   when prices move.

## 9. What exists and what is new

| | What |
|---|---|
| Ours, tested | DuelGate, LandDeeds, HubDeeds, LandRent, PowerLog, PrizeHall, Targets, RoomWatch, WorldHub, WorldLauncher, Treasury (now with **charters**), **PowerBundle**, **LoanDesk** |
| Maria's, live | the six minters, World, WAR and GWAT, QING rooms, PKMinter |
| New, no contract needed | World money: siblings from Maria's IndexMinter, added to the gate's token list. Rank: tokens from Maria's PersonalMinter |
| New, to build | **High tables**: a duel needs rank ≥ k (gate v4). **World rating**. **Pages**: a par meter, rank badges and a treasury view |

## 10. The Treasury (`contracts/Treasury.sol`, ours, tested on a fork)

### How the cut moves

```
 duel settles ──90%──► winner
      │
      └──10%──► relay wallet ──payFor(the day's duels)──► TREASURY ──split at once by fixed shares──►
                (Maria's escrow pays                        GAS      ──► the relay wallet, for its gas
                 tx.origin, so no                           HOST     ──► the host wallet (0 if you take nothing)
                 contract can get it                        RENT     ──► LandRent: up to one day's rent per square, once a day
                 directly)                                  ARCADE   ──► PrizeHall: up to one period's prize, once a period
                                                            TARGETS  ──► targets you post in your World; unwon prizes come back
                                                            LP       ──► a PulseX pool with a partner token; pool tokens stay locked
```

### Who can do what

| Call | Who | What it does |
|---|---|---|
| `count(duel)` | anyone | adds a settled duel's cut to `owed` (once) |
| `payFor(duels)` | the relay (or anyone) | pays the cut of those duels, each once; a batch in one token is taken and split in one go |
| `payIn(token, amount)` | anyone | pass fees or gifts, split the same way; they pay no duel's cut |
| `sweep(token)` | anyone | counts tokens sent by plain transfer as received, and splits them |
| `release(token, GAS / HOST / RENT / ARCADE)` | anyone | sends a bucket only where it is fixed to go, and RENT and ARCADE only up to what the land and the hall need |
| `postTarget(post)` | the host | posts a target with a prize from the TARGETS bucket (the Treasury must be an owner of the World) |
| `reclaim(target)` | anyone | brings an ended target's unwon prize back to the TARGETS bucket |
| `addLiquidity(token, partner, …)` | the host | swaps half of the LP bucket for a partner token and pools both; refused for non-partners, and guarded by a minimum out |
| `charter(token, partner, days)` | the host | marks a pool for 1 to 366 days; it cannot be stretched while it runs (section 11) |
| `subsidize(token, partner, amount, minPrice, maxPrice, deadline)` | the host | pays a chartered pool from the LP bucket, at most 2% of its side a day (section 11) |

Fixed when it is made, with no owner and no way to change them: the gate, the relay wallet, Targets, the PulseX
router, the six shares and the partner tokens (in the test: WPLS, Fomalhaute, Eris, Tethys and AFF). It has no
transfer, withdraw or approve function, so nothing can move the pool tokens out.

### The books anyone can read

- `owed`: the cuts of the settled duels counted. `cutsPaid`: the cuts paid. `short`: the difference, and
  `cutOf(duel)` shows each duel.
- `received`: everything that came in. `held`: what the buckets hold. It always equals the balance.
- `bucket(token)` and `sent(token)`: each bucket now, and what it has given out. `lpHeld(pool)`: the locked pool tokens.
- `due(token, bucket)`: what a release would send now.

### Setting it up

1. Set land rent and the hall's prize in the cut token (AFF). The Treasury funds only the tokens they pay.
2. Make the Treasury with the shares for your stake (section 4) and the partner tokens.
3. Make it an owner of your World (`World.addOwner`) so it can post targets.
4. The relay approves the Treasury and pays the day's duels in one `payFor` call.

All four are on `../mainnet-setup/treasury.html`. Its test on a mainnet copy covered a hub market with HubRent and a
prize hall: 42 of 42 checks, no page errors (`test_treasury_page.js`, output in `../retest/treasury-page/`). The
host made the Treasury from the page with the default shares. The relay paid three duels' cuts (60 AFF) in one
transaction, split by the shares to the wei. Another wallet released gas, rent (into HubRent) and the arcade prize,
paid in, and counted a plain transfer. The host made the Treasury an owner of World 0, then posted a target and
brought its prize back. The host also added 5 AFF of liquidity, chartered the pool and paid it 1 AFF. At the end
the AFF buckets held exactly the Treasury's AFF balance. Making it on gate v4 measured 4,659,215 gas with five
partner tokens.

### What the fork test showed (42 of 42 checks, 48 of 48 refusals, with the charters)

- Seven real duels at 100 AFF a side: 180 to the winner and 20 to the relay each time.
- The relay paid every cut, and the 60 AFF split exactly by the shares.
- A refunded duel, a duel that was only staked, and a made-up duel could not be counted.
- No duel could be paid twice.
- A gift of 15 AFF did not cover a missing 20 AFF cut: the tally showed the duel as unpaid.
- The land got exactly one day's rent, and the hall one period's prize.
- When the hall asked for 50 AFF and the bucket held 8.44, it got 8.44 and no more.
- The host can take back the land's free stock. After that, the Treasury topped it up only once that day, so at most
  one day's rent can leak this way, and every step shows on chain.
- A 6 AFF target was posted from the bucket. Ann won 2 AFF, and 4 came back.
- Two PulseX pools (AFF/Fomalhaute and AFF/WPLS) were added. Their pool tokens could not be swept, paid in or
  released.
- At the end: received = held + everything given out, to the wei.

### Gas (measured; AFF at 850,000 gwei)

| Action | Gas | AFF |
|---|---:|---:|
| Make the Treasury (once) | 3,926,276 | 98.5 |
| Pay two duels' cuts in one call | 231,213 | 5.8 (about 2.9 a duel) |
| Count a duel | 84,159 | 2.1 |
| Release GAS / RENT / ARCADE | 91,196 / 220,722 / 218,005 | 2.3 / 5.5 / 5.5 |
| Post a target / reclaim it | 618,780 / 81,444 | 15.5 / 2.0 |
| Add liquidity | 328,200–353,732 | 8.2–8.9 |

Paying the cut in adds about 105,000 gas a duel to the relay's work. The model counts it, which is why the gas share
is 1,431 at 500 AFF a side.

## 11. Four more pieces from Maria's code, made to work

Each one starts from something in her code (section 3), keeps the idea and drops what was broken or one-sided.
They connect to the rest like this:

```
 power tokens (fixed stock) ──make──► PowerBundle (one token, always fully backed) ──unmake──► the same tokens back
        │                                  │
        │                                  ├──► PowerLog counts it at a duel (+10% a bundle in the test)
        │                                  └──► LoanDesk: a lender offers bundles, a borrower puts up AFF
        │                                              borrow before sealing, repay after opening
        ▼
 PulseX pools (AFF/Fomalhaute …) ◄──charter + subsidize── Treasury LP bucket (from the duel cut)
        every share of a chartered pool holds more: all its liquidity providers are paid, by share
```

### What play mints (Maria's, live, unmodified)

The fork test (`rehearse_stock_bundle_loan.js`, section 2) read every power token and played a duel:

| Token | Cap | Supply | Unsold stock | AFF inside | What it means |
|---|---:|---:|---:|---:|---|
| Fornax | 50,977 | 50,977 | 0 | 50,673 | minted out and sold out: the supply can never grow |
| Fomalhaute | 25,933 | 25,933 | 0 | 24,584 | the same |
| Eris | 99,279 | 99,279 | 0 | 97,387 | the same |
| Tethys (the CHO token) | 26,995 | 26,995 | 0 | 24,870 | the same |
| Phobos (the Zürich room's token) | 58,364 | 547 | 448.29 | — | still minting; sold at the room owner's prices |

- **A duel move mints 1 unit into the mover's own LAU.** So does a chat, and a username mints one more and 1
  LibAttribute. No move minted Phobos or any of the four.
- **Redeem is no floor.** Selling 1 Tethys back to Tethys paid exactly 1 AFF; PulseX pays about 1,300 AFF for one.
  Nobody would use it, so the AFF inside the tokens does not hold their prices.
- **A LAU's stock sells at 1 AFF**, and its owner can `Withdraw` the AFF (tested: Ann took Ben's 1 AFF out, and after
  that Ben could not sell his unit back). A chat costs about 3 AFF of gas, so LAU stock is a record of play, not income.
- **What it means for the game:** the four power tokens are a fixed stock, so their value comes from what the game
  uses them for: power-ups, bundles, loans and charters on their pools. Nothing new can be minted to dilute them.

### PowerBundle (`contracts/PowerBundle.sol`, ours): the working BAIL

One token for a fixed basket of up to 8 tokens. `make(units)` takes the basket in and mints; `unmake(units)` burns and
sends the basket back. It has no owner, no fee and no setter; the basket is fixed when it is made.

| | BAIL (Maria's, live) | PowerBundle (ours) |
|---|---|---|
| Cash-out | 50,000 Ying and 50,000 LOL go to her wallet, and the BAIL goes to the owner instead of being burned | the bundle is burned, and the whole basket comes back |
| Backing | 25 BAIL in hands against 20 baskets (80%) | always at least 100%: making rounds up and unmaking rounds down (tested to the wei) |
| Owner | yes | none |

The test bundle, "Power Five" (PWR5): 0.01 Fornax + 0.01 Fomalhaute + 0.01 Eris + 0.1 Tethys + 0.0005 Phobos. One
PWR5 was worth about 863.5 AFF on the fork's AFF pools (934 at the WPLS-pair snapshot in `model.js`). Making 10 cost
289,479 gas (7.3 AFF) and unmaking 1 cost 232,269 (5.8 AFF). PowerLog listed PWR5 at +10% a whole bundle, so one
token is a whole loadout.

### Charters (in `Treasury.sol`): the working Incorporation

Maria's articles paid pools with new tokens minted on every transfer. A charter pays them with money that came in:

1. `charter(token, partner, days)`: the host marks one PulseX pool for 1 to 366 days. It cannot be stretched while it
   runs; it can be chartered again after it ends.
2. `subsidize(token, partner, amount, minPrice, maxPrice, deadline)`: the host pays the pool from the LP bucket. The
   tokens go straight in and the pool counts them (`sync`). No pool shares are made, so each share holds more and
   every liquidity provider is paid in proportion.
3. Limits: a running charter, at most 2% of the pool's side a day, the pool's price inside the bounds given (so a pool
   pushed off its price just before is refused), and a deadline.

What the payment does: it lands on one side, so the partner token's price in that pool rises by the payment's share of
that side (0.99% for 180 AFF into an 18,000-AFF side, in the test). Trades bring it back, and the traders who do it
keep about x ÷ 4r of the payment (0.25% of it in the test); the rest stays in the pool. PulseX's pair code then gives
its fee address 7/29 of the pool's growth (24.1%; the test measured 24.2%), so about 76% reaches the liquidity
providers. The Treasury's own locked shares in that pool are paid too, and they stay locked. A charter only matters on a small pool:
the same payment on AFF/WPLS (about 4.75 million AFF a side) is 0.007%.

### LoanDesk (`contracts/LoanDesk.sol`, ours): the working AD

Lenders offer tokens (a bundle, a power token) for AFF collateral. Nobody runs the desk: it has no owner, no fee of
its own and no rescue.

| Call | Who | What it does |
|---|---|---|
| `offer(token, amount, collateralToken, collateralPer, feePerDay, maxDays)` | a lender | puts tokens on offer, up to 30 days a loan |
| `add`, `takeBack` | that lender | adds to the offer, or takes back what is not lent out |
| `quote(offer, amount, days)` | anyone | the collateral and fee a loan needs |
| `borrow(offer, amount, days)` | anyone but the lender | puts up the collateral and pays the fee, which goes to the lender at once; the tokens go to the borrower's wallet |
| `repay(loan)` | anyone | the tokens go back to the offer, the collateral back to the borrower |
| `claim(loan)` | the lender, after it is due | keeps the collateral; the borrower keeps the tokens |
| `debtOf(borrower, token)` | anyone | what someone owes, as a balance below zero (Maria's AD idea, as a view nothing can move) |

In the test, the host offered 5 PWR5 at 1,000 AFF collateral and 4 AFF a day each, for up to 7 days. Ann borrowed half a
bundle for a day (500 AFF collateral, 2 AFF fee), sealed a power-up with it, moved, opened it, and PowerLog counted
+5%. Nothing was spent, and she repaid and got her 500 AFF back. Ben borrowed and did not repay: a day later the host
claimed his 500 AFF and Ben kept the half bundle.

Two rules for players and lenders:
- **Borrow before you seal and repay after you open.** The relay counts a power-up only if the player held it both when
  sealing and when opening, so a bundle borrowed only for the opening counts for nothing.
- **Keep the collateral well above the value.** The test's 1,000 AFF a bundle was only about 16% above its value. If
  a bundle comes to be worth more than its collateral, a borrower gains by not repaying. About 150% is safer
  (`model.js` uses 1,400), and lenders should take back and re-offer when prices move.

### What the fork tests showed

- **Stock, bundle and loan** (`rehearse_stock_bundle_loan.js`): 22 of 22 checks, 20 of 20 refusals. Among the
  refusals: a basket token listed twice, an unapproved basket, unmaking more than you hold, borrowing from yourself, more
  days than offered, claiming early, someone else claiming, repaying twice, taking back what is lent out.
- **Charters** (in `rehearse_treasury.js`, section 14; the whole Treasury test: 42 of 42 checks, 48 of 48 refusals).
  A 30-day charter on AFF/Fomalhaute; 179.96 AFF went straight into the pool; no pool shares were made, and every
  share held 1.000% more AFF and the same Fomalhaute; the price moved 0.990%. Refused: Ann chartering or paying, a
  pool with no partner token, 0 and 367 days, stretching a running charter, paying a pool with no charter, paying
  outside the price bounds, after the deadline, over the day's cap (both in one go and in a second payment), and after
  the charter ended. The next day the cap started over, and a new charter after the old one ended worked.
- Maria's LAU factory refused a new player once in each run (section 8, risk 9); one `Random()` call got past it.

### Gas (measured; AFF at 850,000 gwei)

| Action | Gas | AFF |
|---|---:|---:|
| Make a PowerBundle (once) / make 10 / unmake 1 | 1,534,217 / 289,479 / 232,269 | 38.5 / 7.3 / 5.8 |
| Make the LoanDesk (once) / an offer | 1,557,955 / 248,025 | 39.1 / 6.2 |
| Borrow / repay / claim / take back | 288,571 / 99,939 / 78,336 / 59,098 | 7.2 / 2.5 / 2.0 / 1.5 |
| Charter a pool / pay it (first payment, later days) | 101,471 / 152,262, 118,062 | 2.5 / 3.8, 3.0 |
| A chat on your LAU / buy 1 LAU unit / withdraw its AFF | 124,944 / 94,539 / 130,803 | 3.1 / 2.4 / 3.3 |

## 12. The files

- `model.js`: the calculator. `node model.js [overrides.json]`; its output is in `model.out.md`.
- `minters_read.js`: reads the minters' live state (read-only); output in `minters_read.out.txt`.
- `prices.js`: reads the PulseX snapshot (read-only); output in `prices.out.json`.
- `fed_claim_fork.js`: on a local fork, shows that a Federal token's reserve pays out for a fresh family token.
- `minters_fork.js`: on a local fork, checks World money and rank on the live Index and Personal minters (12 of 12).
- `rehearse_treasury.js`: on a local fork, the Treasury with real duels, land, the hall, a target, two PulseX
  pools and a charter; output in `rehearse_treasury.out.txt`. How it works is in sections 10 and 11.
- `test_treasury_page.js`: on a local fork after the hub rent rehearsal, `treasury.html` driven in headless Chromium;
  output in `../retest/treasury-page/`.
- `rehearse_stock_bundle_loan.js`: on a local fork, what play mints, a PowerBundle, and a loan used as a power-up in a
  real duel; output in `rehearse_stock_bundle_loan.out.txt`. Section 11.
