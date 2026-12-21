# Hosting a duel market: start here

Three pages, all in this folder. Each one only asks your wallet to confirm transactions; none of them
handles a private key.

| Page | Who opens it | What it is for |
|---|---|---|
| `setup.html` | you, once, with your main wallet | builds the market: 8 transactions |
| `relay.html` | you, with your main wallet or your relay wallet | runs the market day to day |
| `play.html` | players | joining, loading a LAU, staking, moving, refunds |

Optional add-ons have their own setup: `land-setup.html` (land and land rent), the relay desk's Power-ups panel
(power-ups) and `hall-setup.html` (the daily arcade). Land across a hub of Worlds, and its rent, are set up on
`world-launch.html` (`../worlds/README.md`). `treasury.html` makes a Treasury that sends each duel's cut back into
the game by fixed shares. Each add-on is registered on your gate once, for good, and
every page finds it there. The link players need never changes: it carries only your gate address.

This is the gate v4 version (`../contracts/DuelGate.sol`; what v4 adds: `../gate-v4/README.md`). What the independent review found and what changed
because of it is in `../review/README.md`.

## How the game works

1. Two players each put the same stake into the escrow, through your gate. The escrow is the dev's
   `CABSMarketMachine`, unmodified. Example: 100 each, pot 200. The gate takes stakes only in the token(s) you
   chose at setup, and refuses every stake until the escrow is tied to it for good (setup step 8).
2. You, the host, have a promise on record for that duel: "the winner is paid 180". That is 90% of the pot.
3. Your relay accepts the duel. The gate checks the promise, that both players have their own LAU, and that there
   is enough time left before refunds. It also locks each player's loadout: from now on a Charge counts at most the
   Fomalhaute on that LAU at this moment, so nothing added after acceptance helps. Power-up seals close here too.
   On a market with high tables it checks both ranks again, and with home turf it notes who defends their own
   square. From that block the players have the move window (fixed at setup) to move.
4. Each player moves once, from their own wallet, by pressing Move on the page. That calls the gate's `move`, which
   makes a single `CHEON.Su` call in your room and records the score it returns, called Charge, on chain with the
   block it landed in.
