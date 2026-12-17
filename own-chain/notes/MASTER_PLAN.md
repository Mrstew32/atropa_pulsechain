# ATROPA / DYSNOMIA — Master Status & Action Plan

_Consolidation of everything verified this session (on-chain reads + local sims, all
read-only; nothing broadcast). Status tags:_
- ✅ **LIVE** — deployed and working on PulseChain now
- 🔨 **YOU CAN BUILD** — fully in your power, permissionless, no dev needed
- 🔑 **NEEDS DEV** — one specific dev action is unavoidable
- ✏️ **NEEDS SOURCE EDIT** — requires editing + deploying a contract (a fork of that piece)

---

## 0. The one-paragraph picture
The entire identity/soul/territory substrate is **live** (SHA-spine → VOID → the
identity tower → CHAN/SEI/CHEON/META, plus live LAU + QING + YUE). People already play
on it. **Only the World token tier (WORLD/WAR/GWAT/VITUS) is unlaunched.** Launching it
needs exactly **one** dev action (add a wallet as a CHAN owner) — everything after is
yours. The playable **game VM** (ZMachine) is built but only ran on localhost; deploying
it is yours to do and bridges the live tokens into actual gameplay. diyat (the tax) is
built but inert. The flashy front-end is a separate arcade not wired to the real parser.

---

## A. Live substrate — ✅ (the foundation, nothing to fix)
**Know:** Fully live & cross-linked: Xiao/mathlib, CHO, VOID, HECKE, MAP, the YI→SIU
spine, the ZUO→QI→MAI→XIA→XIE tower, CHAN/SEI/CHEON, the CHOA→ZI→PANG→RING→META branch,
plus real player LAU + YUE. Deployer `0x0474…9Cb9`. (Full address table in
`LIVE_DYSNOMIA_MAP.md`.)
**Do:**
1. 🔨 Build a clean on-chain **directory/indexer** of the live contracts + QINGs + players
   (walk `MAP` NewQing events + `CHO.GetUserTokenAddress`) so any UI can discover them.
2. 🔨 Document the read API (Type(), Saat(), Waat(), Username(), etc.) for UI builders.

## B. Game VM — "Bridge A" — 🔨 (+ two fixes)
**Know:** `zmachine` + `zmachineParser` + `folklore` are NOT on mainnet (localhost only).
I deployed them locally and played a full dungeon (move → fight → real ERC20 reward).
Two blockers:
- `folklore.yul` won't compile as committed (3 Yul-invalid `} else {`). Logic-preserving
  fix proven locally.
- `zmachineParser.yul` runtime = 25,535 B, **over the 24,576 EIP-170 limit** → undeployable
  on mainnet as-is.
**Do:**
1. ✏️ Apply the folklore syntax fix (3 edits; `if C {A} else {B}` → `switch C case 0 {B} default {A}`).
2. ✏️ Split/shrink the parser under 24,576 B (factor the ZMM verb handlers into a second
   delegatecalled contract, or optimize). **This is the main engineering task.**
3. 🔨 Deploy folklore + zmachine + (split) parser to mainnet; `bindParserAddress` +
   `bindFolkloreAddress`.
4. 🔨 Record the deployed addresses somewhere real (not `deployed_addresses_localhost.json`).

## C. Bind the live tokens into gameplay — 🔨
**Know:** `bindTokenAddress(roomId/objId, token)` is permissionless (no access control).
Rooms 10-19 = ZMM rooms; verbs become real calls into the bound contract. Item 50 pays a
fixed 1e18 reward from a bound token.
**Do:**
1. 🔨 `bindTokenAddress(10…19, <live QING/LAU/YUE addresses>)` to make real territories
   playable through the VM.
2. 🔨 Fund the VM with reward tokens for item payouts; bind reward tokens to items.
3. 🔨 Prove a verb hitting a **live** QING on a mainnet fork (see K2).

## D. CABS bounties — 🔨 (+ a trust decision)
**Know:** Escrow works (stake any ERC20 → 90% to winner / 10% to settler → refund on
timeout). Needs a **live zmachine** for the `getObjectProperty` oracle. The oracle is
**spoofable** (a depositor can `poke` their own folklore register and self-settle).
**Do:**
1. 🔨 Deploy CABS pointing at the live (deployed) zmachine.
2. **Decide trust model:**
   - 🔨 Keep as **honest-bounty escrow** — document that the win-condition is self-attested.
   - ✏️ **Harden the oracle** — gate `poke` / bind win-state to VM-authored state (source edit).

