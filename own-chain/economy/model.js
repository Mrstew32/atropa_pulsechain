// NET-NEW (ours). The economy calculator: every number in ECONOMY.md comes from here.
//   usage: node model.js [overrides.json]
// It only does arithmetic. It reads nothing from any chain and sends nothing anywhere. The default prices are a
// read-only PulseX snapshot and the gas figures are measured in our rehearsals on local copies of mainnet; change
// any input by passing a JSON file with the keys you want to override (same names as IN below).
const fs = require("fs");

const IN = {
  // ---- market snapshot (PLS per token, read-only, PulseX V2, block 28,358,427) ----
  gasPriceGwei: 850000,
  pls: { AFF: 33.881, Fornax: 834360, Fomalhaute: 487890, Eris: 1043700, Tethys: 45668, Phobos: 6858900 },
  depthPls: { AFF: 161056749, Fornax: 25727900, Fomalhaute: 12017675, Eris: 10704030, Tethys: 3663917 }, // PLS side of each WPLS pair
  // ---- gas per action, measured on local copies of mainnet ----
  gas: {
    stake: 524599, match: 346151, move: 718442, promise: 69517, accept: 150762, post: 244776, payIn: 105000, // payIn: one duel's cut into the Treasury, in a batch
    landClaim: 2421787, rentCollect: 420000, pass: 89666, runStart: 72608, runHandIn: 66000, hallClaim: 128433,
    targetHit: 2950000, onboard: 13984819, // LAU + username + SEI.Start + joining the market
    chat: 124944, lauBuy: 94539, lauWithdraw: 130803, redeem: 72053,
    bundleMake10: 289479, bundleUnmake: 232269, offer: 248025, borrow: 288571, repay: 99939, claim: 78336, seal: 101559, open: 180324,
    charter: 101471, subsidize: 118062,   // a payment on a later day (the first one: 152,262)
  },
  // ---- Maria's power tokens as they stand (read-only, live): cap, and AFF inside each token's own contract ----
  power: { Fornax: { cap: 50977, affInside: 50673 }, Fomalhaute: { cap: 25933, affInside: 24584 }, Eris: { cap: 99279, affInside: 97387 }, Tethys: { cap: 26995, affInside: 24870 } },
  phobos: { cap: 58364, supply: 547, roomStock: 448.29 },
  movesPerPlayerDay: 10, chatsPerPlayerDay: 5, players: 30,   // play that mints into each player's LAU
  // ---- a bundle (PowerBundle) and a loan desk (LoanDesk): the rehearsal's settings ----
  bundle: { Fornax: 0.01, Fomalhaute: 0.01, Eris: 0.01, Tethys: 0.1, Phobos: 0.0005 },
  bundleBoost: 0.10,         // PowerLog: +10% per whole bundle held at the duel, up to the cap
  loan: { collateralPer: 1400, feePerDay: 4, amount: 0.5, days: 1, loansPerDay: 10 },   // the rehearsal used 1,000; about 150% of a bundle's value is safer
  // ---- a charter: the LP bucket pays one pool's LPs, at most 2% of that pool's side a day ----
  charterPoolAff: 17996, charterCap: 0.02, protocolShare: 7 / 29,   // AFF/Fomalhaute pool; PulseX's pair code mints its fee address 7/29 of any √k growth (24.2% measured)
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

// ---------- Maria's power tokens: fixed supply, and stock that play still mints ----------
line("## The power tokens: what is fixed and what play still mints"); line();
line("| Token | Cap = supply | AFF inside (Redeem pays 1 each) | PulseX price | Market ÷ Redeem |"); line("|---|---:|---:|---:|---:|");
for (const [t, v] of Object.entries(IN.power)) { const px = IN.pls[t] / sp; line(`| ${t} | ${n(v.cap, 0)} (minted out, sold out) | ${n(v.affInside, 0)} (${pct(v.affInside / v.cap)}) | ${n(px, 0)} ${T} | ${n(px, 0)}× |`); }
line();
const Ph = IN.phobos, lauDay = IN.players * (IN.movesPerPlayerDay + IN.chatsPerPlayerDay);
line("| | Amount |"); line("|---|---:|");
row("Phobos (the Zürich room's token): cap / supply / unsold room stock", `${n(Ph.cap, 0)} / ${n(Ph.supply, 0)} / ${n(Ph.roomStock, 2)}: the one power token that can still grow, sold at the room owner's prices`);
row(`New LAU stock a day: ${IN.players} players × (${IN.movesPerPlayerDay} moves + ${IN.chatsPerPlayerDay} chats), 1 unit each`, `${n(lauDay, 0)} units, each in its own player's LAU, sold at 1 ${T}`);
row("A player's LAU stock, sold out", `${n(IN.movesPerPlayerDay + IN.chatsPerPlayerDay, 0)} ${T} a day to the player (the owner can withdraw it, so the 1-${T} buy-back holds only while they leave it in)`);
row("Gas: a chat / buying 1 LAU unit / withdrawing the AFF", `${n(g2s(IN.gas.chat))} / ${n(g2s(IN.gas.lauBuy))} / ${n(g2s(IN.gas.lauWithdraw))} ${T}: more than the 1 ${T} a unit, so LAU stock is a record of play, not income`);
line();

// ---------- A bundle: one token for a basket of the five ----------
const bVal = Object.entries(IN.bundle).map(([t, a]) => [t, a * IN.pls[t] / sp]), bTot = bVal.reduce((x, [, v]) => x + v, 0);
line(`## A bundle (PowerBundle): ${Object.entries(IN.bundle).map(([t, a]) => `${a} ${t}`).join(" + ")}`); line();
line("| | Amount |"); line("|---|---:|");
row("Value of one bundle at these prices", `${n(bTot, 1)} ${T} (${bVal.map(([t, v]) => `${t} ${n(v, 1)}`).join(", ")})`);
row("Gas: make 10 / unmake 1", `${n(g2s(IN.gas.bundleMake10))} / ${n(g2s(IN.gas.bundleUnmake))} ${T}`);
row("Backing", "always 100%: a bundle is made only by handing in its basket, and unmade only by handing the bundle back; no owner, no fee");
row(`Power-up for holding 1 at a duel (PowerLog, ${pct(IN.bundleBoost, 0)} a bundle)`, `+${pct(IN.bundleBoost, 0)} on Charge, nothing spent`);
line();

// ---------- A loan: borrow a bundle before a duel ----------
const L = IN.loan, lColl = L.amount * L.collateralPer, lFee = L.amount * L.feePerDay * L.days, lGas = g2s(IN.gas.borrow + IN.gas.repay);
const lBoost = L.amount * IN.bundleBoost, lCost = lFee + lGas + g2s(IN.gas.seal + IN.gas.open);
line(`## A loan (LoanDesk): ${L.amount} bundle for ${L.days} day, ${n(L.collateralPer, 0)} ${T} collateral and ${n(L.feePerDay, 0)} ${T} a day per bundle`); line();
line("| | Amount |"); line("|---|---:|");
row("Borrower puts up / pays the lender", `${n(lColl, 0)} ${T} collateral (back on repay) / ${n(lFee, 1)} ${T} fee (paid at once)`);
row("Borrower's whole cost: fee + borrow and repay gas + seal and open gas", `${n(lCost, 1)} ${T}, for +${pct(lBoost, 0)} on one duel`);
row(`Worth it when +${pct(lBoost, 0)} on Charge moves the win rate by at least`, `${pct(lCost / (0.9 * 2 * S))} (cost ÷ the ${n(0.9 * 2 * S, 0)} ${T} a win pays)`);
row(`Lender: ${L.loansPerDay} such loans a day`, `${n(L.loansPerDay * lFee, 0)} ${T} a day in fees, offer gas ${n(g2s(IN.gas.offer))} ${T} once`);
row("Collateral vs the bundle's value", `${n(L.collateralPer, 0)} vs ${n(bTot, 0)} ${T} a bundle: ${L.collateralPer > bTot ? `a borrower who walks away loses ${n((L.collateralPer - bTot) * L.amount, 0)} ${T} more than they keep` : "UNDER the value: walking away pays the borrower, raise the collateral"}`);
row("When the lender's collateral stops covering", `if a bundle climbs past ${n(L.collateralPer, 0)} ${T} (+${pct(L.collateralPer / bTot - 1, 0)} from here); offers can be taken back and re-made at a new rate`);
line();

// ---------- A charter: the LP bucket pays one pool's LPs ----------
const chCap = IN.charterPoolAff * IN.charterCap, chPay = Math.min(bud.lp, chCap), chLp = chPay * (1 - IN.protocolShare);
line(`## A charter (Treasury): the LP bucket pays the AFF/Fomalhaute pool's liquidity providers`); line();
line("| | Amount |"); line("|---|---:|");
row("LP bucket a day / the pool's cap a day (2% of its ~" + n(IN.charterPoolAff, 0) + " " + T + " side)", `${n(bud.lp, 0)} / ${n(chCap, 0)} ${T}: ${bud.lp <= chCap ? "the whole bucket fits" : `the cap holds it to ${n(chCap, 0)} ${T}`}`);
row("Paid a day", `${n(chPay, 0)} ${T}: +${pct(chPay / IN.charterPoolAff, 2)} on every share's ${T}, the partner token's price in that pool up by as much until trades bring it back`);
row("Traders who bring the price back keep", `about ${pct(chPay / (4 * IN.charterPoolAff), 2)} of the payment (x ÷ 4r of it): the rest stays with the LPs`);
row(`To the pool's LPs, after PulseX's protocol share (7/29 of the growth, ${pct(IN.protocolShare, 1)})`, `${n(chLp, 0)} ${T} a day, by share; the host is paid too if they hold shares`);
row("Gas: charter (once per term) / one payment", `${n(g2s(IN.gas.charter))} / ${n(g2s(IN.gas.subsidize))} ${T}`);
row("On a deep pool (AFF/WPLS, ~4.75M AFF a side) the same payment is", `+${pct(chPay / 4.75e6, 4)}: charters only matter on small pools`);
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
