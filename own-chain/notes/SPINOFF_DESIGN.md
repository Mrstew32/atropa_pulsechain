# Dysnomia Spin-off — a self-funded game venue on the live substrate

_Design grounded in verified on-chain primitives. The spin-off is a small set of
contracts YOU deploy and fund; they READ the live Dysnomia state and GATE gameplay on
it. Nothing here needs dev permission (that's only World). All value paid out is YOUR
collateral, distributed by transparent rules._

---

## Core idea
You don't fork Dysnomia — you build a **venue on top of it**. The live LAU/QING/YUE
substrate is the "console"; your spin-off is a "cartridge" that:
- **requires** real Dysnomia resources to play (identity, membership, Charge, epibar/hypobar),
- **drips** starter resources to new players (faucet, your capital),
- **pays** an inflating jackpot + bounties (your collateral), gated on real engagement.

This is "tie the whole of Dysnomia into the games" made literal: you can't win without
*using* LAU, QING, YUE, SHIO, Charge and the reaction loop.

---

## The primitives, and how each becomes a game gate (all verified live)

| Primitive | Live read | Used as |
|---|---|---|
| **LAU identity / Soul** | `CHO.GetUserTokenAddress(wallet)`, `LAU.Saat(1)` | **Entry gate** — must have a real soul to play |
| **Membership / Admitted** | `QING.Admitted(LAU)`, `QING.CoverCharge()` | **Pay-to-enter** — joining your game = joining a QING (real cover-charge revenue) |
| **Aura** | `LAU.Saat(2)` = `uint160(wallet)%MotzkinPrime` | **Per-wallet seed** for deterministic puzzles / anti-sybil flavor |
| **hypobar / epibar** | `YUE.Bar(Qing)` → (hypogram, epigram) | **The hard win-gate** — monotonic, only grows via real `React` (needs YUE+SHIO+gas); can't be spoofed |
| **Charge / Power** | `XIE.Power(Waat)` (eth_call sim) | **Skill/holding check** — Charge needs the SHIO (Fomalhaute/Fornax) balance; 0 SHIO ⇒ Charge collapses |
| **market-rate** | `GetMarketRate(asset)` | **Value gate** — require a QING/asset valued ≥ X |

**Why hypobar/epibar is the keystone:** it's written *only* by `YUE.React` (onlyOwners
on the player's YUE, relayed through `CHAN.ReactYue`), it's `+=` monotonic with no decay,
and reacting requires holding **YUE** and **SHIO** and spending gas. So "first to reach
hypobar ≥ T on QING X" is a race of genuine on-chain work — a spoof-resistant oracle.

---

## The four contracts you deploy (net-new, all yours)

### 1. `Venue` — entry + resource gates
- `enter(wallet)`: checks `CHO.GetUserTokenAddress(wallet)!=0` (has LAU), `LAU.Saat(1)!=0`
  (has Soul), and (optional) `QING.Admitted(LAU)` for a chosen QING. Reverts otherwise.
- `levelUnlocked(wallet, qing, level)`: reads `YUE.Bar(qing)` and returns true iff
  `hypogram >= threshold[level]`. Pure read — your game UI calls this to gate content.
- No funds here; it's the rules oracle.

### 2. `Faucet` — self-funded onboarding drip
- You fund it with the **play-asset** and a little **SHIO** (so new players can generate
  Charge).
- `claim()`: requires a valid LAU + Soul, and **one claim per Soul** (`claimed[soul]`),
  rate-limited. Pays a fixed starter amount.
- Sybil-resistant because it's **LAU/Soul-gated**, not wallet-gated (minting a fresh LAU
  is itself gated by CHO.Enter / SHIO ownership).
- 100% your capital; drains to zero when your funding runs out (no infinite mint).

### 3. `Jackpot` — the honest "hyperinflation prize"
The self-funded growing-jackpot version of your idea:
- You seed jackpot `J` with collateral; set a base seed `J0` and a growth `Δ` per
  round/block (funded by you, or by a % of cover-charges/diyat you collect).
- **Win condition** = first wallet to reach `hypobar[yourQING] >= T` (and/or clear the
  VM dungeon finale). On win: pay `J` to the winner, reset `J = J0`, and **step T up**
  (`T += ΔT`).
- **The "hyper" part, done honestly:** *both* the prize and the difficulty inflate each
  round — the pot you must chase grows, and the bar to win rises — but every cent is
  **your collateral**, and winning is **real work** (accrued hypobar). No token-supply
  inflation, no "buy early" upside. It stops when you stop funding.
- Optional: emit your own achievement token on a schedule, but keep it **redeemable
  against your collateral** so it's never an empty inflating bag.

### 4. `Diyat` (optional, your house cut)
- Your own diyat-shaped contract → **your** treasury (the dev's hardcodes OTRT + her
  wallet). Point VM slot `54695` at it. Taxes actions a little to refill the jackpot/ops,
  or skip it entirely.

Plus the **VM (Bridge A)**: deploy zmachine+parser (after the 2 fixes), `bindTokenAddress`
your QINGs into rooms. Then playing the dungeon = Join/React/Chat against live QINGs =
accruing the very hypobar the Jackpot reads. The game loop and the economy are the same loop.

---

## The full player loop (what ties it all together)
1. **Onboard:** mint LAU (or already have one) → `Faucet.claim()` → get starter play-asset + SHIO.
2. **Enter:** `Venue.enter()` → (pay a QING `CoverCharge` to Join) → admitted.
3. **Play = engage Dysnomia:** in the VM dungeon, verbs drive real `React` on your QING →
   `hypobar/epibar` accrue (needs your YUE + SHIO). Higher levels gated on `Venue.levelUnlocked`.
4. **Win:** first to `hypobar >= T` (or clears the finale) takes the inflating `Jackpot`.
5. **Sinks:** cover charges, SHIO burned-down via Charge modulus, optional diyat — all
   create real demand for the live tokens, which is the point.

---

## Honesty guardrails (baked in)
- Every payout is **your collateral**, by transparent rule. The jackpot can't exceed what
  you funded.
- The win-gate (**hypobar**) is **real work**, not a spoofable flag.
- The faucet is **Soul-gated and finite** — onboarding, not a money printer.
- **No "supply inflates, get in early" pitch.** If you ever want real VITUS emission in the
  prize, that requires World to launch (the dev's one addOwner) — flagged, not assumed.
- Demand for the dev's live tokens comes from **utility** (you must use them to play/win),
  which is exactly "the tokens hold value and purpose."

---

## Dependencies / what needs what
- **Works today, no permission:** Venue, Faucet, Jackpot, Diyat, VM deploy, QING binding —
  all read/own only your contracts + the live substrate.
- **Needs the 2 VM fixes:** folklore compile fix + parser size split (see MASTER_PLAN §B).
- **Needs the dev (only if you want real VITUS in the prize):** World launch = one
  `CHAN.addOwner` (MASTER_PLAN §F). The self-funded jackpot does **not** need this.
