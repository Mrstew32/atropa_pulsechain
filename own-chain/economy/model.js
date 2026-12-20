// NET-NEW (ours). The economy calculator: every number in ECONOMY.md comes from here.
//   usage: node model.js [overrides.json]
// It only does arithmetic. It reads nothing from any chain and sends nothing anywhere. The default prices are a
// read-only PulseX snapshot and the gas figures are measured in our rehearsals on local copies of mainnet; change
// any input by passing a JSON file with the keys you want to override (same names as IN below).
const fs = require("fs");

const IN = {
  // ---- market snapshot (PLS per token, read-only, PulseX V2, block 28,358,427) ----
  gasPriceGwei: 850000,
  pls: { AFF: 33.881, Fornax: 834360, Fomalhaute: 487890, Eris: 1043700, Tethys: 45668 },
  depthPls: { AFF: 161056749, Fornax: 25727900, Fomalhaute: 12017675, Eris: 10704030, Tethys: 3663917 }, // PLS side of each WPLS pair
  // ---- gas per action, measured on local copies of mainnet ----
  gas: {
    stake: 524599, match: 346151, move: 718442, promise: 69517, accept: 150762, post: 244776, payIn: 105000, // payIn: one duel's cut into the Treasury, in a batch
    landClaim: 2421787, rentCollect: 420000, pass: 89666, runStart: 72608, runHandIn: 66000, hallClaim: 128433,
    targetHit: 2950000, onboard: 13984819, // LAU + username + SEI.Start + joining the market
  },
  // ---- the market (proposed defaults; all of them are choices) ----
  stakeToken: "AFF",
  stake: 500,               // per player, in stakeToken; pot = 2 x stake, winner 90%, host 10% (the fixed spec)
  duelsPerDay: 20,
  split: { rent: 0.40, targets: 0.20, arcade: 0.20, lp: 0.20, host: 0.00 }, // of the host's cut after the host's own gas
  squares: 8, activeDays: 5,
  arcadePlayers: 30, passPriceStake: 10, runsPerPass: 3,   // pass price in stakeToken value
  targetToken: "Fornax", targetWinsPerDay: 4, depthCap: 0.05,
  maxGasShare: 0.05,        // a duel is worth playing when a player's gas is at most this share of the stake
  // ---- the minters (examples) ----
  worldMoneyPool: 20000, worldMoneySold: 1000, dexFee: 0.0029,         // World money / AFF pair, a dump of 1,000
  rankSeed: 0.001, rankUnit: 0.001, rankMints: 100, rankParent: "Fornax",
  room: { reserve: 5000, outstanding: 4000, rate: 1.0 },              // a room's listed-token reserve and its tokens out
};
if (process.argv[2]) { const o = JSON.parse(fs.readFileSync(process.argv[2], "utf8")); for (const k of Object.keys(o)) IN[k] = typeof o[k] === "object" && !Array.isArray(o[k]) ? { ...IN[k], ...o[k] } : o[k]; }

const g2pls = (gas) => gas * IN.gasPriceGwei * 1e-9;               // gas -> PLS
const sp = IN.pls[IN.stakeToken];                                    // PLS per stake token
const g2s = (gas) => g2pls(gas) / sp;                                // gas -> stake tokens
const n = (x, d = 1) => Number(x).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = (x, d = 1) => n(100 * x, d) + "%";
const T = IN.stakeToken, S = IN.stake, out = [];
const line = (s = "") => out.push(s);
const row = (a, b, c = "") => line(`| ${a} | ${b} |${c !== "" ? " " + c + " |" : ""}`);

// ---------- A duel ----------
const pot = 2 * S, win = 0.9 * pot, cut = 0.1 * pot;
const gasHost = IN.gas.promise + IN.gas.accept + IN.gas.post + IN.gas.payIn, gasA = IN.gas.stake + IN.gas.move, gasB = IN.gas.match + IN.gas.move;
const hostGas = g2s(gasHost), aGas = g2s(gasA), bGas = g2s(gasB), pGas = (aGas + bGas) / 2;
const netCut = cut - hostGas;
const minStake = (pGas / IN.maxGasShare);                            // in stake tokens, at this gas price
line(`## A duel at ${n(S, 0)} ${T} a side (${n(S * sp, 0)} PLS), gas at ${n(IN.gasPriceGwei, 0)} gwei`); line();
line("| | Amount |"); line("|---|---:|");
row("Pot / to the winner / host's 10%", `${n(pot, 0)} / ${n(win, 0)} / ${n(cut, 0)} ${T}`);
row("Host and relay gas (promise, accept, post, pay the cut into the Treasury)", `${n(hostGas)} ${T} (${n(g2pls(gasHost), 0)} PLS)`);
row("Treasury GAS share that covers it", `${Math.ceil(hostGas / cut * 10000).toLocaleString("en-US")} basis points (${pct(hostGas / cut)} of the cut)`);
row("Each player's gas (stake or match, then move)", `${n(aGas)} / ${n(bGas)} ${T}, ${pct(pGas / S)} of the stake`);
row("A player's expected cost, before anything comes back", `${n(0.1 * S + pGas)} ${T}: the 10% (${n(0.1 * S, 0)}) plus gas, ${pct((0.1 * S + pGas) / S)} of the stake`);
row("Win rate a player needs to break even", pct((S + pGas) / win));
row(`Smallest stake that keeps gas under ${pct(IN.maxGasShare, 0)}`, `${n(minStake, 0)} ${T} (${n(minStake * sp, 0)} PLS)`);
line();

