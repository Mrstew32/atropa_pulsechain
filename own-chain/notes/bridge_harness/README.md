# Dysnomia Gauntlet — runnable local demo

A self-contained reproduction of the Dysnomia game/bridge running on a local chain,
using the **dev's own contract bytecode** (unmodified `zmachine.yul` /
`zmachineParser.yul`; `folklore.yul` with a logic-preserving syntax compile-fix —
see note). Proves the two things that matter:

1. **The dungeon is playable and the reward is real** (`demo_play.cjs`):
   deploy the VM → move → fight (your weapon is read from the Folklore CPU) →
   win → **real ERC20 payout gated on the win**.
2. **The CABS escrow rail works — and is spoofable** (`harness.cjs`):
   stage escrow → settle on a matching game register → 90% to winner / 10% diyat;
   baseline pays nothing (gated); but a depositor can `poke` their own register and
   collect with zero gameplay (honor-system oracle); refund-on-timeout works.

Nothing here touches mainnet. Everything runs on a throwaway local anvil chain with
well-known test keys.

## Prerequisites

- **Foundry** (`anvil`) — https://getfoundry.sh
- **Node.js 18+** and **ethers v6**: `npm i ethers@6`
- The `build/` artifacts are pre-compiled and included. To rebuild the Yul yourself:
  `solc 0.8.28` for the `.yul` (folklore needs the syntax fix first), `solc 0.8.21`
  for `CABSMarketMachine.sol` / `MockERC20.sol`.

## Run

```bash
# 1. start a local chain WITH the size limit lifted (the parser is >EIP-170, see note)
anvil --port 8546 --disable-code-size-limit &

# 2. play the dungeon
NODE_PATH=$(npm root) node demo_play.cjs

# 3. run the CABS escrow bridge sim
NODE_PATH=$(npm root) node harness.cjs
```

Point both scripts at `http://127.0.0.1:8546` (the `RPC` const at the top of each).

## Two caveats baked into this demo (important, honest)

- **`folklore.yul` does not compile as committed.** It has three Yul-invalid
  `} else {` blocks. The included `build/folklore.hex` was produced after a
  *logic-preserving* rewrite (`if C {A} else {B}` → `switch C case 0 {B} default {A}`).
  The repo's folklore needs this fix to build at all.
- **`zmachineParser.yul` is 25,535 bytes, over the EIP-170 limit (24,576).** That's
  why `anvil` is launched with `--disable-code-size-limit`. On real PulseChain it
  cannot be deployed as-is; it must be split or shrunk.

## What the output looks like

See `../DEMO_TRANSCRIPT.txt` and `../CABS_BRIDGE_SIM.txt` for captured runs.

The dungeon run: player pokes `weapon=Battle Axe` + `isGauntletActive` into the
Folklore CPU, moves to the lobby, two swings kill the Troll (combat reads the Battle
Axe from CPU register 55061 → 25 dmg), `take` transfers a real ERC20 Gold Token, and
`inve` shows live stats pulled back out of the CPU.

The CABS run: baseline (no gameplay) pays 0; after a `poke` the settle pays 900 to the
recipient + 100 diyat; refund returns a staked-but-unmatched escrow in full.
