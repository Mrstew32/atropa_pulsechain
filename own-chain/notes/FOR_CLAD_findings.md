# Notes for Clad — what "the bridge" actually is, and where it stands

_From Dylan. This is a straight technical readout from digging through the
`atropa_pulsechain` repo (your updated `750a5d4` snapshot) plus read-only checks
against PulseChain mainnet and a local anvil reproduction. Everything below was
tested, not guessed. Nothing was deployed or broadcast to mainnet._

---

## The short version

"The bridge" is the **game-state → token-payout seam** — the Z-machine dungeon's
state (stored in the Folklore CPU) feeding a reward in ERC20. It's **real, it runs,
and I played it end-to-end** on a local chain. But two things you'll want to know up
front:

1. **None of the game/VM side is live on mainnet.** It only ever ran on the dev's
   localhost. The token/minter side is live; the game is not.
2. **The deployed "PersonalMinter" is not the repo's PKMinter.** That matters
   directly for the "hold the PK token → decrypt" pipeline you've been building.

## 1. What's actually on-chain

The deployer `0xBF18…2501` has 40 contract creations on PulseChain — **all
tokens/minters** (PKMinter factory, mathlib, RNG, TreasuryTokenV1Minter). I probed
every game contract by address: `zmachine`, `zmachineParser`, `folklore`,
`CABSMarketMachine`, `MAP`, `LAUFactory` — **all return codesize 0 on chain 369.**
They exist only in `deployed_addresses_localhost.json` / `config.networks.localhost`
and every deploy script points at `127.0.0.1:8545`.

So when the dev says "the bridge" — the bridge is built, but it's **sitting on his
local anvil, unshipped.**

## 2. The PKMinter thing (read this one)

I diffed the live bytecode at `0x394c3D5990cEfC7Be36B82FDB07a7251ACe61cc7` (the
address the repo calls `PersonalMinter`) against `pkminter.sol`:

- The repo `PKMinter` compiles clean (solc 0.8.21) at **13,956 bytes**.
- On-chain is **21,954 bytes** — a different, larger contract.
- On-chain is basically a **full ERC20/DYSNOMIA token** (`transfer`, `approve`,
  `mint`, `burn`, `balanceOf`, …). The repo PKMinter's defining functions —
  `New(string,string,uint8,address[],bytes32,bytes[])`, `Cho()`, `MRPK()`,
  `FederalMinter()`, `BureauMinter()` — are **not present on-chain.**

**Implication for your work:** the "signed-nonce PKI → key level 255 → hold token →
decrypt" story assumes the deployed minter is the repo's `PKMinter`. It isn't — at
least not at that address. Before building more on top of it, we should pin down
*which* deployed contract actually mints the PK tokens you're gating on, or confirm
the live PKMinter lives at a different address we haven't been handed. Also worth
flagging: the shipped decrypt surfaces (`keySystem.yul`, `decryptInvisiclue`,
`q7x9-console.html`) don't actually check a PK token — they return the hint/plaintext
to anyone. So right now it's a membership badge / puzzle, not access control.

## 3. The game is real — here's the loop I played

On a local chain I deployed the **unmodified** `zmachine.yul` + `zmachineParser.yul`
(and a syntax-fixed `folklore.yul`, see §4), bound them, bound a reward ERC20 to the
Gold Token (item 50), funded the VM, and ran it through `parseCommand`:

```
(player writes weapon=Battle Axe + isGauntletActive into the Folklore CPU)
> north / look  → "You are standing in the lobby. You see a Gold Token here.
                   A Troll (Health: 50) stands here, blocking you."
> swing         → "...Battle Axe dealing 25 damage. 25 HP remaining."
> swing         → "The Troll falls to the ground, defeated!"
> take          → real ERC20 transfer, player GOLD 0 → 1
> inve          → Gold Token (ERC20); Equipped Weapon: Battle Axe (read from the CPU)
```

The nice part: **combat reads your weapon out of the Folklore CPU** (register 55061)
and the **reward only pays after the troll is actually dead** (dead flag on-chain).
That rail is honest — you can't collect without clearing the room.

Content grade: **partial but genuinely playable.** Rooms 0-4 (Victorian house → lobby
→ living room → portal vault), a Dragon's Lair tribute in rooms 20-24 (Dirk, Singe,
Princess Daphne, Golden Crown), token-interaction "ZMM" rooms 10-19. Gaps: no final
"you win" state, the flashy `gauntlet.html` is a *separate* canvas arcade that
doesn't call the parser, the `Soul = LAU.Saat(1)` identity path isn't wired into the
parser (it keys on raw wallet), and no story ROM is loaded (world is hardcoded in Yul).

## 4. Two blockers before any of this can go to mainnet

1. **`folklore.yul` won't compile as committed** — three Yul-invalid `} else {`
   (Solidity-style else inside Yul). I fixed it locally with a logic-preserving
   rewrite just to run it, but the repo copy needs this fix to build at all.
2. **`zmachineParser.yul` is 25,535 bytes — over the 24,576 EIP-170 limit.** It can't
   be deployed on PulseChain as-is; it only ran locally with the size limit disabled.
   Needs splitting or shrinking.

## 5. The CABS escrow rail — and its one catch

`CABSMarketMachine` is the other "bridge" (the escrow the design doc describes). It
works: stake an ERC20, it pays 90% to the winner + 10% diyat to `tx.origin` when a
game register matches, refunds on timeout. **But the oracle is spoofable** — the
depositor can `poke` their own Folklore register directly (unauthenticated) and
settle with zero gameplay. So CABS is a fine *bounty/escrow* rail if everyone's
honest, but it is **not** cheat-proof. Making it trustless (gating `poke` / binding
the oracle to VM-authored state) is the one piece that genuinely needs a source edit.

## 6. What I think the path is

The dev's **live tokens can become the dungeon's prize pool** — which is exactly the
"tokens still hold value and purpose" outcome we want, and it lets anyone build a UI
on a working VM. To get there:

1. Fix folklore compile + shrink the parser under EIP-170.
2. Deploy the VM stack (+ LAUFactory) to chain 369.
3. Pin down the real PK token contract so your decrypt/gating layer sits on the thing
   that's actually deployed.
4. Decide CABS trust model: document it as an honest-bounty escrow, or harden the
   oracle.
5. Wire a real win state and the LAU identity path; pick one canonical front-end.

Happy to pair on any of these — the local harness that runs the whole thing is ready
to share.