// ---------- The day's budget ----------
const D = IN.duelsPerDay, netDay = netCut * D, sp_ = IN.split;
const bud = { rent: netDay * sp_.rent, targets: netDay * sp_.targets, arcade: netDay * sp_.arcade, lp: netDay * sp_.lp, host: netDay * sp_.host };
line(`## The day's budget: ${D} duels`); line();
line("| Where the host's 10% goes | A day | A week |"); line("|---|---:|---:|");
row("The host's 10%", `${n(cut * D, 0)} ${T}`, `${n(cut * D * 7, 0)} ${T}`);
row("Host and relay gas", `${n(hostGas * D, 0)} ${T}`, `${n(hostGas * D * 7, 0)} ${T}`);
for (const [k, label] of [["rent", "Land rent"], ["targets", "Target prizes"], ["arcade", "Arcade prizes (on top of pass fees)"], ["lp", "Liquidity (locked LP)"], ["host", "Kept by the host"]])
  row(`${label}, ${pct(sp_[k], 0)}`, `${n(bud[k], 0)} ${T}`, `${n(bud[k] * 7, 0)} ${T}`);
line();

// ---------- Land: deeds and rent ----------
const rentSq = bud.rent / IN.squares, claimS = g2s(IN.gas.landClaim), collS = g2s(IN.gas.rentCollect);
const minRent = (claimS + IN.activeDays * collS) / IN.activeDays;
const winValue = IN.activeDays * (rentSq - collS) - claimS;
line(`## Land: ${IN.squares} squares listed, a holder earns for ${IN.activeDays} days after a land win`); line();
line("| | Amount |"); line("|---|---:|");
row("Rent a square a day", `${n(rentSq)} ${T} (${n(rentSq * sp, 0)} PLS)`);
row("Gas: claiming a won square / collecting one day", `${n(claimS)} / ${n(collS)} ${T}`);
row("Least rent a day that pays a holder back", `${n(minRent)} ${T}`);
row(`A land win is worth, over ${IN.activeDays} days, after gas`, `${n(winValue)} ${T}`);
row("Most squares this budget can list and still pay holders back", n(Math.floor(bud.rent / minRent), 0));
line();

// ---------- Arcade ----------
const fees = IN.arcadePlayers * IN.passPriceStake, pool = fees + bud.arcade;
const arcGas = g2s(IN.gas.pass + IN.runsPerPass * (IN.gas.runStart + IN.gas.runHandIn) + IN.gas.hallClaim);
line(`## Arcade: ${IN.arcadePlayers} players a day, a pass at ${n(IN.passPriceStake, 0)} ${T}`); line();
line("| | Amount |"); line("|---|---:|");
row("Pass fees (all of it goes back as prizes) + duel share", `${n(fees, 0)} + ${n(bud.arcade, 0)} = ${n(pool, 0)} ${T}`);
row("Average prize per player", `${n(pool / IN.arcadePlayers)} ${T}`);
row(`An average player's day: prize - pass - gas (${n(arcGas)} ${T})`, `${n(pool / IN.arcadePlayers - IN.passPriceStake - arcGas)} ${T}`);
line();

// ---------- Targets ----------
const tTok = IN.targetToken, tp = IN.pls[tTok], cap = IN.depthCap * IN.depthPls[tTok];
const tBudPls = bud.targets * sp, tPrizePls = tBudPls / IN.targetWinsPerDay, hitS = g2s(IN.gas.targetHit);
line(`## Targets: prizes in ${tTok}, ${IN.targetWinsPerDay} wins a day`); line();
line("| | Amount |"); line("|---|---:|");
row("Target budget a day", `${n(bud.targets, 0)} ${T} = ${n(tBudPls, 0)} PLS = ${n(tBudPls / tp, 4)} ${tTok}`);
row(`Cap: ${pct(IN.depthCap, 0)} of ${tTok}'s PulseX depth a day`, `${n(cap, 0)} PLS = ${n(cap / tp, 3)} ${tTok}: budget is ${tBudPls <= cap ? "under" : "OVER"} the cap`);
row("A prize vs the gas to hit a target", `${n(tPrizePls / sp)} vs ${n(hitS)} ${T}`);
line();

