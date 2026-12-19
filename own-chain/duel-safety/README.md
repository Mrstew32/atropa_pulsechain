# Duel safety: the escrow's own doors

The duel money sits in the escrow, which is Maria's `CABSMarketMachine`, unchanged. Two of its functions can be
called by anyone, not only through our gate:

- `evaluateAndSettle(trade)` asks the gate whether the trade may be released. The gate says yes only while the
  relay's own `post` is running, so a direct call in the middle of a duel moves nothing.
- `refundEscrow(trade)` pays the stake back to the depositor once that stake's window is over. The depositor is the
  gate, so the stake goes to the gate, not to the player.

And one function only its owner can call: `setBoundAddresses`, which points the escrow at the contract it asks
"may this be released?". The deployer (you, the host) is its only owner after setup.

## What was wrong

The first gate's `refund` only asked the escrow to refund. If anyone had already called `refundEscrow` directly,
the escrow refused ("Trade not active"), so the gate's refund failed and both stakes sat in the gate with no way out.
Anyone could do this to any duel left past its window. A relay posting late hit the same wall.

The escrow's owner could also point the escrow at a contract that always says "release": anyone could then settle
both stakes, 180 to the gate and 20 to whoever sent the settle.

## The fix (2026-12-19)

- `DuelGate.refund` now checks each stake in the escrow. If it is still there it asks the escrow to refund it; if it
  already came back, it pays it from the gate's own balance, never more than the stake.
- `DuelGate.join` is refused when fewer than 10 blocks of the first stake's window are left, so a second player
  cannot lock a stake into a duel that can no longer be played.
- Setup step 8 (`setup.html`): the host gives up control of the escrow (`renounceOwnership`). After that nobody,
  the host included, can point it anywhere else. The page checks afterwards that the host is no longer an owner.

The 180 / 20 payout did not change.

## Gate v3 (2026-12-19, after the review)

- `stake` is refused until the escrow points at the gate and the market creator no longer owns it (`escrowTied()`),
  so no money goes in while the host could still point the escrow elsewhere.
- The gate can only ask the escrow about one wallet (the market creator). A host could make another wallet an owner
  first and then renounce. The pages close that: they read every `OwnershipUpdate` event of the escrow and refuse a
  market where anyone still owns it.
- Each stake comes back on its own, as soon as its own escrow lock ends (`refund` sends back whichever stakes are due).
- `join` and `accept` are refused unless the duel's play (move window + 40 blocks, plus the power-up reveal window if
  power-ups are registered) fits before the first stake's refund time.

## The test

`test_escrow_paths.js` builds a market the way `setup.html` does on a local copy of mainnet (chain 31337, nothing
sent to the real chain), then tries every path:

| # | What is tried | First gate | Gate v3 |
|---|---|---|---|
| 0 | A stake before the host has given up the escrow | (not checked) | refused |
| 1 | Direct escrow refund before the window is over | refused | refused |
| 2 | Direct escrow settle in the middle of a duel | nothing moves | nothing moves |
| 3 | Direct escrow refund of both stakes after the window, then the gate's refund | **stakes stuck** | players get 100 each |
| 4 | Both moved; the relay posts after one stake was refunded directly; then the gate's refund | **stakes stuck** | post refused by the escrow ("Trade not active"), players get 100 each |
| 5 | A one-stake duel refunded directly, then through the gate | **stake stuck** | player gets 100 |
| 5b | Matching a duel whose window is almost over | (not checked) | refused |
| 6 | After the host gives the escrow up: the host or an outsider re-points it, or the host makes a new owner | owner could break a duel | all refused |
| 6b | A second market: the host makes another wallet an owner, then renounces its own | (not checked) | the gate's check is fooled; the other owner can re-point the escrow; **the play page refuses the market** and names the owner |
| 7 | A normal duel, moves through the gate | winner +180, relay +20 | winner +180, relay +20 |

Results: first gate [`test_escrow_paths.old_gate.out.txt`](test_escrow_paths.old_gate.out.txt) 7 passed, 3 failed;
gate v3 [`test_escrow_paths.out.txt`](test_escrow_paths.out.txt) 16 passed, 0 failed (fresh fork, 2026-12-19).

```bash
anvil --fork-url https://rpc.pulsechain.com --chain-id 31337 --port 8545 --gas-limit 100000000 --code-size-limit 24576
SOLC=/path/to/solc-0.8.21 node own-chain/duel-safety/test_escrow_paths.js <combined json with DuelGate>
```

## What is still trusted

- The relay names the winner, but the gate checks it against the moves it recorded: the winner must have moved and
  have the higher Charge (with power-ups, high enough to win with at most +50%). The relay can still choose not to post;
  then both players take their stakes back after the refund window.
- You choose the relay (the wallet you give level 5).
- Until step 8 is sent, no stake can go in. Give the escrow up with the market creator only, and add no other owner:
  the pages refuse a market whose escrow still has any owner.