5. Your relay posts the result. The gate checks it against the recorded moves before anything is paid (see "What
   the gate checks" below). In that same transaction the escrow pays the winner 180 and the 10% fee of 20 lands on
   the relay wallet, which sends it on to your main wallet.
6. If only one player moved in time, that player wins once the move window is over. A tie or no moves means
   nothing is posted, and each player takes their full stake back after the refund window. No fee is taken on a
   refund.

Where the score comes from: a player's Charge is worked out from what their LAU holds, not their wallet.

- It is always below the amount of Fomalhaute in the LAU.
- With none of the room's own token in the LAU it is 1. With an empty LAU it is 0.
- It also depends on how much Eris the room holds, and it shifts as people play. Two players with exactly the same
  holdings can still score exactly the same Charge (it happened on a mainnet copy). A tie refunds both stakes.
- Gate v4 counts it at most the Fomalhaute that was on the LAU when the relay accepted.

The basic duel uses none of World, VITUS, H2O or GWAT; those come in only with the land add-on. The moves run on
the dev's contracts that are already live; the only things the market setup deploys are the dev's Z-Machine and
escrow (unmodified) and our gate.

### What the gate checks

When the relay posts, the gate refuses the result unless all of these hold:

- the sender is a relay: level exactly 5 on your market token. Your main wallet (level 255) cannot post, and
  neither can a player, whether as the sender or as the wallet behind the transaction;
- the pay figure equals the promise the duel was accepted with;
- the winner is one of the two LAUs that staked, and the winner moved;
- each Charge is the counted one (capped at the loadout locked at acceptance), times 1 + the home-turf bonus for a
  player defending their own square;
- the loser either did not move and the move window is over, or moved and scored a lower Charge. With power-ups
  registered the gate allows for the largest boost there is: the winner's Charge times 1.5 must be above the
  loser's, and the desk works out the boosts (see "Power-ups" in `../world-fixes/README.md`);
- the result text is a JSON object.

Refunds go per player: each side can be sent back once its own escrow time is up, by anyone, and the gate keeps
track so nothing is sent twice.

## How to host

**You need two wallets.** Your main wallet is the market creator. A second wallet is the relay: it needs PLS
for gas and must never play. Your main wallet needs its own LAU already (the market token is parented to it).

**1. Build the market (once).** Serve this folder on your own computer and open the setup page:

    cd own-chain/mainnet-setup
    python3 -m http.server 8080

Open `http://localhost:8080/setup.html`, connect your main wallet on PulseChain and fill in:

| Box | Default | Rule |
|---|---|---|
| market name, symbol | | |
| relay wallet | | not your main wallet |
| refund window | 8,640 blocks (about a day) | 100 to 100,000 blocks |
| room | the Zurich room | a contract on the chain |
| move window | 360 blocks | at least 10, and at least 40 fewer than the refund window |
| stake token | AFFECTION (AFF) | a contract on the chain |
| rank token (optional) | none | a contract on the chain; needed only with tiers |
| tiers (optional) | none | up to 4, written `500:0.002, 2000:0.005`: stakes of 500 or more need 0.002 rank, and so on; stakes rise and ranks never drop |
| home turf (optional) | 0% | 0 to 10%: the bonus for a player defending their own square (needs the land add-on) |

The refund window, room, move window, stake token, rank tiers and home turf are written into the gate and cannot be
changed later. To
change them, build a new market. Send the eight steps in order and download `addresses.json` at the end. The gate
address in it is what everything else uses.

**2. Put the player page online.** Copy these files to any static web host (GitHub Pages, Cloudflare Pages,
Netlify, your own server): `play.html`, `duel-common.js`, `arena.js`, `ethers.umd.min.js`. Nothing runs on the
server; the page talks to the player's wallet and to the public PulseChain RPC. The link players need is

    https://<your site>/play.html?gate=<your gate address>

The relay desk shows this link for you once it is connected. The page reads everything else (the room, the move
window, the stake tokens, and any land, rent, power-ups or hall) from the gate.

Also put a `market.json` next to the pages:

    {"chainId": 369, "gates": ["<your gate address>"]}

With it, the pages on your site refuse a link that names any other gate, so nobody can pass round a link to their
own contract under your site's name. The relay desk shows the exact text to put in it.

**Land (optional).** Open `land-setup.html` with your main wallet and send its seven steps; see "Land setup page"
below. The last step registers the land on your gate. An optional extra step adds land rent and registers it too.
The players' link stays the same. Copy `land-setup.html` next to the other pages only if you want it online; it is
for you, not for players.

**Power-ups (optional).** In the relay desk's "Power-ups" panel, with your main wallet: deploy PowerLog for this
market, then press "Register it on the gate (once, for good)". Then list the power tokens and their values there.
Every page then finds the PowerLog through the gate, and the desk applies the boosts when it picks the winner. Copy
`powerlog.js` (the bytecode the desk deploys, built by `build_powerlog.js`) next to `relay.html`.

**The daily arcade (optional).** To run a daily prize hall with Calm the Machine, open `hall-setup.html` with your
main wallet and send its six steps: open the hall for your gate, register it on the gate, list the pass tokens, set
the day's prize, send some days of prize stock, and set the price step and difficulty. Then put the arcade online
with the two folders side by side (the page loads the game from `../calm-arena/`):

    <your site>/mainnet-setup/  calm.html, arena.css, arena.js, ethers.umd.min.js, market.json
    <your site>/calm-arena/     engine/core.js, verify_run.js, prize-hook.js, game/ (the original game, unchanged)

The players' link is `https://<your site>/mainnet-setup/calm.html?gate=<gate address>`. Open
`relay.html?gate=<gate address>` with the relay wallet and press "Check the hall" in its "Prize hall" panel a few
times a day: it replays every run handed in and awards the wins, and records yesterday's duels. See
`../prize-hall/README.md`. Tell players plainly that you keep the pass fees and that prizes are game tokens.

**Each add-on is registered once and can never be swapped.** The gate refuses a second registration of the same
kind and refuses a contract that was made for another gate. Check the settings before you press register.

**3. Declare promises ahead.** Open `relay.html` with your main wallet and declare a few promises for the
stake size you expect. One promise is used up per duel. Without a matching promise the relay cannot accept.

**4. Run the desk.** Open `relay.html` with the relay wallet and leave it open while people play. Nothing
happens on its own: for each duel you press Accept when both stakes are in, Post when the moves are in
(or the move window is over), and Send cut. If the desk is not attended, duels wait, and after the refund
window players take their stakes back.

**5. What players do.** They open your link. The page walks a new player through creating a LAU, setting a
username, entering the game and registering on your market, then lets them load their LAU, start or match
a duel, move, and take a refund. To score more than 1 they need Fomalhaute and the room's own token inside
their LAU. In the rehearsals the host handed these out; on mainnet the Zurich room sells its token for
1,000,000 Zů each, and Fomalhaute has to come from someone who holds it.

## What it costs in gas

Measured on the local mainnet copy with gate v4. PLS figures use the gas price read from mainnet at one moment
(626,077 gwei); it moves.

| Who | What | Gas | About |
|---|---|---|---|
| Host | build the market, once (8 transactions) | 8,997,016 | 5,633 PLS |
| Host | add land, once (7 transactions) | 18,826,212 | 11,787 PLS |
| Host | land for a second market on the same World | 1,174,474 | 735 PLS |
| Host | each duel: promise 52,417 + accept 210,931 + post 237,320 + send cut 30,295 | 530,963 | 332 PLS |
| Player | get ready, once (LAU, username, enter, register) | 13,984,921 | 8,756 PLS |
| Player | start a duel (approve + stake) | 556,758 | 349 PLS |
| Player | match a duel (approve + join) | 395,493 | 248 PLS |
| Player | one move | 699,921 | 438 PLS |

Your cut is 10% of the pot, paid in the stake token. Each duel costs you about 293 PLS of gas whatever the
stake, so set a minimum stake where the cut is worth more than that.

## Before real stakes

- The gate and the add-ons are ours, new, and reviewed but not audited. Keep stakes small.
- The relay is trusted to post, but no longer free to name any winner: the gate checks the result against the
  moves it recorded (above). The relay can still choose not to post; then players refund after the refund window.
  With power-ups registered, inside the 1.5x band the gate relies on the desk's reading of the boosts.
- The player who moves second can see the first player's Charge first (the gate's `Moved` event is public).
  There is no rule for this yet.
