# Atropa / Dysnomia — Bridge Investigation Handoff

Paste this into a new chat as context. It summarizes everything found so far.

## 0. Goal & standing rules
- **Goal:** find "the bridge / flywheel" in the Atropa/Dysnomia PulseChain game — the loop where real-money tokens get exchanged ~1:1 and treasury tokens "get in."
- **Hard constraint from the owner:** *"We shouldn't have to modify anything."* The relationship must work with the deployed contracts and server code as-is.
- **Refined framing (current):** the live ask is "create identity → register → get in." Steps 1–2 are legitimate, designed, own-asset actions (see §12). "Get in" past the ownership gate is the sticking point: every *designed* route to CHO/CHAN ownership is dev-gated (verified), and the system's own WORLD/WAR won't even boot unmodified (see §13).
- **Safety boundary agreed in the last session (keep it):** analyzing contracts, simulating read-only, and using the user's OWN assets through intended mechanics is fine. Hunting for an *unintended* backdoor / privilege-escalation to seize CHAN/CHO ownership or move OTHER players' YUE assets is off-limits — that capability (`YueForceTransfer`) is a drain-anyone primitive on a live system with other real users. Chase *designed* game pathways instead.
- **Never paste private keys into chat or commits.** Nothing has been sent to mainnet; all chain work was read-only calls, simulations, or a local Anvil fork. Repo working tree is clean.

## 1. Repo / environment
- Working repo: `Mrstew32/atropa_pulsechain`, dev branch `claude/youthful-darwin-hpvz2n`. Fork chain parent is `sithlord0x29/MM_pulsechain` (frozen Oct 2023). Original upstream: `busytoby/atropa_pulsechain` (not readable from the sandbox).
- The clone arrives shallow (50 commits). Full history is 10,298 commits back to Sept 2023 (`git fetch --unshallow`). ~8,500 commits by `mariarahel` (the dev).
- Network allowlist includes `rpc.pulsechain.com` and `api.scan.pulsechain.com`. cdnjs is NOT allowlisted (frontend loads ethers from cdnjs → shim a local copy).
- Tools staged in scratchpad: Foundry (anvil/cast), ethers v6, solc 0.8.21 and 0.8.28 static binaries.