// ---------- What a duelist gets back ----------
const back = (bud.rent + bud.targets) / (2 * D);
line("## What comes back to a duelist"); line();
line("| | Amount |"); line("|---|---:|");
row("Cost per duel, before anything comes back", `${n(0.1 * S + pGas)} ${T} (${pct((0.1 * S + pGas) / S)})`);
row("Rent and target prizes per duelist per duel, on average", `${n(back)} ${T}`);
row("Cost per duel after that", `${n(0.1 * S + pGas - back)} ${T} (${pct((0.1 * S + pGas - back) / S)}), of which gas ${pct(pGas / S)}`);
line();

// ---------- World money (Index minter): the par peg and the arbitrage that holds it ----------
const x0 = IN.worldMoneyPool, y0 = IN.worldMoneyPool, k = x0 * y0, dx = IN.worldMoneySold * (1 - IN.dexFee);
const x1 = x0 + dx, y1 = k / x1, P1 = y1 / x1, arb = (Math.sqrt(y1) - Math.sqrt(1 * x1)) ** 2;
line(`## World money (IndexMinter, parent ${T}): a pair of ${n(x0, 0)} / ${n(y0, 0)}, someone sells ${n(IN.worldMoneySold, 0)}`); line();
line("| | Amount |"); line("|---|---:|");
row("Price after the sale", `${n(P1, 4)} ${T} per unit (par is 1)`);
row("Arbitrage to bring it back: buy on PulseX, cash out 1:1", `${n(arb, 1)} ${T} profit, (√y − √(1·x))²`);
row("LP fees on that round trip (0.29% of both trades)", `${n(IN.dexFee * (IN.worldMoneySold + (Math.sqrt(k) - y1)), 1)} ${T}, to the pair's LP holders`);
line();

// ---------- Rank (Personal minter): rising price, 1:1 floor, the rest locked ----------
let supply = IN.rankSeed, paid = 0; const price = []; for (let i = 0; i < IN.rankMints; i++) { const m = Math.floor((IN.rankUnit + supply) / IN.rankSeed + 1e-9) + 1; paid += m * IN.rankUnit; supply += IN.rankUnit; if (i < 3 || i === IN.rankMints - 1) price.push(`#${i + 1}: ${n(m * IN.rankUnit, 3)}`); }
const minted = IN.rankMints * IN.rankUnit, rp = IN.pls[IN.rankParent];
line(`## Rank (PersonalMinter, parent ${IN.rankParent}): ${IN.rankMints} ranks of ${IN.rankUnit}, seed ${IN.rankSeed}`); line();
line("| | Amount |"); line("|---|---:|");
row(`Price of each rank, in ${IN.rankParent}`, price.join(", "));
row(`Paid in, all ${IN.rankMints}`, `${n(paid, 3)} ${IN.rankParent} (${n(paid * rp, 0)} PLS)`);
row("The most that can ever come back out (1:1)", `${n(minted, 3)} ${IN.rankParent}`);
row("Locked for good", `${n(paid - minted, 3)} ${IN.rankParent}, ${pct((paid - minted) / paid)} of what was paid`);
line();

// ---------- A room (QING): how far its rate can safely go ----------
const R = IN.room, safe = R.reserve / R.outstanding;
line("## A room (QING): raising its rate"); line();
line("| | Amount |"); line("|---|---:|");
row("Reserve / room tokens out / rate now", `${n(R.reserve, 0)} / ${n(R.outstanding, 0)} / ${n(R.rate, 3)}`);
row("Highest rate every holder can still redeem at", `${n(safe, 3)} (reserve ÷ tokens out)`);
line();

// ---------- The week: in vs out ----------
const inW = (cut * D + fees) * 7, outW = (hostGas * D + bud.rent + bud.targets + bud.arcade + fees + bud.lp + bud.host) * 7;
line("## The week: what comes in, what goes out"); line();
line("| | A week |"); line("|---|---:|");
row("In: the host's 10% + pass fees", `${n(inW, 0)} ${T}`);
row("Out: gas + rent + targets + arcade + LP + host", `${n(outW, 0)} ${T}`);
row("Balance (must never go below 0)", `${n(inW - outW, 0)} ${T}`);
row("One-time cost to join as a player (LAU, name, SEI, market)", `${n(g2s(IN.gas.onboard), 0)} ${T} (${n(g2pls(IN.gas.onboard), 0)} PLS)`);

console.log(out.join("\n"));
