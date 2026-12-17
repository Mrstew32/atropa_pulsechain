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

## How to open it

Browser wallets usually do not connect to a page opened straight from disk, so serve this folder locally:

    cd own-chain/mainnet-setup
    python3 -m http.server 8080

Then open `http://localhost:8080/setup.html` in the browser that has your wallet, switch the wallet to
PulseChain, fill in the name, symbol and relay address, press Connect, and send the seven steps in order.
Progress is saved in the browser, so a reload does not repeat a finished step. Download `addresses.json`
at the end and keep it.

## What was tested

On a local copy of mainnet (fork block 28329150), driven in headless Chromium with a stand-in wallet object
that forwarded to the copy (`../mainnet-rehearsal/test_setup_page.js`):

- all seven steps went through: 7 transactions, 7,039,953 gas in total;
- in normal mode the page refuses any chain that is not 369;
- step 6 refuses an empty relay address and refuses your own address as relay;
- after a reload all seven steps show as done and nothing can be re-sent;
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

Against real mainnet, read-only (`../mainnet-rehearsal/relay_reads_on_mainnet.js`): the page's own reading code
found a real past `Su` transaction, replayed it and confirmed it against what the chain stored.

Not tested: a real wallet extension, and a real duel on mainnet.

## Things to know

- The relay is trusted: it decides what gets posted. The gate only checks that the poster is an approved
  relay, is not a player, and that the winner is one of the two who staked.
- The second player to move can see the first player's score before moving. That is still open; keep stakes small.
- A player in two duels at once can have one move count for both.
- There is no player page yet. Players register with `ha()` on the market token, approve the gate for the
  stake, call `stake` or `join` on the gate, and after the duel is accepted call `CHEON.Su(room)`.
- Whether a cut has been sent on is remembered only in the browser that sent it.
- Post before the refund time. After it, anyone can send both stakes back instead.