- Never register (`ha()`) on your own market from your main wallet or relay wallet: it drops that wallet
  to level 1. The player page refuses to do it for those wallets.
- Never add a second owner to the escrow. The gate checks only that you gave up control; the pages also scan the
  escrow's owner history and refuse a market where anyone else is still an owner
  (`../duel-safety/test_escrow_paths.js`, section 6b).
- A staked game where the host keeps a cut can count as gambling depending on where you and your players
  live. Check before you open it to the public.
- The market token is a register and a message board for the market. It never holds stakes and is not
  something to sell. Tell players that you keep the 10% cut, and the pass fees if you run the arcade.
- Tested only on local copies of mainnet with stand-in wallets. Not yet tried with a real wallet extension
  or on mainnet. Do a first duel yourself with two small wallets before sharing the link.

# Market setup page

`setup.html` sets up one market on PulseChain from your own wallet. Each step is a transaction you
confirm in your wallet; the page never handles a private key.

## What it sets up

1. **Market token** - registered through the dev's live PKMinter (`0x9f4E1471e614747A9a56A33eb0338671ebA1dE2B`).
   Parented to your LAU. You are level 255 on it. Players register on it with `ha()`, you record each payout
   promise on it with `ho()`, and results are recorded on it as `TTDATA`.
2. **Z-Machine** - the dev's `solidity/bin/zmachine.yul`, unmodified. Not on mainnet today.
3. **Escrow** - the dev's `CABSMarketMachine`, unmodified. Not on mainnet today. Holds the stakes and
   takes the 10% fee.
