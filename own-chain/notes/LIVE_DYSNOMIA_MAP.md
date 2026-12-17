# Dysnomia — the live on-chain map (PulseChain, chain 369)

_Verified by walking the live contract graph (calling each contract's accessors and
following the pointers), not by trusting repo constants. Read-only._

## Substrate deployer
`0x0474606332105A1dA6FC8EF7De2470551D389Cb9` — deployed the whole identity/soul
tower (34 creations). **Different** from the token deployer `0xBF18…2501`.

## LIVE contracts (the whole tower except the World tier)

| Layer | Contract | Address |
|---|---|---|
| PRNG | Xiao | `0xB680F0cc810317933F234f67EB6A9E923407f05D` |
| registry | CHO | `0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB` |
| soul backing | VOID | `0x965B0d74591bF30327075A247C47dBf487dCff08` |
| geo math | HECKE | `0x29A924D9B0233026B9844f2aFeB202F1791D7593` |
| geography | MAP | `0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75` |
| spine | YI | `0x4757438723055f14A1Af5C9651C2E37730F41A9E` |
| spine | ZHENG | `0x24E62C39e34d7fE2B7dF1162e1344eB6eb3b3e15` |
| spine | ZHOU | `0x5cC318d0c01FeD5942B5ED2F53dB07727d36E261` |
| spine | YAU | `0x7e91d862A346659DaEEd93726e733C8C1347a225` |
| spine | YANG | `0xB702b3ec6d9De1011BE963EFe30A28b6dDFbe011` |
| spine | SIU | `0x43136735603D4060f226C279613A4dD97146937c` |
| identity tower | ZUO (genesis QING) | `0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1` |
| identity tower | QI | `0x4d9Ce396BE95dbc5F71808c38107eB7422FD9a03` |
| identity tower | MAI | `0xc48B0a4E79eF302c8Eb5be71F562d08fB8E6A3d8` |
| identity tower | XIA | `0x7f4a4DD4a6f233d2D82BE38b2F9fc0Fef46f25FA` |
| identity tower | XIE | `0x4Df51741F2926525A21bF63E4769bA70633D2792` |
| soul tier | CHAN | `0xe250bf9729076B14A8399794B61C72d0F4AeFcd8` |
| soul tier | SEI | `0x3dC54d46e030C42979f33C9992348a990acb6067` |
| soul tier | CHEON | `0x3d23084cA3F40465553797b5138CFC456E61FB5D` |
| meta branch | CHOA | `0x0f5a352fd4cA4850c2099C15B3600ff085B66197` |
| meta branch | ZI | `0xCbAdd3C3957Bd9D6C036863CB053FEccf3D53338` |
| meta branch | PANG | `0xEe25Ccd41671F3B67d660cf6532085586aec8457` |
| meta branch | RING | `0x1574c84Ec7fA78fC6C749e1d242dbde163675e72` |
| meta branch | **META** | `0xE77Bdae31b2219e032178d88504Cc0170a5b9B97` |
| libs | LibStrings | `0x4ab87f1DBDF6f741ED8BF481C7346103a86f1068` |
| libs | LibAttribute | `0x529e3e15Da19c7c828f9CCE13C53F7031a30ec7c` |
| libs | ReactionsLib | `0x8704d7740735F6DEA0103366fE297Ba3F9fCaCc4` |
| aux | PKMinter | `0x9f4E1471e614747A9a56A33eb0338671ebA1dE2B` |

### A live player (example)
- EOA `0xcf3e503a49b352a11033dcdf2091ec42edb3afec`
- LAU user-token `0x9847D57Fc3AE7B964Aa2D3a50F816Bba85cBd7B9` ("s㉾vereign", Soul+Aura set)
- YUE `0xCdA0c40f7f27F5E9992AF7812538b1c0C16E7645`

## MISSING (the only gap): the World token tier
- **WORLD** — no `Type()=="WORLD"` contract exists anywhere; not in the deployer's
  34 creations. Its 3 constructor inputs (CHEON, META, MAP) are **all live and ready**.
- **WAR** — needs a live WORLD; absent.
- **GWAT** — needs a live WAR; absent. (The live QINGs are MAP-spawned, not GWAT-spawned.)
- **VITUS** — auto-deployed inside WORLD's constructor; absent because WORLD is absent.

## The two gates on launching World

**Gate 1 — permission (CHAN ownership), dev-controlled.**
WORLD's constructor auto-deploys VITUS, whose constructor calls
`CHAN.addOwner(VITUS)` under `onlyOwners`, which passes only if
`owner(tx.origin)`. So **the EOA deploying WORLD must already be an owner of the
live CHAN** (`0xe250…Fcd8`). If you aren't, an existing CHAN owner (the dev) must
first call `CHAN.addOwner(yourEOA)`. There is no repo evidence the dev has added or
intends to add an external owner. **This is the real "bridge" — and it's a
dev-held key.**

**Gate 2 — the `_cauda` source brick, unavoidable source edit.**
`world.sol`'s `Code()` writes `_world`, `_creation`, `_creators` but never
`_cauda`. `_cauda` is `private` with no setter, so no post-deploy tx can populate
it. Result: `Tail()=0 → WAR.Faa()=0 → GWAT.Gwat() reverts SpawningFailure`. The
WAR/GWAT spawn + creator-distribution layer stays inert until `Code()` is edited to
push `_cauda[Cause]` and redeployed. **Verified: `_cauda` has NEVER been written in
any git revision since genesis (2024-10-27).** So even the dev's own World would be
bricked as written.

## Honest read on "is this a deliberate handoff / something deeper?"
The repo does **not** support that reading. No text anywhere (README, lore,
standards, `LAWS_FOR_ME_AS_ANTIGRAVITY…`, comments, tests) tells the community, an
external party, or an AI to launch World or "complete the bridge." "The bridge" is
not a defined concept in the repo — it's the coordinator's own framing. The `_cauda`
gap reads as **unfinished work-in-progress** (a reader `Tail()` was added while the
writer was never built), and the non-launch reads as a **deliberate dev choice that
only a CHAN owner can reverse** — not an open invitation.
