# §21 — The Bridge & the Game: Proven Behavior (local simulation)

_Status as of this session. All work was READ-ONLY against PulseChain mainnet
and executed on a local anvil fork/chain. Nothing was broadcast to mainnet.
No contract in the repo was modified on-chain or in the deployed set._

---

## 21.0 TL;DR

- **"The bridge" is real and it works** — but it is **unlaunched** (local-only) and
  **partial**, and one of its two reward rails is an **honor-system escrow, not a
  trustless oracle**.
- The dev's **token/minter side is live on mainnet**; the **entire game/VM/bridge
  side has never been deployed** — it exists only on a local anvil chain.
- A complete **playable dungeon loop was reproduced end-to-end** on the real
  (unmodified) VM bytecode: move → fight (weapon read from the Folklore CPU) →
  win → **real ERC20 payout gated on the win**.

---

## 21.1 What is deployed on mainnet (chain 369) — forensic result

Deployer / treasury `0xBF182955401aF3f2f7e244cb31184E93E74a2501` made **40 on-chain
contract creations**. Every one is **token/minter infrastructure**. Confirmed live:

| Contract | Address | codesize |
|---|---|---|
| PKMinter factory ("PersonalMinter") | `0x394c3D5990cEfC7Be36B82FDB07a7251ACe61cc7` | 21954 |
| mathlib | `0xB680F0cc810317933F234f67EB6A9E923407f05D` | 10162 |
| RNG | `0xa96BcbeD7F01de6CEEd14fC86d90F21a36dE2143` | 14319 |
| TreasuryTokenV1Minter | `0xC7bDAc3e6Bb5eC37041A11328723e9927cCf430B` | live |

**Not deployed anywhere on mainnet (all codesize 0):**
`zmachine`, `zmachineParser`, `folklore`, `CABSMarketMachine`.

> **⚠️ CORRECTION (superseded by later investigation):** The identity/territory
> substrate — `MAP`, `CHO`, `VOID`, `HECKE`, the SHA→SIU spine, the identity tower,
> `CHAN`/`SEI`/`CHEON`/`META`, and live `LAU`/`QING`/`YUE` — **IS live on mainnet**,
> deployed by `0x0474…9Cb9` (not the token deployer). My first sweep checked the
> repo-hardcoded *localhost placeholder* addresses and wrongly concluded they were
> dead. The real live addresses are in `LIVE_DYSNOMIA_MAP.md`. **Only the WORLD token
> tier (WORLD/WAR/GWAT/VITUS) is unlaunched** — and `LAUFactory` at the repo-recorded
> address is a placeholder, but live LAUs exist (minted by the live factory). See
> `MASTER_PLAN.md` §A/§F and `LIVE_DYSNOMIA_MAP.md`.

Every deploy script for these (`deploy_zmachine_evm.js`, `deploy_dysnomia_system.js`,
`deploy_local.js`, `create_mariarahel_lau.js`, `get_lau_*.js`) targets
`http://127.0.0.1:8545` and persists under `config.networks.localhost`. The only
on-chain record (`scripts/deployed_addresses_localhost.json`) is explicitly
localhost. **Conclusion: the playable game/bridge was built and run only on the
dev's local machine. It was never shipped.**

## 21.2 The deployed "PKMinter" is NOT the repo's PKMinter

Diffing the live bytecode at the `PersonalMinter` address against the repo source:

- Repo `solidity/dysnomia/domain/dan/pkminter.sol` **compiles clean, no fixes**
  (solc 0.8.21), runtime **13,956 bytes**.
- On-chain runtime is **21,954 bytes** (~8 KB larger) — far beyond any
  metadata/optimizer difference; the dispatch tables diverge at byte ~25.
