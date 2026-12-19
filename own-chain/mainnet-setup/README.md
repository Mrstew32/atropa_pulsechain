# Hosting a duel market: start here

Three pages, all in this folder. Each one only asks your wallet to confirm transactions; none of them
handles a private key.

| Page | Who opens it | What it is for |
|---|---|---|
| `setup.html` | you, once, with your main wallet | builds the market: 8 transactions |
| `relay.html` | you, with your main wallet or your relay wallet | runs the market day to day |
| `play.html` | players | joining, loading a LAU, staking, moving, refunds |

## How the game works

1. Two players each put the same stake into the escrow (the dev's `CABSMarketMachine`, unmodified). Example:
   100 each, pot 200.
2. You, the host, have a promise on record for that duel: "the winner is paid 180". That is 90% of the pot.
3. Your relay accepts the duel. From that block the players have a set number of blocks to move.
4. Each player makes one move: a single `CHEON.Su` call in the room (the Zurich room unless you choose
   another). The dev's live contracts work out a score for that move, called Charge.
5. Your relay posts the result. In that same transaction the escrow pays the winner 180 and the 10% fee
   of 20 lands on the relay wallet, which sends it on to your main wallet.
6. If only one player moved in time, that player wins. A tie, no moves, or a move the page could not
   confirm means nothing is posted, and both players take their full stake back after the refund window.
   No fee is taken on a refund.

Where the score comes from: a player's Charge is worked out from what their LAU holds, not their wallet.

- It is always below the amount of Fomalhaute in the LAU.
- With none of the room's own token in the LAU it is 1. With an empty LAU it is 0.
- It also depends on how much Eris the room holds, and it shifts every time anyone plays, so two moves
  never score quite the same.

None of World, VITUS, H2O or GWAT is used. The moves run on the dev's contracts that are already live;
the only things that get deployed are the dev's Z-Machine and escrow (unmodified) and our gate.

## How to host

**You need two wallets.** Your main wallet is the market creator. A second wallet is the relay: it needs PLS
for gas and must never play. Your main wallet needs its own LAU already (the market token is parented to it).

**1. Build the market (once).** Serve this folder on your own computer and open the setup page:

    cd own-chain/mainnet-setup
    python3 -m http.server 8080

Open `http://localhost:8080/setup.html`, connect your main wallet on PulseChain, fill in the market name,
symbol, relay wallet address and refund window, and send the eight steps in order. Download
`addresses.json` at the end and keep it. The gate address in it is what everything else uses.

**2. Put the player page online.** Copy these four files to any static web host (GitHub Pages, Cloudflare
Pages, Netlify, your own server): `play.html`, `duel-common.js`, `arena.js`, `ethers.umd.min.js`. Nothing runs on the
server; the page talks to the player's wallet and to the public PulseChain RPC. The link players need is

    https://<your site>/play.html?gate=<your gate address>

The relay desk shows this link for you once it is connected. If you change the room or the move window on
the desk, the link carries those too, and players must use the matching link.

**Land (optional).** To add land to your market, open `land-setup.html` with your main wallet (the one that
created the market) and follow its steps; see "Land setup page" below. It ends with the players' link, which is
the one above plus `&land=<LandDeeds address>`, and `&rent=<LandRent address>` if you add land rent (its optional
last step). Copy `land-setup.html` next to the other pages only if you want it online; it is for you, not for
players.

**Power-ups (optional).** Deploy PowerLog from the relay desk's "Power-ups" panel with your main wallet, then list
the power tokens and their values there. The players' link gets `&power=<PowerLog address>`, and the desk needs the
same address in its "Power-up contract" box, because it applies the boosts when it picks the winner. Copy
`powerlog.js` (the bytecode the desk deploys, built by `build_powerlog.js`) next to `relay.html`.

**The daily arcade (optional).** To run a daily prize hall with Calm the Machine, open `hall-setup.html` with
your main wallet and send its five steps: it opens the hall for your gate, lists the pass tokens, sets the day's
prize, sends some days of prize stock, and sets the price step and difficulty. Then put the arcade online with the
two folders side by side (the page loads the game from `../calm-arena/`):

    <your site>/mainnet-setup/  calm.html, arena.css, arena.js, ethers.umd.min.js
    <your site>/calm-arena/     engine/core.js, verify_run.js, prize-hook.js, game/ (the original game, unchanged)

The players' link is `https://<your site>/mainnet-setup/calm.html?hall=<hall address>`. Open
`relay.html?hall=<hall address>` with the relay wallet and press "Check the hall" in its "Prize hall" panel a few times
a day: it replays every run handed in and awards the wins, and records yesterday's duels. See
`../prize-hall/README.md`. Tell players plainly that you keep the pass fees and that prizes are game tokens.

**3. Declare promises ahead.** Open `relay.html` with your main wallet and declare a few promises for the
stake size you expect. One promise is used up per duel. Without a matching promise the relay cannot accept.

**4. Run the desk.** Open `relay.html` with the relay wallet and leave it open while people play. Nothing
happens on its own: for each duel you press Accept when both stakes are in, Post when the moves are in
(or the deadline has passed), and Send cut. If the desk is not attended, duels wait, and after the refund
window players take their stakes back.

**5. What players do.** They open your link. The page walks a new player through creating a LAU, setting a
username, entering the game and registering on your market, then lets them load their LAU, start or match
a duel, move, and take a refund. To score more than 1 they need Fomalhaute and the room's own token inside
their LAU. In the rehearsal the host handed these out; on mainnet the Zurich room sells its token for
1,000,000 Zů each, and Fomalhaute has to come from someone who holds it.

## What it costs in gas

Measured on the local mainnet copy. PLS figures use the gas price read from mainnet at one moment
(626,077 gwei); it moves.

| Who | What | Gas | About |
|---|---|---|---|
| Host | build the market, once (8 transactions) | 7,142,144 | 4,470 PLS |
| Host | each duel: promise + accept + post + send cut | 436,771 | 273 PLS |
| Player | get ready, once (LAU, username, enter, register) | 13,984,808 | 8,760 PLS |
| Player | start a duel (approve + stake) | 545,398 | 341 PLS |
| Player | match a duel (approve + join) | 388,349 | 243 PLS |
| Player | one move | 638,240 | 400 PLS |

Your cut is 10% of the pot, paid in the stake token. Each duel costs you about 273 PLS of gas whatever the
stake, so set a minimum stake where the cut is worth more than that.

## Before real stakes

- The gate is ours, new and unaudited. Keep stakes small.
- The relay is trusted. It decides what result is posted. The gate only checks that the poster is an
  approved relay, is not one of the players, and names one of the two who staked.
- The player who moves second can see the first player's score first. There is no rule for this yet.
- Never register (`ha()`) on your own market from your main wallet or relay wallet: it drops that wallet
  to level 1. The player page refuses to do it for those wallets.
- A staked game where the host keeps a cut can count as gambling depending on where you and your players
  live. Check before you open it to the public.
- The market token is a register and a message board for the market. It never holds stakes and is not
  something to sell.
- Tested only on a local copy of mainnet with stand-in wallets. Not yet tried with a real wallet extension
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
4. **Gate** - ours (`../contracts/DuelGate.sol`). Ties the token and the escrow together. Unaudited.
5. Escrow pointed at the gate.
6. Your relay wallet set to level 5 on the token.
7. The gate set to level 5 on the token.
8. Control of the escrow given up (`renounceOwnership`). Until then its owner could point it at another contract and
   release the stakes there. After it nobody can, you included. See `../duel-safety/README.md`.

## How to open it

Browser wallets usually do not connect to a page opened straight from disk, so serve this folder locally. The
host pages (`setup.html`, `land-setup.html`, `relay.html`) share their look from `arena.css` and `arena.js`, so
keep those two files in the same folder:

    cd own-chain/mainnet-setup
    python3 -m http.server 8080

Then open `http://localhost:8080/setup.html` in the browser that has your wallet, switch the wallet to
PulseChain, fill in the name, symbol and relay address, press Connect, and send the eight steps in order.
Progress is saved in the browser, so a reload does not repeat a finished step. Download `addresses.json`
at the end and keep it.

## What was tested

On a local copy of mainnet (fork block 28329150), driven in headless Chromium with a stand-in wallet object
that forwarded to the copy (`../mainnet-rehearsal/test_setup_page.js`):

- all eight steps went through: 8 transactions, 7,142,144 gas in total (rerun on 2026-12-19 at fork block 28,344,708);
- in normal mode the page refuses any chain that is not 369;
- step 6 refuses an empty relay address and refuses your own address as relay;
- after step 8 the host wallet is no longer an owner of the escrow (checked with `owner(address)`);
- after a reload all eight steps show as done and nothing can be re-sent;
- a full duel then ran on the market the page built: 180 to the winner, 20 to the market creator
  (`../mainnet-rehearsal/duel_on_page_market.out.txt`).

Not tested: a real wallet extension, and real mainnet.

## Things to know

- The gate is new and unaudited. Keep stakes small.
- Never call `ha()` on your own market token from the market creator wallet: it sets your level to 1.
- Your own wallet (level 255) can post results too, because the gate accepts any level 5 or higher.
  Players and outsiders cannot. In `duel_on_page_market.out.txt` the line marked "NOT BLOCKED" is this.
- The one signing key the PKMinter needs is made in the page, used once and discarded, so no more of the
  market token can be minted later. The token never holds the stakes.
- This page only sets the market up. Running duels day to day is done from `relay.html` (below).
- `setup.html` is generated: edit `setup.template.html` and run `build_setup_page.js`.
  `ethers.umd.min.js` is ethers 6.17.0 (MIT), copied unchanged from the npm package.

# Relay desk

`relay.html` runs the market day to day. Open it the same way (`http://localhost:8080/relay.html`), paste the
gate address from `addresses.json`, and connect. What you can do depends on the wallet you connect:

- **Market creator wallet (level 255)** - declares promises. Each duel uses up one promise: the amount the
  winner is paid, 90% of the pot. Declare one for a waiting duel, or several ahead so the relay never waits.
  A promise is used up when the relay accepts the duel, even if that duel is later refunded.
- **Relay wallet (level 5)** - accepts a duel once both stakes are in, sees both players' moves and scores,
  posts the result (the escrow pays the winner in the same transaction), and sends the cut on to the market
  creator. It can also send stakes back once the refund window has passed.
- **Any other wallet** - can only watch.
- **Land: pay your landholders** (any wallet; World's owner can also allow the token) - pays everyone who claimed
  the room's square on World their Buzz in VITUS or H2O, through World's own `Distribute`. It buys what you are
  short of from Maria's reserve (1 WM a VITUS, 1 Call an H2O). Open the desk with `&land=<LandDeeds address>` or
  paste the address in the panel. See "The rest of World on the pages" in `../world-fixes/README.md`.
- **Land rent** (the host sets and stocks; any wallet can read) - for a market with LandRent: the day, each
  token's rent per square today and from the next day, the free stock and your balance. Set the daily rent per
  square for a token (from the next day), send tokens in, or take back stock not set aside for today (more than
  that is refused before anything is sent). Open the desk with `&rent=<LandRent address>` or paste the address in
  the panel. See "Land rent" in `../world-fixes/README.md`.
- **Power-ups** (the market creator deploys; the host lists tokens and sets the rules; any wallet can read) - deploy
  PowerLog for this market (cap, cooldown, reveal window), list a token as "% a token" or "% for 1% of its supply",
  and change the settings. A reveal window that does not fit before refunds open is refused. With the PowerLog in
  the "Power-up contract" box, each battle shows both players' power-ups and waits while a seal can still be opened;
  the result it posts names the PowerLog and both boosts. See "Power-ups" in `../world-fixes/README.md`.

Every action is a transaction you confirm in your wallet. The page never handles a private key.

## Rules the desk applies

- A duel counts each player's first direct `CHEON.Su(room)` transaction sent after the block where the relay
  accepted the duel and no later than the move deadline (accept block + move window). Later moves are ignored.
- Higher Charge wins. If only one player moved by the deadline, that player wins. A tie, or no moves, means
  nothing is posted and the stakes are refunded after the refund window, with no fee.
- The room (default: the Zurich room) and the move window (default: 360 blocks) are set on the page. They are
  fixed for a duel when it is accepted and written into the posted result.

## How scores are read

`Su` does not log its score and the public RPC cannot trace transactions. The page finds each player's
transactions by walking the wallet's own transaction count, replays the move with `eth_call` at the block
before it landed, and then checks the replay: the bars the replay returns must equal what the player's YUE
stored, the player must have sent one transaction in that block, and the three balances the Charge depends on
(Eris in the room, room token and Fomalhaute in the LAU) must be the same before and after the block. A move
that fails any check is shown as not confirmed and the page will not post a result for that duel.

This needs an RPC that keeps old state. `https://rpc.pulsechain.com` does. On mainnet a move is counted once
it is 3 blocks deep.

## What was tested

On a local copy of mainnet (fork block 28331186), in headless Chromium with stand-in wallet objects, on a market
the setup page had just built with a 300-block refund window (`../mainnet-rehearsal/test_relay_page.js`,
output in `test_relay_page.out.txt`): 44 checks, all passed.

- Normal mode refuses any chain that is not 369, and ignores an RPC address given in the address bar. A rehearsal
  link cannot point a mainnet wallet at another RPC either.
- Relay, market creator, player and outsider wallets each get the right role; players and outsiders get no buttons.
- Duel 101, both move: the page's two scores equal what the mined transactions returned; a second move by the
  same player is ignored; posting paid the winner +80 net, loser -100, cut 20 to the relay, then to the market creator.
- Duel 102, one player moves: nothing can be posted before the deadline; after it, the mover wins and a late
  move by the other player is not counted.
- Duel 103, nobody moves: nothing can be posted; refunded in full after the refund window.
- Duel 104, a balance change and a move in the same block: the replay gave 789892822417532837, the real
  transaction returned 7789892822417532837, and the page refused to use it. Refunded in full.
- Duel 105, never accepted: the page will not accept it once it is too close to its refund time. Refunded in full.
- After a reload every duel shows its final state and nothing is left to send.

Against real mainnet, read-only (`../mainnet-rehearsal/relay_reads_on_mainnet.js`): the reading code both pages
share (`duel-common.js`) found a real past `Su` transaction, replayed it and confirmed it against what the
chain stored.

Not tested: a real wallet extension, and a real duel on mainnet.

## Things to know

- The relay is trusted: it decides what gets posted. The gate only checks that the poster is an approved
  relay, is not a player, and that the winner is one of the two who staked.
- The second player to move can see the first player's score before moving. That is still open; keep stakes small.
- A player in two duels at once can have one move count for both.
- Players use `play.html` (below). By hand it is: `ha()` on the market token, approve the gate for the
  stake, `stake` or `join` on the gate, and after the duel is accepted `CHEON.Su(room)`.
- Whether a cut has been sent on is remembered only in the browser that sent it.
- Post before the refund time. After it, anyone can send both stakes back instead.

# Land setup page

`land-setup.html` adds land to a market you already host. Built from `land-setup.template.html` by
`build_land_setup_page.js` (it inserts our compiled World, WAR, GWAT, LandDeeds and LandRent).

- Enter your gate address (from addresses.json) and the room, then connect the wallet that created the market.
  The page refuses any other wallet, an address that is not a duel gate, and a room that is not on Maria's map.
- Six steps, each a transaction you confirm: deploy WORLD, `World.Genesis()` (makes VITUS), deploy WAR,
  `WAR.Genesis()` (makes H2O), deploy GWAT, deploy LandDeeds for your gate and room. About 18.4 million gas in
  all; the page shows each step's gas and, on mainnet, the PLS at today's gas price. Progress is saved on this
  browser, so you can stop and come back.
- A second market or room can reuse the same World: open "Already have a World", paste its WORLD, WAR and GWAT,
  and only the LandDeeds step is left (about 0.75 million gas). The page checks that WAR belongs to that World,
  GWAT to that WAR, and that both Genesis calls have run.
- At the end: every address, the players' link with `&land=`, and a download of `land.json`.
- Then an optional step, **land rent**: the length of a rent day in blocks (8,640 is about a day) and how many days
  a land win keeps paying (1 to 365, 7 suggested), then one deploy (about 2 million gas). It lists the room's own
  square. The players' link and `land.json` then carry `&rent=`. Set the rent and stock it on the relay desk.

Tested on the local mainnet copy in headless Chromium (`../world-fixes/test_land_setup_page.js`, output in
`../world-fixes/test_land_setup_page.out.txt`): 19 checks, all passed. The full setup used 18,399,413 gas; a
second room on the same World 747,699. The play page then read the new land, and a player claimed the square on
the new World from it.

# Host pages' look

The three host pages share the player page's look, from `arena.css` and `arena.js`: a keep under the moon, a host
bar with your crest and role, the setup steps as a quest list (a check on each step done, the next one lit, a
progress bar), and on the relay desk each battle as a card with both crests, Charge bars, a crown on the leader and a
banner saying what the battle needs next (Needs a promise, Ready to accept, Ready to post, Send the cut, Paid).
Every id and message the tests read is unchanged.

# Player page

`play.html` is what players open. It looks like a game: a night arena under the moon with the market's name as
the title, a player bar with the player's crest (a shield drawn from their address), name, Charge bar and item
slots (VITUS, H2O, deed), battle cards with both crests face to face, the pot, Charge bars and a crown on the
winner, and a small map of the room's square under its deed holder's colour. It takes the gate address (and the
room and move window, if you changed them) from the link. It reads the chain with the same code as the relay desk (`duel-common.js`), so a
player sees the same moves and scores you do.

- **Get ready** - a checklist that shows only the next step: create a LAU (or paste one you own), set a
  username (12 characters at most), enter the game, register on the market. A wallet that is the host or
  the relay is told it cannot play and is not offered the register button.
- **Your strength** - what the LAU and the wallet hold of the room token and Fomalhaute, the Charge a move
  would score right now, and buttons to move tokens into the LAU and back out.
- **Start a duel** - opponent's wallet address, stake token, stake. The page approves the gate if needed
  and stakes.
- **Your duels** - match a challenge, move once the duel is accepted, see both scores, and take the stake
  back after the refund window if no result was posted.
- **Land** (only with `&land=` in the link) - who holds the room's square, its Bun, your Buzz, your VITUS and
  H2O. Buttons to claim the square on World, try WAR.Faa for H2O, take VITUS or H2O out of your YUE, sell it back
  for WM or Call (1:1), and found a room with GWAT (only in a room of at least 777 tokens, once someone has claimed
  there; one each). Start a duel gets a box to put the square on it; each duel says whether land is on it, and the winner gets Claim the
  land. If World refuses a claim on that block (its META divides by zero on some chain states), the page
  says so and sends nothing; it goes through again after the next move in the room. Tested in
  `../world-fixes/test_land_page.js` (21 checks, plus one each time World refuses a claim; all passed. Latest
  run of every page: `../retest/README.md`).
- **Rent** (only with `&rent=` in the link) - on the land card, what the square pays its deed holder today and when
  the day ends. The holder gets "Collect today's rent" (the page names their newest land win on the square);
  anyone else is told why not: not the holder, already collected today, or the land win is too old. Tested in
  `../world-fixes/test_land_rent_pages.js`.
- **Power-ups** (only with `&power=` in the link) - a card lists each power token's value and what you hold, have
  cooling down and have free. On each duel: your opponent's free power, a picker to seal a token and an amount (or
  no power-up) before you move, and "Open my seal" once both have moved. Moving without a seal seals your choice
  first. The choice and its salt stay in this browser. Tested in `../world-fixes/test_power_pages.js`.

## What was tested

Same local mainnet copy and market as the relay desk test, in headless Chromium with stand-in wallets
(`../mainnet-rehearsal/test_play_page.js`, output in `test_play_page.out.txt`): 40 checks, all passed.

- Normal mode refuses any chain that is not 369. A link with no gate address is refused.
- Host and relay wallets cannot register or start a duel, and their levels are unchanged afterwards.
- A brand-new wallet got ready through the page in 4 transactions (13,984,808 gas). The new LAU is
  remembered across a reload.
- Empty LAU: Charge 0. Tokens in the wallet did not change it. After moving them into the LAU the Charge
  was above 0 and below the LAU's Fomalhaute. Taking tokens back out works; taking out too much is refused.
- A duel played through the pages: each player's page showed the same score the mined move returned, the
  relay desk read the same two scores, and the result was winner +80, loser -100, host +20, relay 0, with
  nothing left in the escrow or gate.
- One player moves, the other does not: the late player's page removes the move button after the deadline
  and the mover wins.
- Opponent never matches: the player takes the full stake back after the refund window.

`play_page_mid_duel.png` is the page partway through a duel. Not tested: a real wallet extension, and real mainnet.
