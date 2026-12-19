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

## The test

`test_escrow_paths.js` builds a market the way `setup.html` does on a local copy of mainnet (chain 31337, nothing
sent to the real chain), then tries every path:

| # | What is tried | Old gate | Fixed gate |
|---|---|---|---|
| 1 | Direct escrow refund before the window is over | refused | refused |
| 2 | Direct escrow settle in the middle of a duel | nothing moves | nothing moves |
| 3 | Direct escrow refund of both stakes after the window, then the gate's refund | **stakes stuck** | players get 100 each |
| 4 | The relay posts after one stake was refunded directly, then the gate's refund | **stakes stuck** | post refused, players get 100 each |
| 5 | A one-stake duel refunded directly, then through the gate | **stake stuck** | player gets 100 |
| 5b | Matching a duel whose window is almost over | (not checked) | refused |
| 6 | An outsider tries to re-point the escrow; the owner re-points it to an "always release" contract | outsider refused; owner can break a duel | the same: this is why step 8 exists |
| 7 | The host renounces; then a normal duel | (not checked) | nobody can re-point; winner +180, relay +20 |

Results: old gate [`test_escrow_paths.old_gate.out.txt`](test_escrow_paths.old_gate.out.txt) 7 passed, 3 failed;
fixed gate [`test_escrow_paths.out.txt`](test_escrow_paths.out.txt) 11 passed, 0 failed.

```bash
anvil --fork-url https://rpc.pulsechain.com --chain-id 31337 --port 8545 --gas-limit 100000000 --code-size-limit 24576
SOLC=/path/to/solc-0.8.21 node own-chain/duel-safety/test_escrow_paths.js <gate artifact json with DuelGate>
```

## What is still trusted

- The relay names the winner. The gate checks who may post and that the winner is one of the two who staked, not
  who really won.
- You choose the relay (any wallet you give level 5).
- Until step 8 is sent, the escrow's owner can break open duels. Send step 8 before the first duel.