4. **Gate** - ours (`../contracts/DuelGate.sol`). Ties the token and the escrow together, and fixes the room, the
   move window, the refund window and the stake token for good. Records each move and checks every result.
   Reviewed, not audited.
5. Escrow pointed at the gate.
6. Your relay wallet set to level 5 on the token.
7. The gate set to level 5 on the token.
8. Control of the escrow given up (`renounceOwnership`). Until then its owner could point it at another contract and
   release the stakes there, so the gate refuses every stake until this step is done. After it nobody can, you
   included. See `../duel-safety/README.md`.

## How to open it

Browser wallets usually do not connect to a page opened straight from disk, so serve this folder locally. The
host pages (`setup.html`, `land-setup.html`, `hall-setup.html`, `relay.html`) share their look from `arena.css` and
`arena.js`, so keep those two files in the same folder:

    cd own-chain/mainnet-setup
    python3 -m http.server 8080

Then open `http://localhost:8080/setup.html` in the browser that has your wallet, switch the wallet to
PulseChain, fill in the boxes, press Connect, and send the eight steps in order. Progress is saved in the
browser, so a reload does not repeat a finished step. Download `addresses.json` at the end and keep it.

## What was tested

On a fresh local copy of mainnet, driven in headless Chromium with a stand-in wallet object that forwarded to the
copy (`../mainnet-rehearsal/test_setup_page.js`, latest output in `../retest/v4/test_setup_page.out.txt`):

- all eight steps went through: 8 transactions, 8,997,016 gas in total;
- in normal mode the page refuses any chain that is not 369;
- a move window too long for the refund window is refused before anything is sent;
- step 6 refuses an empty relay address and refuses your own address as relay;
- the summary shows the fixed rules read back from the gate, and "Escrow control: given up";
- after step 8 the host wallet is no longer an owner of the escrow (checked with `owner(address)`);
- after a reload all eight steps show as done and nothing can be re-sent.

Not tested: a real wallet extension, and real mainnet.

## Things to know

- The gate is new and not audited. Keep stakes small.
- Never call `ha()` on your own market token from the market creator wallet: it sets your level to 1.
- Only the relay (level exactly 5) can accept and post. Your own wallet (level 255) cannot, and nor can players.
- The one signing key the PKMinter needs is made in the page, used once and discarded, so no more of the
  market token can be minted later. The token never holds the stakes.
- This page only sets the market up. Running duels day to day is done from `relay.html` (below).
- `setup.html` is generated: edit `setup.template.html` and run `build_setup_page.js`.
  `ethers.umd.min.js` is ethers 6.17.0 (MIT), copied unchanged from the npm package.

# Relay desk

`relay.html` runs the market day to day. Open it the same way (`http://localhost:8080/relay.html`, or
`relay.html?gate=<gate address>`), paste the gate address from `addresses.json` if it is not in the link, and
connect. The desk reads the market's rules and every registered add-on from the gate. What you can do depends on
the wallet you connect:

- **Market creator wallet (level 255)** - declares promises. Each duel uses up one promise: the amount the
  winner is paid, 90% of the pot. Declare one for a waiting duel, or several ahead so the relay never waits.
  A promise is used up when the relay accepts the duel, even if that duel is later refunded. Also registers
  add-ons (power-ups from this desk).
- **Relay wallet (level 5)** - accepts a duel once both stakes are in, sees both players' recorded moves and
  scores, posts the result (the escrow pays the winner in the same transaction), and sends the cut on to the market
  creator. It can also send stakes back once the refund window has passed.
