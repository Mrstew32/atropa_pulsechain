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
- This page only sets the market up. Running a duel (accepting it, reading both results, posting) is done
  by the relay; the calls are in `../mainnet-rehearsal/rehearse_live_pkminter.js`. A relay tool for mainnet
  is not built yet.
- `setup.html` is generated: edit `setup.template.html` and run `build_setup_page.js`.
  `ethers.umd.min.js` is ethers 6.17.0 (MIT), copied unchanged from the npm package.
