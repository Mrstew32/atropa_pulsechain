# Atropa / Dysnomia — Handoff Index

_Single entry point to everything established. Read in this order. All findings are from
read-only on-chain reads + local simulations this session; nothing was broadcast to
mainnet, and no deployed contract was modified._

## The picture in five sentences
1. The **entire Dysnomia identity/soul/territory substrate is live** on PulseChain
   (SHA-spine → VOID → tower → CHAN/SEI/CHEON/META, plus live LAU/QING/YUE); people play on it now.
2. **Only the WORLD token tier (WORLD/WAR/GWAT/VITUS) is unlaunched**, and launching it
   needs exactly **one** dev action — `CHAN.addOwner(<your wallet>)` — after which the
   community can deploy it; it is *not* earnable on-chain (Clad's PKI angle is a dead end).
3. Even once launched, World's creator-distribution is **source-bricked** (`_cauda` never
   written) and needs a one-line fix + redeploy for the full WAR/GWAT economy.
4. The **playable game VM** (ZMachine) is built and proven locally but **not deployed**;
   deploying it (after a folklore compile fix + a parser size-split) is fully in your power
   and bridges the live tokens into gameplay.
5. You can build a **self-funded spin-off** on the live substrate today — a venue that
   gates play on real primitives (LAU/Charge/epibar/hypobar), drips a faucet, and pays an
   inflating jackpot from your own collateral — with **no dev permission** needed.

## Documents
| Doc | What it is |
|---|---|
| **`MASTER_PLAN.md`** | The action plan — every work-stream, know vs do, tagged you/dev/source-edit, with a recommended sequence. **Start here for "what do we do."** |
| **`LIVE_DYSNOMIA_MAP.md`** | Every live contract address + the two gates on launching World. **The reference for "what's real."** |
| **`SPINOFF_DESIGN.md`** | The self-funded game venue: faucet, inflating jackpot, resource-gating, the 4 contracts to deploy. **The "how to monetize / tie tokens in" design.** |
| **`HANDOFF_BRIDGE_PROVEN.md`** | Proven bridge/game behavior + the CABS spoof caveat + the deploy blockers (has a correction banner where early findings were superseded). |
| **`FOR_CLAD_findings.md`** | The write-up for Clad: PKMinter mismatch + PKI-is-a-dead-end-for-authority. |
| **`DEMO_TRANSCRIPT.txt`, `CABS_BRIDGE_SIM.txt`** | Captured runs of the local dungeon demo + the CABS escrow sim. |
| **`demo/`** | The runnable local demo (scripts + prebuilt bytecode + README). |

## The one dev ask (the only irreducible dependency)
> "Add `<our deployer wallet>` as an owner of CHAN (`0xe250bf97…`) — one `addOwner` tx,
> like you did for RING (`0xf6b4f79d`) — so we can deploy World ourselves."

## Honesty guardrails (carry into anything public)
- World is **gated + source-bricked** — real, but not a community-springable treasure.
- CABS win-conditions are **self-attested** unless hardened; the spin-off's hypobar gate is
  the spoof-resistant alternative.
- diyat earns nothing today — it's off until the VM is deployed.
- The flywheel runs on **utility + your own collateral**, never on promised token emissions.