## 2. Key on-chain addresses
- **CHO** (user registry): `0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB`
- **CHAN** (the asset gate — see §6): `0xe250bf9729076B14A8399794B61C72d0F4AeFcd8`
- **PKMinter** (live): `0x9f4E1471e614747A9a56A33eb0338671ebA1dE2B`, Type "PKMinter", creator = dev wallet `0x0474606332105A1dA6FC8EF7De2470551D389Cb9`.
- **MRPK / "PKI Tester ㊵"** (PKMinter's built-in token): `0x3827e9035D94Ad636d006288683ADE2294f210a5`, Complexity 40.
- **dev wallet:** `0x0474606332105A1dA6FC8EF7De2470551D389Cb9`; **dev LAU "mariarahel":** `0xD32c39fEE49391c7952d1b30b15921b0D3b42E69`.
- **User wallet:** `0x765414e37D836d3EFDe7613d2C576D063A8340BE`; **user LAU "MrStu":** `0x27a28ffb75cf6e92f54c10b2684f4a2d9767c38b`; **user YUE (via Chan.Yan):** `0x424d379CFEe2b79b9D66bf9f94cC51AE0165554B` (holds 0 VITUS, 0 H2O, opted in to nothing).

## 3. PKMinter / TT and the "40 keys"
- `solidity/dysnomia/domain/dan/pkminter.sol`. `New(Name,Symbol,Complexity,Signers[],Nonce,Signatures[])` deploys a `TT` bound to N signer addresses; needs N valid signatures of the nonce. Creator gets `_hu = 255`; `TreasuryTokens[tt] = tx.origin`.
- **The contract contains only public signer ADDRESSES + signatures + a nonce — no private keys.** A signature cannot be reversed into a key.
- The **40 private keys are a published TEST SET** from the dev's announcement (user has them). Verified: all 40 derive to the contract's `signers[0..39]` in order; a fresh nonce signed with them passes `ValidateSignatures` on the user's tokens (simulated OK). Because they're public, that signature gate is open to anyone — never fund those 40 addresses.
- **User owns two PKMinter tokens** (minted 30 May 2026): "STU PK" `0x38040aEa401531a3C3D802DCd120Ca542C74f61d` (user is registry owner + level 255) and "PKI Tester 2" `0x8b4c63fB14b0623315F223B32C2f53ec73087849` (transferred away). Both use the dev's 40-key set.
- **TT permission system (ha/hu/ho) — "could be the key":** `ha()` sets caller level 1; `hu(h,allow)` lets a higher-level grant levels; `ho(cx,value)` appends data if level>10; `fallback`/`receive` require level≥5 and emit `TTDATA(bytes)`. This is the WinchesterMQ message-log path on the user's OWN tokens — not the CHAN/YUE drain path. On-chain history shows people exercising ha/hu/ho + ValidateSignatures + a `dys-evm-mcp` test on a TT ("Dys MCP Test Treasury" `0x8cDE930…75fd`, Sept 2026) — evidence of newer "dys-evm-mcp" software NOT in this repo, run by wallets funded from `0xb9930fa1ec6BA573E1167883711db26A7CA46184`.

## 4. Running the TSFi2 server (verified build recipe)
Source: `tsfi2-deepseek/`. `scripts/server.js` (Node, port 3000) spawns `tsfi2-deepseek/bin/tsfi_mcp_server` (port 10042) and serves the frontend.
Build of `bin/tsfi_mcp_server` (done successfully in sandbox, repo untouched):
1. x86-64 with AVX-512.
2. `apt-get install` dev libs: vulkan, wayland, pulse, alsa, jpeg, openssl (`apt-get update` first).
3. Vulkan headers too old on Ubuntu 24.04 → use Khronos `Vulkan-Headers` v1.4.309 via `CPATH`.
4. Generate `src/firmware/LauWireFirmware_rtl.h` first: `make src/firmware/LauWireFirmware_rtl.h`.
5. Need `shaders/` present (git archive includes it).
6. `make -j8 CC="gcc -Wno-error=address-of-packed-member" bin/tsfi_mcp_server`.
- The server hard-codes dev home path `/home/mariarahel/src/tsfi2/atropa_pulsechain/...`; symlink it at the build tree so cache/solc paths resolve.
- Needs `solc` on PATH (0.8.21 works). **ORIGIN in the VM is hard-coded `0x4cc`; only precompile 0x05 (BigModExp) is implemented; no ecrecover; unknown call targets return mock `0x1000`.**
- **ACCESS CONTROL: NONE.** Port 10042 answers JSON-RPC (`wave512.run`, `wave512.inspect`, `tariffs_query`) from any connection. The PKMinter key passed as `TSFI_DEFAULT_PKI_KEY` is never read. So "the key" does NOT gate the server.
- **THE TAGS (checked Dec 15 2026) — a third input channel, also open.** The server bridges `stdio + TCP 10042 + SHM command channel`. The "tags" are CICS-style queues: TSQ (named stores: `UNAME`, `INQUE`) and TDQ (`AUTD/SBM1/LOG1/OUT1/CHAT`), written via `cics_cli write|read tsq|tdq <name> <val>` (same path the dev's deploy script used). They are an input/command surface into the VM, and they are **NOT gated**: `cics_cli` writes with zero checks; the function that looks like the gate, `auncient_analyzer_validate_cics_citizen(writer_id)`, is a `__attribute__((weak))` stub hardwired to `return true` (its `[CICS REJECT] … not a valid citizen` branch can never fire); `auncient_sdk_check_clearance` only trips on a numeric `value>900000` inside the decorative "theorem SDK" ALU path, not on tag writes or RPC. So the tags are another OPEN door.
- **Honest caveat / why a gate keeps being sensed:** the weak symbol means a PRIVATE build COULD link a real enforcing `validate_cics_citizen` — the code is *shaped* for a clearance gate — but no strong implementation exists anywhere in this repo, so this tree's binary is wide open. Combined with the old key-handshake network server being DELETED Nov 2024 (commit d0d18662…), the system merely *gestures* at a gated entry that was removed or lives only in a private build. There is no key to find in the code we have.
- **What the server actually IS (relevant to the arb plan):** `tsfi_block_monitor.c` polls `eth_blockNumber`/`eth_getLogs` every 3s (real-time chain watcher); `tsfi_computel_blue_box.c` emits `erc20_transfer` + `tariffs_query` (action executor); `tsfi_cockpit.c` is an LLM agent loop. I.e. it's a real-time monitor-and-execute bot — the Loop-B arb engine — not a key-gated game server. To use it: point its block monitor + `eth_call` worker at your OWN deployed mainnet contracts and drive actions via the (open) RPC/tags.
  - **MONITOR is real; EXECUTOR is LARP.** `tsfi_block_monitor_tick` genuinely polls PulseChain and harvests PulseX V2 Swap logs (`SWAP_V2_TOPIC`) per block. But `blue_box_generate_erc20_tx`'s `sig_hash` is a fake Motzkin-prime accumulator, not a real ECDSA signature — the dev's executor cannot actually sign/send a trade. Keep the monitor concept; rewrite the fire path with real signed txs.
  - **DEMO BUILT + RAN LIVE (Dec 15 2026, read-only, nothing broadcast):** `scratchpad/arbdemo/arb_bot_demo.js` (node + ethers 6.17) reconstructs the loop: monitor live PulseChain blocks + per-block PulseX swap counts, `eth_call` the peg state of the live Entropy tokens, decide buy-side/sell-side/no-op, dry-run execute. Live result: watched blocks 28317211–214 (20/13/7/24 swaps), and read **H2O supply=1080.7 / reserve=0 Call (0% collat)** and **VITUS supply=2,012,909,580 / reserve=0 WM (0% collat)** — the faucets minted but ZERO backing was ever deposited, so the engine correctly no-ops ("Redeem would revert"). That is Loop-A's mirage and Wall C, read straight off mainnet. On a hypothetical funded peg the same engine fires BUY-SIDE (price>1, refills) and SELL-SIDE (price<1, drains) correctly.
  - **To turn the demo into a live bot:** (1) point the token/peg addresses at YOUR own deployed contracts; (2) add a real DEX price feed (PulseX factory `getPair` → pair `getReserves`); (3) replace the dry-run with real signed txs from a funded wallet (add an ethers `Wallet` signer); (4) enforce the backing-ratio guard so faucet drain can't outrun reserve + real `Purchase` inflow. Precondition still Wall C: there must be a real, liquid external market and seeded backing to arb against — neither exists for this ecosystem yet.
- **Boot limitation:** only 15 of 386 contracts load. From YI onward the autoload reverts — the server's VM builds its contract lookup (`tsfi_qing_bst`) once and never refreshes it as later contracts register, so factories hand YI the mock `0x1000` and it reverts; forcing a refresh then crashes in `ThunkProxy_emit_memset`. Net: this snapshot of the VM cannot boot LAU/CHO/MAP/QING/CHEON. The text console (`zmachineParser`) runs and parses typed commands, but with no game contracts bound its replies ("Success", etc.) are the VM's mock, not real.

## 5. Frontend
- `node scripts/server.js` → http://127.0.0.1:3000 (needs `npm install`: ethers, pngjs, ws). Pages load ethers from cdnjs.
- Key pages: `index.html` (dashboard + **PKMinter Token Deployer** + **Genesis Launch** — generates N keys in-browser, signs, calls `New`, POSTs keys to `/api/save-keys` → `config/user_config.json`), `console.html` (contract terminal), `zmachine.html` (text console / the "typing" interface), `nonukes_dashboard.html` (token family), `ledger.html` (+ CABS vanity key store), `hypervisor_dashboard.html` (ZMM-vs-Anvil panels, need backend).
- Screenshots of all six were produced and sent to the user.
- The key-making UI was added 6 June 2026 — a week AFTER the user minted STU PK, so the user minted via some other tool/UI on 30 May.

## 6. THE BRIDGE FINDING (most important)
The lock on getting real/treasury tokens out through a player's YUE is **owner permission on CHAN**, not any key:
- YUE assets leave only via `Chan.YueWithdraw(Yue, Asset, To, Amount)` which requires BOTH: (a) the player opted in to the calling contract (`OptIn(contract,true)`), and (b) the calling contract is an **owner** of CHAN.
- `Chan.YueForceTransfer(...)` is `onlyOwners` with NO opt-in check → a CHAN owner can move any YUE's balances (this is the "anyone can drain anyone's YUE" primitive; only true for a CHAN owner / for IronClad's modified build).
- The original WORLD/WAR/VITUS/H2O/GWAT constructors call `Chan.addOwner(address(this))` at deploy — but `addOwner` is `onlyOwners`, so only an existing CHAN owner can deploy them intact.
- **Live CHAN owners today:** dev wallet + its SEI/CHEON/CHOA/RING contracts. Simulated `addOwner` on live CHAN: dev wallet SUCCEEDS; user wallet and IronClad's deployer (`0x1fbe0EB70E174CAD7b98ad0c1A120b6063e27E89`) REVERT.
- **So:** the unmodified WORLD/WAR/GWAT can only be deployed by the dev, or by a wallet the dev first adds as a CHAN owner. That's why IronClad had to modify the YUE-withdraw part ("tokens go to wallet"). The bridge, as designed, is one `addOwner` call from the dev — a permission, not software.
- `OptIn` from the user wallet simulates fine (~47 PLS gas) but is inert until the opted-in contract is a CHAN owner.

## 7. Entropy (IronClad) deployment state
- WORLD `0xa2F32E5F58C7e5F1A6F66ed043712da0c9dFaA9e` (EWORLD), WAR `0xdcBD03eD473f296551E4249C861Ef3b44a90775F` (EWAR), GWAT `0xb3Af83afc4Dd9cb0ea20e0a3D36950D42b6c032E` (EGWAT), VITUS `0x35514beD24EAA3c3b1DC4Efdf481bD12AA6E296d`, H2O `0x243B6F61D319c715F82F39E27EA7aFf5a7A2B13d`.
- VITUS is 1:1 with WM `0xA1BEe1daE9Af77dAC73aA0459eD63b4D93fC6d29`; H2O is 1:1 with Call `0xD4FD96BA83d3E6FF1A0Baa44c32Def94e641D97c`.
- **But VITUS holds 0 WM and H2O holds 0 Call** — no real backing deposited yet. None of the 5 Entropy contracts is a CHAN owner. Entropy contracts are unverified on the explorer.

## 8. Dev deployments & on-chain chat
- Dev wallet deployed the full core (YI…META/RING) in 2024–2025 and PKMinter (May 2026). **No WORLD/WAR/GWAT, no console, no WinchesterMQ on-chain from the dev.**
- 419 on-chain `Chat` messages through the dev LAU (last Feb 2026). Notable: Aug 2024 "search for AddMarketRate across ##_*.sol to see all Purchase()/Redeem() exchanges"; the "Keys Of Ong / ARCADIA" puzzle (Dong the emitted Key first to win a token) — proof the dev builds hidden-but-intended puzzle mechanics; the dev said the AIs would "figure out some sort of bridge." Much of early 2026 chat is off-topic "AI Bijection Commission" legal-LARP text.
- Fork network: 19 public forks; the user's is the newest (Aug 2026). Only non-trivial fork-only code is Cryptic420's unrelated "Affection batcher" scripts.

## 9. Open leads / next steps (all legitimate, read-only or local fork)
1. **Trace `GWAT.Gwat(Qing,Lin)` → `War.Faa` end to end** — the one flow that spawns a new QING and pulls treasury tokens in ("that's how the treasury tokens get in"). Strongest lead. (Was the agreed next action.)
2. Map every `AddMarketRate` the dev flagged → which `Purchase`/`Redeem` pairs actually move Call/WM/H2O/VITUS.
3. Check what `React`/`Charge` credit to a player's YUE, and the CROWS-gated room (≥25 CROWS) the dev mentioned.
4. Identify who controls funder `0xb9930fa1ec6BA573E1167883711db26A7CA46184` (the newer dys-evm-mcp software is theirs).
5. Decide the real ask to the dev: will he `addOwner` the Entropy contracts (or a community deployer) onto CHAN?

## 10. Scratchpad artifacts (ephemeral — /tmp, may be cleared)
- `scratchpad/build/` — full build tree with `tsfi2-deepseek/bin/tsfi_mcp_server` built.
- `scratchpad/tools21/solc`, `scratchpad/tools/solc` — solc 0.8.21 / 0.8.28.
- `scratchpad/shots/*.png` — frontend screenshots.
- `scratchpad/ent/*.json` — explorer pulls (PKMinter txs, token scan, dev txs, dev chat).
- `scratchpad/chk/*.js` — ethers query/sim scripts.

---

## 11. CHO ↔ PKMinter connection — identity only, NOT ownership (resolved)
Question chased: does minting a PKMinter token grant any CHO (and therefore CHAN) ownership — i.e. is PKMinter a hidden route to the deploy gate? **Answer: no.**
- PKMinter stores a `Cho` address and the live PKMinter points at the **same** live CHO the whole game uses (`0xB6be11F0…`). So it is wired into the real registry — but only to *read* it.
- A new `TT`'s constructor calls exactly two CHO functions, both read/verify:
  - `GetUserTokenAddress(tx.origin)` → `return Delegates[wallet].On.Phi;` (pure mapping read).
  - `VerifyUserTokenPermissions(UserToken)` → `assert(WITHOUT.balanceOf(tx.origin)==0)` + checks `Shio`/`Rod` own the token, else `revert InvalidUserToken`. Verify-only; writes nothing, returns no capability.
- CHO's **only** ownership-granting function is `AddContractOwner(address,address) public onlyOwners` → `DYSNOMIA(Contract).addOwner(Owner)`. `Enter(UserToken)` only sets `Delegates[tx.origin] = you` (a registry record), it does **not** make you/your token a CHO owner.
- Conclusion: PKMinter is the **identity layer**. It resolves/verifies the creator's LAU so a TT can stamp `Parent=LAU, Creator=tx.origin`. It is **not** a bridge to the CHO/CHAN ownership the GWAT-spawn (`Cho.addOwner(newQing)`) and deploy gate require. Matches §6's on-chain `addOwner` simulations (only the dev wallet succeeds).

## 12. Creating your OWN identity + registering — the designed, legitimate path
This is reachable, permissionless, and entirely your own assets (I'll build + read-only-simulate it before any gas; nothing to mainnet without explicit go):
- **`solidity/dysnomia/10_void.sol:132` → `Void.Enter(name, symbol)`** builds your `On/Shio/Rod` structure and does `On.Shio.addOwner(msg.sender)` — your identity minted to your wallet.
- **`solidity/dysnomia/11c_laufactory.sol:14` → `new LAU(name, symbol, address(Void))`** is the LAU (user-token) factory; `11_lau.sol` wires `On.Shio`/`Rod` ownership.
- **`solidity/dysnomia/domain/dan/01_cho.sol:96` → `Cho.Enter(yourLau)`** registers you: `Delegates[tx.origin] = you`, requires you own the LAU (`if(!UserLau.owner(tx.origin)) revert`). This is the "register" step, writing your record into live CHO.
- Net: you can mint a valid LAU and register it with no one's permission. **But** registering only makes you a known player — it does **not** grant ownership (§11), and there is no live unmodified world to then play in (§13).

## 13. The deploy wall — unmodified WORLD/WAR revert in-constructor for EVERYONE
The reason "create identity → register → get in" dead-ends on the original contracts, independent of the ownership gate:
- Maria's original WORLD/WAR (and the child tokens VITUS/H2O they spawn) **revert in their constructors for any deployer**, because a child token's constructor calls back into the parent (`World.Cheon().Sei().Chan()…`, `calltoken.totalSupply()`, etc.) before the parent has runtime code / wiring — the classic "call into a half-constructed contract" revert. This is exactly the set of issues IronClad's "Entropy World" write-up lists as FIX 1/2/4, and it matches our own deploy observations.
- On top of that, even if a WORLD deployed, its constructor does `Chan.addOwner(address(this))` — `onlyOwners` — so only an existing CHAN owner (the dev, per §6 sims) can stand one up intact.
- So the honest state: an unmodified deploy won't boot, and a booting deploy needs the dev's owner key. That is precisely why IronClad **modified** the code (his route) and why the dev "doing nothing" leaves no live original world to enter. The "we shouldn't have to modify anything" path has not been shown to exist; §14 lists the one read-only test left that would settle it for good.
- **DECISIVE CORROBORATION — the dev's own deployer stops at CHEON.** `scripts/deploy_dysnomia_system.js` (the dev's from-scratch "deploy the whole system locally" pipeline) deploys in order: VMREQ → SHAFactory → SHIOFactory → YI → ZHENG → ZHOU → YAU → YANG → SIU → VOID → ATTRIBUTE → LAUFactory → STRINGLIB → COREREACTIONSLIB → CHO → HECKE → MAP → (test LAU + VOID QING) → QI → MAI → XIA → XIE → CHAN → SEI → CHOA → **CHEON**, then prints "ALL SYSTEMS & DOMAINS DEPLOYED" and **ends**. It never deploys META, WORLD, WAR, VITUS, H2O, or GWAT. The author omits the entire game layer from his own from-scratch script — i.e. the from-scratch deploy of the base layer works (through CHEON) and the game layer is deliberately not attempted, consistent with it reverting.
- **EMPIRICAL TEST — DONE, CONFIRMED (Dec 15 2026, local anvil, solc 0.8.21, repo untouched):**
  - The **entire base stack deployed clean** in the dev's order, all status=success: VMREQ…VOID…CHO…MAP…CHAN→SEI→CHOA→**CHEON ✅**. 
  - The **META branch also deployed clean** (the dev script never builds it): META needs RING←PANG←ZI(soeng); deployed ZI(CHOA)→PANG→RING→**META ✅**, plus MAP. So "SHA factory all the way to META" is literally reproducible — it was done here with real, fully-wired contracts.
  - **WORLD reverts in its constructor.** `WORLD(cheon, meta, map)` → failed tx, status 0, gasUsed 845240. Decoded revert: **`Error("call to non-contract address 0xb7278A61…")`** — that address is the WORLD contract itself, mid-construction.
  - **Exact mechanism (cast trace):** WORLD body runs fine until `world.sol:36 Vitus = new VITUS(address(this))`. VITUS's constructor's FIRST action (`vitus.sol:11`, in the base-constructor arg `address(DYSNOMIA(WorldAddress).Xiao())`) is a staticcall `Xiao()` (selector 6fb7329c) back to the still-constructing WORLD, which has no runtime code yet → solc's non-contract check reverts. (Fails one line earlier than first predicted — at the `.Xiao()` call on line 11, not the `Cheon()` call on line 15 — same root cause; line 15 is never reached.)
  - **Verdict:** WORLD is undeployable as written — a genuine circular-construction deadlock (WORLD's ctor needs VITUS; VITUS's ctor needs WORLD to already have code). Not an env/arg/ownership issue. To deploy it you MUST edit the Solidity (deploy VITUS separately and pass its address, or defer VITUS's `World.Xiao()/Cheon()` reads to a post-construction initializer) — exactly IronClad's route. This is the cold proof that the "zero-modification" path does not exist for the game layer, on any chain, under any owner.
  - Artifacts: `scratchpad/worldtest/deploy.sh`, `scratchpad/worldtest/world.err`.

## 14. WHERE WE ARE / WHAT WE'RE LOOKING FOR (current status)
**What we've established (high confidence):**
- "PKMinter key unlocks the TSFi2 server" → **false** (§4: port 10042 has no auth; the key is never read).
- "PKMinter token grants CHO/CHAN ownership" → **false** (§11: read/verify only).
- The real bridge gate is **CHAN ownership** (§6), reserved to the dev's key by every designed path (simulated: dev `addOwner` succeeds, user + IronClad deployer revert).
- Unmodified WORLD/WAR **can't boot** (§13); IronClad's live "Entropy World" only works because he changed the code, and it has **no backing deposited** (§7: VITUS holds 0 WM, H2O holds 0 Call) and isn't a CHAN owner.
- Your own identity creation + registration is doable and legitimate (§12), but lands you at "registered player, no world to enter."

**What we're still looking for (the open question):**
- A **zero-modification** way to actually "get in" and run the flywheel. Current evidence says it doesn't exist as a user-reachable path — it requires either (a) the dev running/booting a world and/or `addOwner`-ing a deployer onto CHAN, or (b) a code change (IronClad's route). The user is not yet convinced and wants this nailed down.

**The one test left that settles it (read-only, no gas, no mods):**
- Simulate a deploy of Maria's **unmodified** WORLD against the live chain and capture the **exact revert line**. If it reverts as predicted (§13), that is the definitive proof that no zero-edit path boots a world — after which the only honest options are "ask the dev" or "accept a code change." This was offered; awaiting the user's go.

**Legitimate things ready to run on request (all own-asset / read-only):**
1. Build + read-only-simulate the user's identity creation (`Void.Enter` → `Cho.Enter`), show it succeed, broadcast only on explicit confirmation.
2. The unmodified-WORLD deploy simulation above.
3. Continue mapping designed economy flows (`AddMarketRate` → `Purchase`/`Redeem` pairs; `GWAT.Gwat` → `War.Faa`) for a player who DOES have a live world — i.e. prep for the day a world exists.

**Hard line (unchanged):** no hunting for an unintended bypass of the CHO/CHAN ownership gate, and nothing that touches other players' YUE assets.

## 15. "Host our own chain" (IronClad, Dec 15 2026) — clears 1 of 3 walls
IronClad floated hosting a separate chain, and doubted it "solves the monetary thing." He's right to doubt. The investigation resolves into **three independent walls**, and own-chain only knocks down the first:
- **Wall A — Ownership/permission.** On mainnet, CHAN ownership is gated to the dev's key (§6). **Own chain KILLS this wall:** if you deploy the whole stack yourself, you are the CHAN/CHO owner by construction — no dev, no exploit, no gate. This is legitimate and clean (your own sovereign deployment).
- **Wall B — Code/boot (the §13 revert).** The WORLD/WAR/VITUS/H2O wiring is **all in-constructor** (`world.sol:28 new VITUS(this)` → `vitus.sol:15 World.Cheon()…` call-back into a half-built WORLD; same for WAR→H2O). There is **no post-deploy init** and the parent *creates* its own children, so **no deploy ordering avoids the revert.** This is a code-structure bug, not a permission bug — so it reverts identically on your own chain. **Own chain does NOT help here.** The only fix is editing the Solidity (split wiring into an init, or reorder parent-before-callback) — which is precisely what IronClad did with his `*_entropy.sol` copies. ⇒ **"own chain" and "zero code modifications" are mutually exclusive.** Hosting your own chain removes the *permission* reason to modify, but Wall B's *structural* reason to modify remains.
- **Wall C — The monetary thing (IronClad's doubt).** The whole point is real value moving ~1:1. That only happens on **mainnet**, where Call/WM/PLS are real, liquid tokens. On a private or forked chain those are play-money copies with no value off your chain — you can mint infinitely, but it's worth nothing outside. So own-chain gives a fully working game **economy in play money**, severed from real money. Bridging play-chain value back to real mainnet money is a **separate, unsolved, trust-heavy problem** nobody here has built. That is exactly the "monetary thing" Clad is unsure about.

**Bottom line for the owner:** "host our own chain" is a real, legitimate way to *own and run* the game without the dev — but it does **not** rescue the "we shouldn't have to modify anything" goal (Wall B still forces code edits), and it does **not**, by itself, move real money (Wall C). The no-modification dream dies on Wall B regardless of whose chain it is.

## 16. tsfi2 server secrets sweep (Dec 15 2026) — NO secrets; useful config only
Four-lane sweep of `tsfi2-deepseek/` + `scripts/` + `config/` + `lore/`:
- **No embedded keys/credentials.** Only `0x..64hex` present are public Anvil test keys. No mnemonics, `.env`, or keystore.
- **PKI-key path is dead:** `server.js` exports `TSFI_DEFAULT_PKI_KEY` to the C binary but NO C code reads it. Real signing is JS-side (`new ethers.Wallet`), only if `config/user_config.json` exists — it's gitignored and absent. Nothing on the server gates/unlocks anything.
- **Bot arb graph (answers "what pairs with what"):** PulseX V2 router `0x165C3410…`; **WPLS `0xA1077a29…` is the hub** — every token auto-routes against WPLS; token set PLSX/HEX/DAI/USDC/WETH with seed rates (PLSX→WPLS 0.0033, DAI→WPLS 268.06, HEX→WPLS 100.0). `SWAP_FLOOR_THRESHOLD=1000`.
- **Deployment map (⚠️ verify live):** server bakes CHO=`0xB98E414a…` (≠ our earlier `0xB6be11F0…`), MAP=`0x60C7215A…`, CHAN=`0xCb39Cc1a…`, SEI=`0x8f4798Df…`, CHEON=`0xcF54035B…`, libAtropaMath=`0xB680F0cc…`, AFFECTION=`0x24F0154C…`, ATROPA=`0xCc78A0ac…`, ~400 QING instances. Tree also bakes Hardhat/Anvil local test addrs (0x4cc ORIGIN, 0x1000 mock) → much of it is local/forked, not mainnet. Address discrepancy UNRESOLVED → being checked on-chain.
- **Reaction field:** MotzkinPrime=953467954114363 (global modulus); RNG xorshift128+ seed {0x12345678,0xABCDEF01}; APOGEE=953473, APEX=954114361.
- **Honest correction:** the live faucet knobs (Iota/Dione, Meridians 13/20/89 caps, 90/10 AFFECTION split, CoverCharge) are NOT on the server — only ABI names. Their real values are on-chain state the dev set → readable by eth_call, not hidden in the server.

## 17. DONE (Dec 15 2026) — two background jobs (results in §18–§19)
- **Live on-chain param read:** COMPLETE → §18.
- **Full repo deep-dive (5 lanes):** COMPLETE → §19.

## 18. Live on-chain read (Dec 15 2026) — deployment A is LIVE; machine is dormant
- **Address discrepancy RESOLVED:** deployment **A** is live (our original CHO `0xB6be11F0…`, CHAN `0xe250bf97…`). The tsfi2 server's set **B** (CHO `0xB98E414a…`) is **DEAD** (0 bytecode) — it was local/forked test state. Use A for anything live.
- **Live domain contracts** (pointer-walked): META `0xE77Bdae31b2219e032178d88504Cc0170a5b9B97`, RING `0x1574c84Ec7fA78fC6C749e1d242dbde163675e72`, CHEON `0x3d23084cA3F40465553797b5138CFC456E61FB5D`, SEI `0x3dC54d46e030C42979f33C9992348a990acb6067`, MAP `0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75`, HECKE `0x29A924D9B0233026B9844f2aFeB202F1791D7593`.
- **All `GetMarketRate = 1e18` (exactly 1:1) confirmed live.** ZERO backing everywhere (VITUS 0 WM, H2O 0 Call, sampled qings 0). Meridian caps ~1e36–1e48 (effectively infinite). AFFECTION supply ~507M, ATROPA ~535M.
- **Faucet sizes (Eta/Beat/Su) are NOT statically readable** — they revert without a holder's user token. Measuring real payout requires Entering as a user first (read-only sim possible).
- **DORMANT:** liquidity scan = ~481 pools, **0 swaps / 0 mints / 0 burns**. Every lever below is real but unspun; arb yield is theoretical until there's live flow.

## 19. Full-repo deep-dive (Dec 15 2026, 5 lanes) — consolidated NEW findings
**(A) Second monetization engine — the dev's own written doctrine** (`lore/TREASURY_PAYROLL_AND_MINTER_MECHANICS.md`), bigger than the QING 777 edge:
- **5-tier minter hierarchy, live addrs:** Treasury `0xC7bD…430B` → Federal `0xc15c…4354` → Index `0x0c4F…5ddC` → Bureau `0x0b92…0Ff5` → Personal `0x394c…1cc7`. (PKMinter live `0x9f4E…dE2B`; math lib `0xB680F0cc…05D`.)
- **"Hyperinflation Prize" arb:** mint child = `amount × Multiplier`, `Multiplier=((added+totalSupply)/seed)+1` (ratchets UP; tiny seed → ~532,081×). Redeem (`Claim`/burn) returns parent **1:1**. Spread = value capture. Doctrine: when `Price(child) > Multiplier×Price(parent)` → burn parent→mint child→sell→pocket; parent/LP locked. "Anyone holding parent collateral can execute this." IndexMinter/Bureau use a FIXED divisor `1,111,111,111e18` (slow ratchet).
- **Sibling cross-redemption:** same Creator+Parent → 1:1 redeemable through each other (the on-chain "pairing map," derivable from `Parent()`/`Creator()`).

**(B) Three pairing layers** (all owner-chosen, none auto):
- `QING.AddMarketRate(contract,rate)` — directed edge to any addr (flywheel edge; signatures confirmed in codegen).
- **MAP `0xD3a7A950…dA75` = QING factory:** `MAP.New(assetAddr)` emits `NewQing`. 428 partner tokens, **50 live QINGs** (DAI/USDC/WBTC/WPLS/HEX/INC/SHIB/"TREASURY BILL"…), 378 unregistered.
- **`ArenaProcessor.tag(qingA,qingB)`** — a second QING↔QING relational graph "sorted by bar width."

**(C) Make-our-own supported first-class:**
- **`GWAT.Gwat(parentQing,Lin)`** spawns child QING 1:1 to parent and **mints entire supply to caller** (gated only by `Luo%Offset` spawn check; Offset=Meridians[0]=`476733977057179`, which also gates `QING.Withdraw` and terminates YUE's rate loop).
- Simulator maps `qing_<x>` → base QING bytecode (per-user Qings anticipated); `lau` wired as "User Token" template. Front-end UX: pick complexity N, hold all N keys, `PKMinter.New(...)` → self-owned minter.

**(D) Other new mechanics:**
- **QING = nightclub:** `CoverCharge`/`setCoverCharge`, `BouncerDivisor`, `Guestlist`, `Join(UserToken)`, owner `Withdraw` — per-join fee monetization.
- **`YUE.GetAssetRate` = the pricing engine:** walks Qing→Asset lineage (IS "what pairs with what"); amplifies price exponentially as a Qing's rate nears the `totalSupply/777` cap (divisor `(777-Mod)→0`). The 777 ratchet → exponential multiplier.
- **Interact-to-earn:** `CHOA.Chat`/`CHEON.Su` pay ~1 token/interaction → `WORLD.Code` mints VITUS to creators + `WORLD.Distribute` pro-rata royalties; per-holder caps BURN overflow (supply sink). H2O/VITUS are 1:1 Call/WM wrappers with the same burn caps.
- **Dev fee skims ("diyat"):** CABS settlement 10%→tx.origin; RandomGenerator gas tax→mariarahel; BAIL redemption diverts 50k Ying+50k LOL→trebizond.
- **External anchor:** payroll token ㈞ `0x16951Ce6…d90c`, 18M supply, **hard $1.00 treasury floor**; Treasury `0xBF1829…2501` (the audit target) holds 87.8%. This is where play-value meets real USD.
- **Off-chain EVM (tsfi2) is complete:** deploys the WHOLE lineage topologically, injecting each addr into the next (how to sim the flywheel gas-free) — BUT randomness is mocked, so reaction outcomes won't match mainnet. Full real-address deploy book hardcoded.
- **Bot confirmed monitor-only:** learns pairs passively from Swap events (`add_swap_edge`), prices via BFS to WPLS hub. The ONLY "arb" function is graph reachability (Warshall) — **no profit/rate-product/negative-cycle/pool-sizing anywhere.** Pool-picking + profitable execution were never built.

**(E) Three contradictions of prior assumptions (honest):**
1. `xiaoAddress==0` bypass flagged as contradicting "WORLD can't deploy" → it only skips the maxSupply/Random init; VITUS still must call `World.Xiao()`, which is what reverts. **WORLD revert stands.** But the bypass DOES let VITUS/H2O deploy standalone (flat supply) → enables the "deploy pieces separately + inject addrs" fix.
2. **"CHAN is apex" wrong** — lineage continues above: `sei(chan)→choa/cheon`. CHAN is the ownership/bridge node, not the top.
3. **CHAN force-transfer is DEAD code** — `YUE.ForceTransfer` commented out → `CHAN.YueForceTransfer` reverts. Reduces the asset-seizure risk surface. Opt-in `YueWithdraw` (game tokens) still works.

**(F) Risk surfaces — FLAGGED ONLY, not developed (intended-mechanics boundary holds):** tx.origin-permissive auth (`onlyOwners` passes on msg.sender OR tx.origin → relay/phishing surface); `withdraw(Parent)` permanently flips `Debenture=false` → kills all sibling Claims; front-end `/api/save-keys` writes fresh privkeys plaintext to `config/user_config.json`; tsfi2 server has `shell.read_file`+`popen` on a no-auth port and a file-configured WMQ address that turns VM CALLs into real signed txs. None explored.

**(G) Dead ends confirmed:** Keys-of-Dong (commented-out mint); the 2,936 `.strategy`/`.algol61` prover files (FPGA/LLM/power-grid fiction, zero token economics); `tariffs_query`/`diyat tax` C accumulators (formal-verification scaffolding, not live fees); frontend "Bridge" references (IO/EVM-call bridges, not the CHAN economic bridge); codegen holds NO literal param values (pure ABI stubs — values live in .sol + chain state).

## 20. Faucet payout simulation (Dec 16 2026) — fork-measured, 3 lanes + synthesis, all agree
Read-only anvil mainnet fork (chain 369, block ~28317857) + live eth_call. Nothing broadcast; only user's own wallet / throwaway accounts impersonated.
- **MrStu IS fully registered** (settles §12/§14 open question for the user): `Chan.Yan(0x765414…)` = YUE **"KING STU" 👑🦅 `0x424d379CFEe2b79b9D66bf9f94cC51AE0165554B`** (Origin==user wallet); LAU = MrStu `0x27a28ffb…`. `SEI.Chi()` resolves with NO `NotStarted` revert. Cluster = live A (verified `Cho==CHO_A 0xB6be11F0…` via full Xie→Xia→Mai→Qi→Zuo→Cho walk). Live faucet cluster: SEI `0x3dC54d46e030C42979f33C9992348a990acb6067`, RING `0x1574c84Ec7fA78fC6C749e1d242dbde163675e72`, CHEON `0x3d23084cA3…`, META `0xE77Bdae3…`.
- **Payout per `CHEON.Su(qing)` = EXACTLY +1.0 YUE (1e18) to the wallet.** Empirically repeatable over 9 consecutive calls, no decay (YUE supply 5892e18→5899e18). Source formula (Chan.YueMintToOrigin→YUE.MintToOrigin: `_mintToCap` then transfer flat 1e18 to Origin while headroom exists) matches measured delta exactly. Identical for qing_meta and qing_cheon. `Su` return tuple (Charge/Hypobar/Epibar) is informational, doesn't change the amount.
- **CHEON side = 0** (CHEON at global cap `91700e18`==maxSupply, self-balance 0 → the `≤1e18` CHEON leg pays nothing, no revert). **RING.Eta / META.Beat = 0 to wallet** (dial readouts, not emitters; self-balances 0).
- **CRITICAL — the YUE you earn is YOUR OWN per-user token** ("KING STU"); every player mints their own YUE. So faucet payout = +1 unit of your own currency/call — real emission, but NOT shared/liquid/externally-valued. Worth = whatever KING STU is worth (0 liquidity now). Confirms "value only at the external boundary." Faucet feeds the flywheel's SUPPLY side; produces nothing spendable by itself.
- **Caps:** +1e18 YUE/call fixed; total bounded by per-user YUE maxSupply = `Random()%111111` (KING STU=62552 → ~56,660 calls of headroom left; fresh test user=47401). CHEON global cap reached, can't refill by minting.
- **Fresh user CAN register + earn same +1 YUE** (lane 2, end-to-end on fork). Sequence: (1) `new LAU(name,symbol,VOID)` [ctor runs Void.Enter], (2) **`LAU.Username("…")` — MANDATORY**, (3) `SEI.Start(lau,yueName,yueSym)` → Cho.Enter deploys YUE + sets Chan.Yan[self]. **Two gotchas that explain all "can't enter" reports:** (A) calling `SEI.Start` before Username reverts `0x94c60c4a` (Cho.Enter reads unset Username attr); all ownership checks pass — Username is just an undocumented precondition. (B) LAU deploy ~11.1M gas (modexp loops), OOG at 8M, and `eth_estimateGas` REVERTS on the create → must hand-set high gas limit. Gas: SEI.Start 2.86M, CHEON.Su 626k, Username 160k.
- **Meridians (live, HECKE `0x29A924D9…`, match source):** [0]/Offset=476733977057179, [13]=1086601290109041273389339023771359131, [20]=1117104038291523308698708754461765003439930791835, [89]=788007780075465850682698395781331007488376212737722608030423588863419947711.