- On-chain exposes a **full ERC20 surface** (`name/symbol/decimals/totalSupply/
  balanceOf/transfer/transferFrom/approve/allowance/mint/burn/burnFrom`) that the
  repo PKMinter does **not** have; meanwhile the repo's `New(string,string,uint8,
  address[],bytes32,bytes[])`, `Cho()`, `MRPK()`, `FederalMinter()`,
  `BureauMinter()` are **absent on-chain**.

**Verdict: NO_MATCH.** The address the repo labels `PersonalMinter` holds a
different, larger token contract. The committed `pkminter.sol` is stale/aspirational
relative to what is live (or the live PKMinter lives at an address we have not been
given). **This undercuts any "hold the PK token → unlock/decrypt" pipeline that
assumes the repo PKMinter is the deployed one.**

## 21.3 Two compile/deploy blockers in the committed game code

1. **`folklore.yul` does not compile as committed.** Three Yul-invalid
   `} else {` constructs (Solidity-style `else` written inside Yul, at lines
   ~721, ~740, ~948). We applied a **logic-preserving** rewrite on a *local copy
   only* (`if C {A} else {B}` → `switch C case 0 {B} default {A}`); the repo and
   mainnet were untouched. As published it will not build — so whoever ran the
   local game either fixed this or ran a different folklore. **This bumps the
   "don't modify anything" rule: the real folklore needs a syntax fix to even
   compile.**

2. **`zmachineParser.yul` exceeds EIP-170.** Compiled runtime is **25,535 bytes**
   vs the **24,576-byte** contract-size limit. It cannot be deployed on standard
   EVM (mainnet included) without splitting or shrinking. It only ran locally with
   the node's size limit disabled (`anvil --disable-code-size-limit`). **This is a
   hard blocker to shipping the game on PulseChain as-is.**

## 21.4 Proven: the playable dungeon loop (real VM, local)

Deployed the **unmodified** `zmachine.yul` + `zmachineParser.yul` and the
(syntax-fixed) `folklore.yul`, bound them, bound a reward ERC20 to item 50, funded
the VM, then drove `parseCommand(address,bytes)`:

```
player poked Folklore CPU: weapon=Battle Axe(1), isGauntletActive=1
> look   → [ZMM] No contract bound to this room. / [NPC] Active Process Card2
> north  → (move to lobby)
> look   → You are standing in the lobby. You see a Gold Token here.
           A Troll (Health: 50) stands here, blocking you.
> swing  → You attack the Troll with your Battle Axe dealing 25 damage. 25 HP remaining.
> swing  → The Troll falls to the ground, defeated!
  [chain] troll dead flag slot 5200001 = 1 ; troll HP slot 5100001 = 0
> take   → GOLD balance 0 → 1  (real ERC20 transfer of 1e18)
> inve   → Gold Token (ERC20); Gauntlet Health 0; Equipped Weapon: Battle Axe; Armor: None
```

Proven properties:
- **CPU↔game bridge is live:** combat reads the player's weapon from the Folklore
  CPU register `55061` (`peekUser(player,55061)`); the Battle Axe we poked produced
  25 dmg, and `inve` reflected the same CPU state.
- **Reward is gated on gameplay:** the Gold Token ERC20 transfer only succeeds after
  the troll's HP reaches 0 (dead flag `5200001 = 1`). This rail is **not** spoofable
  the way CABS is — you must actually reduce enemy HP through combat.

## 21.5 Proven: the CABS escrow rail (and its honor-system caveat)

Separately, the `CABSMarketMachine` escrow rail (the piece the dev's design doc
calls "the bridge") was simulated on the unmodified contract:

- `stageEscrow` locks an ERC20; `evaluateAndSettle` reads
  `IZMachine.getObjectProperty(objId,propId,depositor)` and, on match, pays
  **90% to the recipient + 10% diyat to `tx.origin`**; `refundEscrow` returns funds
  after timeout. **All of that works and is correctly gated** (baseline with no
  matching state pays nothing).
- **But the oracle is spoofable.** `getObjectProperty` ultimately reads a Folklore
  register keyed to the depositor; the depositor can call `folklore.poke(reg,val)`
  **directly, unauthenticated**, and settle with **zero gameplay**. Proven: poke →
  full payout.

**So CABS is a usable escrow/bounty rail, but as wired it is honor-system: the
"win condition" is self-attested. Making it trustless is the one genuinely-missing
piece and requires a source edit (gate `poke` / bind the oracle to the VM).**

## 21.6 Honest value-conservation accounting

Nothing in either rail **creates** value. Both **move and gate** pre-funded ERC20:
- Dungeon rail: tokens the VM holds are paid out when you clear a room — gated on
  real combat.
- CABS rail: tokens a depositor stakes are released on a condition — gated on a
  spoofable register.

For the open-protocol goal (people build UIs, the dev's live tokens gain a utility
sink as prize pools), this is usable **today on a local/forked chain** and would be
usable on mainnet **once the deploy blockers in §21.3 are cleared**. It is **not**
a cheat-proof play-to-earn machine unless the CABS oracle is hardened.

## 21.7 What it would take to ship (summary)

1. Fix `folklore.yul` so it compiles (syntax only) — **required**.
2. Split/shrink `zmachineParser.yul` under 24,576 bytes — **required for mainnet**.
3. Deploy the VM stack (zmachine, parser, folklore) + LAUFactory to chain 369.
4. Decide the CABS trust model: keep it as an honest-bounty escrow (document the
   self-attestation) **or** harden the oracle (gate `poke`, bind it to VM-authored
   state) — the latter needs a source edit.
5. Pick one canonical front-end; wire a real win state; implement the
   `Soul = LAU.Saat(1)` identity path (currently the parser keys on raw address).