## E. diyat (the tax) — 🔨 (inert today; you choose the treasury)
**Know:** Completely dormant. OTRT excise (`diyat.yul`) is read from VM slot `54695` by the
un-deployed VM; CABS 10% needs CABS; the RNG PLS-tax contract isn't the live RNG. Only live
trace = a name label `"mariarahel" → 0xD32c…` in CHO. Dev's `diyat.yul` hardcodes OTRT +
her wallet.
**Do:**
1. 🔨 Decide IF you want an action-tax at all (it's optional).
2. 🔨 If yes: deploy **your own** diyat-shaped contract (your token, your treasury), set VM
   slot `54695` to it, choose rates. If no: leave slot unset → no tax.

## F. World tier launch — 🔑 (one dev switch) then 🔨
**Know:** WORLD/WAR/GWAT/VITUS missing; WORLD's inputs (CHEON/META/MAP) all live. Launch is
**dev-gated, not earnable**: the deploying wallet must already be a **CHAN owner** (VITUS
ctor calls `CHAN.addOwner` under onlyOwners). CHAN owners = dev EOA `0x0474` + system
contracts only. No permissionless/Start/PKI route grants it (verified). Precedent: dev
added RING via one direct `CHAN.addOwner` tx (`0xf6b4f79d`).
**Do:**
1. 🔑 **The one ask to the dev:** `CHAN.addOwner(<your deployer wallet>)` — or he deploys
   World himself. (This is the whole "jump through hoops → he authorizes" gate.)
2. 🔨 Once authorized: deploy `WORLD(CHEON, META, MAP)` → VITUS auto-deploys, WORLD mints.
3. 🔨 Players call `WORLD.Code(lat, lon, Cause)` → mints VITUS to their YUE soul (**this is
   the actual "bridge" of the live games into World**; verified functional).
4. 🔨 Optionally deploy `WAR(World)` then `GWAT(War)` for the full tier.

## G. The `_cauda` fix — ✏️ (needed for the full economy)
**Know:** `world.sol` `Code()` writes `_world`/`_creation`/`_creators` but **never** `_cauda`
(never written in any git revision). `_cauda` is private, no setter → **cannot** be fixed
post-deploy. Result: `Tail=0 → WAR.Faa=0 → GWAT reverts`; creator distribution is dead.
**Do:**
1. ✏️ Add `_cauda[Cause].push(Latitude)` in `Code()`'s first-creation branch **with a
   "first-latitude-for-this-Cause" guard** (not a naïve one-liner — avoids double-count).
2. 🔨 Deploy the corrected World instead of the shipped one.
**Fork in the road:** launch **as-shipped** (WORLD+VITUS+play-to-mint live; distribution
inert) vs launch **fixed** (full WAR/GWAT/distribution economy). Only "fixed" bends the
"don't modify" rule — and it's unavoidable for the full economy.

## H. Front-end / UI + LAU identity wiring — 🔨 (+ small edits)
**Know:** Game is "partial but playable." Gaps: no "you win" state; `gauntlet.html` is a
**separate** canvas arcade NOT wired to the parser; `Soul = LAU.Saat(1)` identity path isn't
implemented in the parser (it keys on raw wallet); `map.sol` world not wired to room graph;
no story ROM (world hardcoded in Yul).
**Do:**
1. 🔨 Pick ONE canonical front-end; publish a reference UI on the live VM.
2. ✏️ Wire the LAU→Soul path into the parser (optional but "as intended").
3. ✏️ Add a real win/finale (Dragon's Lair rooms 20-24 have no victory check).

## I. Clad / PKMinter — ⚠️ (honest correction for him)
**Know:** The deployed "PersonalMinter" (`0x394c3D…`) is **NOT** the repo's PKMinter — it's a
different, larger ERC20 (missing `New()`/`Cho()`/`MRPK()`…). And the PKI/signed-nonce quorum
confers **zero** CHAN/World authority — a dead end for launch rights.
**Do:**
1. 🔨 Share the `FOR_CLAD_findings.md` writeup.
2. 🔨 If his decrypt/gating layer is to be used, **pin the real PK token contract** (the repo
   constant is stale).

## J. Monetization & flywheel — 🔨 (honest model)
**Know:** Live rails today: QING **cover charges/membership** (`Join`), **Yue** buy/redeem,
React/Charge. After the VM: **CABS bounties**, item rewards, diyat. The sustainable flywheel
= utility demand (identity → territory → play → bounties/rewards) funding more games.
**Do:**
1. 🔨 Write the economic model: fees (cover charge, diyat), sinks (prize pools), who funds what.
2. ⚠️ **Guardrail:** don't build a pitch premised on "World emissions coming" — World is
   gated+bricked. Flywheel on utility, not promised VITUS emissions.

## K. Proofs & rehearsals — 🔨
**Know:** Dungeon demo runs end-to-end locally (`DEMO_TRANSCRIPT.txt`); CABS bridge sim passes
(`CABS_BRIDGE_SIM.txt`).
**Do:**
1. 🔨 (done) Local dungeon + CABS proofs.
2. 🔨 **Fork-mainnet World launch rehearsal**: fork PulseChain, simulate the one `addOwner`,
   deploy WORLD vs live CHEON/META/MAP, run `Code()` to mint VITUS to a real live LAU/YUE —
   both as-shipped and `_cauda`-fixed. **This is the artifact that earns the dev's authorization.**
3. 🔨 Fork rehearsal of Bridge A: VM deployed + a live QING bound into a room, verb → live call.

---

## Recommended sequence
1. **K2/K3 fork rehearsals** — prove World launch + VM bridge against live contracts (no risk, earns credibility).
2. **B (fixes + deploy VM)** + **C (bind live tokens)** — makes the live games playable; fully yours.
3. **D (CABS)** + **E (diyat)** — turn on rewards + (optional) tax, your treasury.
4. **F (World)** — make the one dev ask, armed with the K2 rehearsal; then deploy.
5. **G (_cauda)** — only if you want the full distribution economy.
6. **H/J** — canonical UI + documented economy for other builders.

## The single thing to ask the dev (exactly)
> "Add `<our deployer wallet>` as an owner of CHAN (`0xe250bf97…`) — one `addOwner` tx, like
> you did for RING — so we can deploy World ourselves."

That is the only irreducible dev dependency in the entire plan.

## Honesty guardrails (carry these into anything public)
- World is **gated + source-bricked** — real, but not a community-springable treasure.
- CABS win-conditions are **self-attested** unless the oracle is hardened — don't market as cheat-proof.
- diyat earns nothing today — it's off.
- The flywheel must run on **utility**, not promised emissions.