- **Any other wallet** - can only watch.
- **Land: pay your landholders** (any wallet; World's owner can also allow the token) - pays everyone who claimed
  the room's square on World their Buzz in VITUS or H2O, through World's own `Distribute`. It buys what you are
  short of from Maria's reserve (1 WM a VITUS, 1 Call an H2O). See "The rest of World on the pages" in
  `../world-fixes/README.md`.
- **Land rent** (the host sets and stocks; any wallet can read) - for a market with LandRent: the day, each
  token's rent per square today and from the next day, the free stock and your balance. Set the daily rent per
  square for a token (from the next day), send tokens in, or take back stock not set aside for today (more than
  that is refused before anything is sent). See "Land rent" in `../world-fixes/README.md`.
- **Power-ups** (the market creator deploys and registers; the host lists tokens and sets the rules; any wallet can
  read) - deploy PowerLog for this market (cap, cooldown, reveal window), register it on the gate, list a token as
  "% a token" or "% for 1% of its supply", and change the settings. A reveal window that does not fit before
  refunds open is refused. Each battle then shows both players' power-ups and waits while a seal can still be
  opened; the result it posts names the PowerLog and both boosts. See "Power-ups" in `../world-fixes/README.md`.
- **Prize hall** - checks and awards arcade runs and records duels for the hall's points. See
  `../prize-hall/README.md`.

Every action is a transaction you confirm in your wallet. The page never handles a private key.

## Rules the desk applies

- A player's move is what the gate recorded for that duel: one `gate.move` per player, inside the move window
  that starts at the block the relay accepted. A `CHEON.Su` sent straight to the room, not through the gate, does
  not count. Nothing is replayed, so a balance change in the same block cannot change a score after the fact.
- Higher Charge wins. If only one player moved by the end of the move window, that player wins. A tie, or no moves,
  means nothing is posted and the stakes are refunded after the refund window, with no fee.
- With power-ups: a battle is decided at once when no seal still to be opened could turn it; it waits
  ("revealing") while one could; once the reveal time is over, a seal never opened counts for nothing.
- The room and the move window are the gate's own; the desk cannot change them. They are written into the posted
  result.

## What was tested

On a fresh local copy of mainnet, in headless Chromium with stand-in wallet objects, on a market the setup page had
just built with a 300-block refund window and a 40-block move window (`../mainnet-rehearsal/test_relay_page.js`,
latest output in `../retest/v4/test_relay_page.out.txt`): 49 checks, all passed.

- Normal mode refuses any chain that is not 369, and ignores an RPC address given in the address bar. A rehearsal
  link cannot point a mainnet wallet at another RPC either. An address that is not a gate is refused.
- Relay, market creator, player and outsider wallets each get the right role; players and outsiders get no buttons.
- Duel 101, both move: a `CHEON.Su` sent straight to the room is not counted; a second move through the gate is
  refused; the page's two scores equal what the gate's `Moved` events recorded; posting paid the winner +80 net,
  loser -100, cut 20 to the relay, then to the market creator.
- Duel 102, one player moves: the gate itself refuses a post before the move window is over ("the other player
  can still move"), then refuses the late player's move; the mover wins.
- Duel 103, nobody moves: nothing can be posted; refunded in full after the refund window.
- Duel 104, a Fomalhaute transfer and a move in the same block: the page shows the Charge the gate recorded, so the
  same-block change cannot fool it. Refunded in full.
- Duel 105, never accepted: the page will not accept it once it is too close to its refund time. Refunded in full.
- After a reload every duel shows its final state and nothing is left to send.

Not tested: a real wallet extension, and a real duel on mainnet.

## Things to know

- The second player to move can see the first player's score before moving. That is still open; keep stakes small.
- Players use `play.html` (below). By hand it is: `ha()` on the market token, approve the gate for the
  stake, `stake` or `join` on the gate, and after the duel is accepted `move` on the gate.
- Whether a cut has been sent on is remembered only in the browser that sent it.
- Post before the refund time. After it, anyone can send the stakes back instead.

# Land setup page

`land-setup.html` adds land to a market you already host. Built from `land-setup.template.html` by
`build_land_setup_page.js` (it inserts our compiled World, WAR, GWAT, LandDeeds and LandRent).

- Enter your gate address (from addresses.json), then connect the wallet that created the market. The room is
  the gate's own. The page refuses any other wallet, an address that is not a duel gate, and a room that is not on
  Maria's map.
- Seven steps, each a transaction you confirm: deploy WORLD, `World.Genesis()` (makes VITUS), deploy WAR,
  `WAR.Genesis()` (makes H2O), deploy GWAT, deploy LandDeeds for your gate and room, and register LandDeeds on the
  gate. 18,826,212 gas in all; the page shows each step's gas and, on mainnet, the PLS at today's gas price.
  Progress is saved on this browser, so you can stop and come back.
- A second market can reuse the same World: open "Already have a World", paste its WORLD, WAR and GWAT, and only
  the LandDeeds and register steps are left (1,092,636 gas). The page checks that WAR belongs to that World, GWAT to
  that WAR, and that both Genesis calls have run.
- At the end: every address and a download of `land.json`. The players' link does not change.
- Then an optional step, **land rent**: the length of a rent day in blocks (8,640 is about a day) and how many days
  a land win keeps paying (1 to 365, 7 suggested), then a deploy and a register on the gate. It lists the room's own
  square. Set the rent and stock it on the relay desk.

Tested on the local mainnet copy in headless Chromium (`../world-fixes/test_land_setup_page.js`, latest output in
`../retest/v4/test_land_setup_page.out.txt`): 23 checks, all passed. The play page then read the new land through
the gate, and a player claimed the square on the new World from it.

# Treasury page

`treasury.html` makes and runs the market's Treasury (`../contracts/Treasury.sol`, ours; how it works:
`../economy/ECONOMY.md`, section 10). Built from `treasury.template.html` by `build_treasury_page.js` (it inserts our
compiled Treasury). Open it with `?gate=<your gate>`; once a Treasury is made the page gives the link with
`&treasury=` added, for the relay.

- **Make it** (the market creator only, once): six shares in percent that must add up to 100 (gas to the relay,
  your own share, land rent, arcade prizes, target prizes, liquidity), the relay wallet (checked: it must be at
  level 5 on the market token), the hub's Targets contract if there is a target share, and up to 8 partner tokens
  for liquidity and charters (WPLS, AFF, Fomalhaute, Eris and Tethys are ticked). None of it can be changed later.
  About 4.66 million gas.
- **The books**, for anyone: per token what came in, the cuts owed and paid, any cut not paid in, and what is held;
  each bucket and what a release would send now. It also checks the market's land rent (LandRent or HubRent) and
  prize hall, and says if either has no rent or prize set in a token, because the Treasury sends nothing for that token.
- **Cuts to pay in**: the page reads the gate's settled duels and lists the ones whose cut is not paid in. The
  relay pays them all in one transaction (it approves the total first). Anyone can see a cut that was not paid in.
- **Send a bucket**: anyone can send gas to the relay, the host share to you, land rent to the land (once a day) and
  arcade prizes to the hall (once a period), each only where it is fixed to go. Anyone can pay in a token or count
  tokens sent by plain transfer.
- **Your buckets** (only the market creator sees this panel): make the Treasury an owner of your World, post a
  target from the target bucket, and bring an ended target's prize back. Add liquidity to a PulseX pool with a
  partner token (its pool tokens stay in the Treasury for good). Charter a pool and pay its liquidity providers
  (at most 2% of its side a day, inside a price band set by the slippage you choose). If you hold shares of a pool
  you charter, you are paid too: tell your players.

Tested on the local mainnet copy in headless Chromium, on a hub market with HubRent and a prize hall
(`../economy/test_treasury_page.js`, output in `../retest/treasury-page/`): 42 checks, all passed, no page errors.

![Treasury page](../economy/treasury_books.png)

# Host pages' look

The host pages share the player page's look, from `arena.css` and `arena.js`: a keep under the moon, a host
bar with your crest and role, the setup steps as a quest list (a check on each step done, the next one lit, a
progress bar), and on the relay desk each battle as a card with both crests, Charge bars, a crown on the leader and a
banner saying what the battle needs next (Needs a promise, Ready to accept, Ready to post, Send the cut, Paid).

# Player page

`play.html` is what players open. It looks like a game: a night arena under the moon with the market's name as
the title, a player bar with the player's crest (a shield drawn from their address), name, Charge bar and item
slots (VITUS, H2O, deed), battle cards with both crests face to face, the pot, Charge bars and a crown on the
winner, and a small map of the room's square under its deed holder's colour. It takes only the gate address from
the link and reads the market's rules and add-ons from the gate. Before it lets anyone stake it checks that the
escrow is tied to the gate and that nobody else is still an owner of it. It reads the chain with the same code as
the relay desk (`duel-common.js`), so a player sees the same moves and scores you do.

- **Get ready** - a checklist that shows only the next step: create a LAU (or paste one you own), set a
  username (12 characters at most), enter the game, register on the market. A wallet that is the host or
  the relay is told it cannot play and is not offered the register button.
- **Your strength** - what the LAU and the wallet hold of the room token and Fomalhaute, the Charge a move
  would score right now, and buttons to move tokens into the LAU and back out.
- **Start a duel** - opponent's wallet address, stake token (one the market takes), stake. The page approves the
  gate if needed and stakes.
- **Your duels** - match a challenge, move once the duel is accepted, see both scores, and take the stake
  back after the refund window if no result was posted.
- **Land** (when the market has land registered) - who holds the room's square, its Bun, your Buzz, your VITUS and
  H2O. Buttons to claim the square on World, try WAR.Faa for H2O, take VITUS or H2O out of your YUE, sell it back
  for WM or Call (1:1), and found a room with GWAT (only in a room of at least 777 tokens, once someone has claimed
  there; one each). The holder can put the square on a duel before matching it; each duel says whether land is on
  it, and the winner gets Claim the land. If World refuses a claim on that block (its META divides by zero on some
  chain states), the page says so and sends nothing; it goes through again after the next move in the room. Tested
  in `../world-fixes/test_land_page.js` (26 checks, all passed).
- **Rent** (when the market has land rent registered) - on the land card, what the square pays its deed holder
  today and when the day ends. The holder gets "Collect today's rent" (the page names their newest land win on the
  square); anyone else is told why not: not the holder, already collected today, or the land win is too old. Tested
  in `../world-fixes/test_land_rent_pages.js` (34 checks, all passed).
- **Power-ups** (when the market has power-ups registered) - a card lists each power token's value and what you
  hold, have cooling down and have free. On each duel: your opponent's free power, a picker to seal a token and an
  amount (or no power-up) before you move, and "Open my seal" once both have moved. Moving without a seal seals your
  choice first. The choice and its salt stay in this browser. Tested in `../world-fixes/test_power_pages.js`
  (44 checks, all passed).

## What was tested

Same local mainnet copy and market as the relay desk test, in headless Chromium with stand-in wallets
(`../mainnet-rehearsal/test_play_page.js`, latest output in `../retest/v4/test_play_page.out.txt`): 42 checks, all
passed.

- Normal mode refuses any chain that is not 369. A link with no gate address is refused. A site whose
  `market.json` names another gate refuses the link; with the site's own gate in it the same link connects.
- Host and relay wallets cannot register or start a duel, and their levels are unchanged afterwards.
- A brand-new wallet got ready through the page in 4 transactions (13,984,926 gas). The new LAU is
  remembered across a reload.
- Empty LAU: Charge 0. Tokens in the wallet did not change it. After moving them into the LAU the Charge
  was above 0 and below the LAU's Fomalhaute. Taking tokens back out works; taking out too much is refused.
- A duel played through the pages: each player's page showed the Charge the gate recorded for the mined move, a
  second move was refused, the relay desk read the same two scores, and the result was winner +80, loser -100,
  host +20, relay 0, with nothing left in the escrow or gate.
- One player moves, the other does not: the late player's page removes the move button after the move window
  and the mover wins.
- Opponent never matches: the player takes the full stake back after the refund window, no fee.

`play_page_mid_duel.png` is the page partway through a duel (from the earlier gate; the layout is the same). Not
tested: a real wallet extension, and real mainnet.

Latest run of every page and rehearsal: `../retest/README.md`.
