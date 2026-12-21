// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_stock_bundle_loan.js ALL_JSON SOLC_0_8_21
// ALL_JSON: solc 0.8.21 --combined-json bin,bin-runtime,abi (optimizer 200 runs, shanghai) over own-chain/contracts/*.sol,
//   with DuelGate, PowerLog, PowerBundle and LoanDesk in it.
// Three of Maria's money ideas, in the game:
//   1. Stock minted by play (her _mintToCap and Purchase/Redeem, live and unmodified): what a duel and a chat mint, who can
//      buy that stock and at what price, what backs it, and the four power tokens that are minted out.
//   2. PowerBundle (ours): her BAIL basket idea, always fully backed: one token for a power-up loadout.
//   3. LoanDesk (ours): her AD idea (a balance below zero is a debt): lend a bundle against AFF before a duel, use it as a
//      sealed power-up (PowerLog counts what the wallet holds), repay it; a loan not repaid leaves its collateral.
// The host wallet is the user's own, impersonated locally. Test tokens are bought on this copy's PulseX by a throwaway account.
const L = require("../scripts/lib.js"); const { ethers, art, decErr } = L;
const p = L.p; p.pollingInterval = 250; const { buildMarket, movedCharge, fromCombined } = require("../scripts/market.js");
const [ALL, SOLC] = process.argv.slice(2); if (!SOLC) throw new Error("usage: node rehearse_stock_bundle_loan.js ALL_JSON SOLC_0_8_21");
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C",
  AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D",
  FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7",
  WPLS: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27", ROUTER: "0x165C3410fC91EF562C50559f7d2289fEbed552d9" };
const NAME = { [LIVE.AFF]: "AFF", [LIVE.FOMAL]: "Fomalhaute", [LIVE.ERIS]: "Eris", [LIVE.CHO]: "Tethys", [LIVE.FORNAX]: "Fornax", [LIVE.ROOM]: "Phobos", [LIVE.CHEON]: "CHEON", [LIVE.WPLS]: "WPLS" };
const BASE = 1n << 128n, E = (n) => ethers.parseUnits(String(n), 18), F = (x) => Number(ethers.formatUnits(x, 18)).toLocaleString("en-US", { maximumFractionDigits: 6 });
const STAKE = E(100), PAY = E(180), CAP = 1000n, COOLDOWN = 300, REVEAL = 30;
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)",
  "function symbol() view returns (string)", "function totalSupply() view returns (uint256)", "function maxSupply() view returns (uint256)", "function GetMarketRate(address) view returns (uint256)",
  "function Purchase(address,uint256)", "function Redeem(address,uint256)", "function Withdraw(address,uint256)", "function Chat(string)"];
const ours = (name) => fromCombined(ALL, name);
const err = (e) => { const d = e.data || e.info?.error?.data || e.error?.data; return e.reason || decErr(d) || e.shortMessage || e.message; };
const gas = []; let blocked = 0, tried = 0, checks = 0, failed = 0;
function check(ok, what, detail = "") { checks++; if (!ok) failed++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${what}${detail ? "  " + detail : ""}`); }
async function mined(tx) { for (let i = 0; i < 1200; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
async function send(label, fn, quiet) { try { const r = await mined(await fn()); gas.push([label, r.gasUsed]); if (!quiet) console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAIL] ${label}: ${err(e)}`); throw e; } }
async function refused(label, fn, want) { tried++; try { await fn(); console.log(`[!! NOT REFUSED] ${label}`); } catch (e) { const why = err(e);
  if (want && !String(why).includes(want)) { console.log(`[!! REFUSED FOR ANOTHER REASON] ${label} -> ${why} (expected: ${want})`); return; } blocked++; console.log(`[refused, as it should be] ${label} -> ${why}`); } }
async function deploy(signer, label, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n });
  const r = await mined(ct.deploymentTransaction()); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label} at ${r.contractAddress}  gas ${r.gasUsed}`); return new ethers.Contract(r.contractAddress, c.abi, signer); }
const TRANSFER = ethers.id("Transfer(address,address,uint256)");

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const signers = await Promise.all([1, 2, 3, 4].map(i => p.getSigner(i)));
  const [ann, ben, cat, relay] = signers;
  for (const s of signers) await p.send("anvil_setBalance", [s.address, "0x" + E(1000000).toString(16)]);   // gas money on the local copy only
  const erc = (t, s = p) => new ethers.Contract(t, ERC, s), aff = erc(LIVE.AFF);
  // Maria's LAU factory can revert with SigmaAlreadyInstalled when her random generator repeats a key that is already
  // installed. One call to her math library's Random() moves the generator on; then the same New goes through.
  const MATH = "0xB680F0cc810317933F234f67EB6A9E923407f05D";
  async function newLau(s, name, S) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s);
    for (let k = 0; ; k++) {
      try { const lau = await lauf.New.staticCall(name, S, { gasLimit: 25000000n }); await send(`${name}: LAU`, () => lauf.New(name, S, { gasLimit: 25000000n }), true); return lau; }
      catch (e) { const why = String(err(e)); if (k >= 4 || !why.includes("SigmaAlreadyInstalled")) throw e;
        console.log(`[note] ${name}'s LAU: Maria's factory reverted with ${why} (her random key repeated); one call to her math library's Random(), then again`);
        await mined(await new ethers.Contract(MATH, ["function Random() returns (uint64)"], s).Random({ gasLimit: 500000n })); }
    }
  }
  // Test tokens: a throwaway local account buys them on this copy's PulseX with local PLS, and hands them out (local only).
  const bank = await p.getSigner(6); await p.send("anvil_setBalance", [bank.address, "0x" + (10n ** 30n).toString(16)]);
  const RT = new ethers.Contract(LIVE.ROUTER, ["function swapETHForExactTokens(uint256,address[],address,uint256) payable returns (uint256[])", "function getAmountsIn(uint256,address[]) view returns (uint256[])"], bank);
  async function buy(token, amount, to) { const path = [LIVE.WPLS, token], need = (await RT.getAmountsIn(amount, path))[0];
    await mined(await RT.swapETHForExactTokens(amount, path, to, (await p.getBlock("latest")).timestamp + 3600, { value: need * 11n / 10n })); }
  const sym = {}; const symOf = async (t) => sym[t] || (sym[t] = NAME[t] || await erc(t).symbol().catch(() => t.slice(0, 10)));
  const who = {}; const label = (a) => who[a] || a.slice(0, 10);
  // every mint in a receipt: Transfer events from address 0
  async function mints(r) {
    const out = [];
    for (const l of r.logs) if (l.topics[0] === TRANSFER && l.topics.length === 3 && BigInt(l.topics[1]) === 0n) {
      const to = ethers.getAddress("0x" + l.topics[2].slice(26)), t = ethers.getAddress(l.address);
      out.push({ token: t, to, amount: BigInt(l.data), text: `${F(BigInt(l.data))} ${await symOf(t)} ${to === t ? "into its own stock" : "to " + label(to)}` });
    }
    return out;
  }

  console.log("== 1. a market (as setup.html builds it) and two players ==");
  const MK = await buildMarket({ host, relay, gateJson: ALL, solc: SOLC, timeout: 600, window: 120, tokens: [LIVE.AFF], send, deploy });
  const mail = new ethers.Contract(MK.MRPK, art("pkminter.sol", "TT").abi, p), gate = MK.gate;
  const P = {}; const joinMints = [];
  for (const [name, s] of [["Ann", ann], ["Ben", ben]]) {
    const S = name.toUpperCase();
    const lau = await newLau(s, name, S);
    who[lau] = `${name}'s LAU`; who[s.address] = name; sym[lau] = S;
    const ur = await send(`${name}: username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Till", { gasLimit: 3000000n }), true);
    joinMints.push(...(await mints(ur)).map(m => `${name}'s username: ${m.text}`));
    await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", S, { gasLimit: 15000000n }), true);
    await send(`${name}: registers on the market (ha)`, () => mail.connect(s).ha(), true);
    P[name] = { s, lau, name };
    await buy(LIVE.AFF, E(1000), s.address);
    console.log(`[ok]   ${name}: LAU ${lau}, 1,000 AFF in the wallet (rehearsal only)`);
  }
  who[gate.target] = "the gate"; who[relay.address] = "the relay"; who[HOST] = "the host";

  console.log("\n== 2. stock minted by play (Maria's _mintToCap and Purchase/Redeem, live, unmodified) ==");
  for (const m of joinMints) console.log(`       mint: ${m}`);
  // a duel's moves: what do they mint?
  const id = BASE + 1n;
  await mined(await aff.connect(ann).approve(gate.target, STAKE)); await send("duel 1: Ann stakes 100 AFF", () => gate.connect(ann).stake(id, ben.address, LIVE.AFF, STAKE), true);
  await mined(await aff.connect(ben).approve(gate.target, STAKE)); await send("duel 1: Ben matches", () => gate.connect(ben).join(id), true);
  await send("duel 1: host records the promise", () => mail.connect(host).ho(gate.target, PAY), true);
  const idx = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n;
  await send("duel 1: relay accepts", () => gate.connect(relay).open(id, idx), true);
  const moveMints = [];
  for (const X of [P.Ann, P.Ben]) { const r = await send(`duel 1: ${X.name} moves (CHEON.Su in the Zurich room)`, () => gate.connect(X.s).move(id, { gasLimit: 10000000n })); for (const m of await mints(r)) { moveMints.push(m); console.log(`       mint: ${m.text}`); } }
  check(moveMints.length > 0, `a duel's two moves mint ${moveMints.length} units in all, each into a game token's own stock or a player's LAU`, [...new Set(moveMints.map(m => m.text.replace(/^[\d.,]+ /, "")))].join("; "));
  const roomStock = moveMints.filter(m => m.token === LIVE.ROOM);
  console.log(`       Phobos (the Zurich room's token) minted by the moves: ${roomStock.length ? F(roomStock.reduce((a, m) => a + m.amount, 0n)) : "none"}`);

  // the four minted-out power tokens
  const rows = [];
  for (const t of [LIVE.FORNAX, LIVE.FOMAL, LIVE.ERIS, LIVE.CHO]) {
    const c = erc(t), cap = await c.maxSupply(), sup = await c.totalSupply(), stock = await c.balanceOf(t), res = await aff.balanceOf(t), rate = await c.GetMarketRate(LIVE.AFF);
    rows.push({ t, cap, sup, stock, res, rate }); console.log(`       ${NAME[t]}: cap ${cap}, supply ${F(sup)}, unsold stock ${F(stock)}, AFF inside ${F(res)} (${(Number(res) / Number(sup) * 100).toFixed(1)}% of supply), sells and buys back at ${F(rate)} AFF`);
  }
  check(rows.every(x => x.sup === x.cap * E(1) && x.stock === 0n), "Fornax, Fomalhaute, Eris and Tethys are minted to their caps and sold out: their supply can never grow");
  const rr = await new ethers.Contract(LIVE.ROOM, ERC, p);
  const rcap = await rr.maxSupply(), rsup = await rr.totalSupply(), rstock = await rr.balanceOf(LIVE.ROOM);
  console.log(`       Phobos: cap ${rcap}, supply ${F(rsup)}, unsold stock in the room ${F(rstock)}; its price list: ${(await Promise.all([LIVE.AFF, LIVE.ERIS, LIVE.FOMAL, LIVE.FORNAX, LIVE.CHO].map(async t => `${NAME[t]} ${F(await rr.GetMarketRate(t))}`))).join(", ")}`);
  check(rsup < rcap * E(1), "Phobos is the one power token still minting: room play adds to its stock, sold at the room owner's prices");
  // the 1 AFF buy-back floor on Tethys
  await buy(LIVE.CHO, E(1), ann.address);
  const resT0 = await aff.balanceOf(LIVE.CHO), a0 = await aff.balanceOf(ann.address);
  await mined(await erc(LIVE.CHO, ann).approve(LIVE.CHO, E(1)));
  await send("Ann sells 1 Tethys back to Tethys itself (Redeem)", () => erc(LIVE.CHO, ann).Redeem(LIVE.AFF, E(1)));
  const tPls = (await new ethers.Contract(LIVE.ROUTER, ["function getAmountsOut(uint256,address[]) view returns (uint256[])"], p).getAmountsOut(E(1), [LIVE.CHO, LIVE.WPLS]))[1];
  const aPls = (await new ethers.Contract(LIVE.ROUTER, ["function getAmountsOut(uint256,address[]) view returns (uint256[])"], p).getAmountsOut(E(1), [LIVE.AFF, LIVE.WPLS]))[1];
  check((await aff.balanceOf(ann.address)) - a0 === E(1) && resT0 - (await aff.balanceOf(LIVE.CHO)) === E(1), `she gets exactly 1 AFF from its reserve: a floor of 1 AFF, while PulseX pays about ${(Number(tPls) / Number(aPls)).toFixed(0)} AFF for one`);
  // a player's LAU: chat, the stock, who can buy it, and the owner's withdraw
  const lauA = erc(P.Ann.lau, ann);
  const st0 = await lauA.balanceOf(P.Ann.lau);
  const cr = await send("Ann chats on her LAU", () => lauA.Chat("gg, Ben", { gasLimit: 3000000n }));
  const cm = await mints(cr); for (const m of cm) console.log(`       mint: ${m.text}`);
  check((await lauA.balanceOf(P.Ann.lau)) - st0 === E(1), "a chat mints 1 ANN into her LAU's own stock");
  check((await lauA.GetMarketRate(LIVE.AFF)) === E(1), "her LAU sells its stock at 1 AFF, the rate every Dysnomia token starts with");
  await mined(await aff.connect(ben).approve(P.Ann.lau, E(1)));
  await send("Ben buys 1 ANN from Ann's LAU for 1 AFF (Purchase)", () => erc(P.Ann.lau, ben).Purchase(LIVE.AFF, E(1)));
  check((await erc(P.Ann.lau).balanceOf(ben.address)) === E(1) && (await aff.balanceOf(P.Ann.lau)) === E(1), "Ben holds 1 ANN, and the 1 AFF he paid sits in Ann's LAU");
  await refused("Ben takes the AFF out of Ann's LAU", () => erc(P.Ann.lau, ben).Withdraw.staticCall(LIVE.AFF, E(1)));
  const aa = await aff.balanceOf(ann.address);
  await send("Ann takes the 1 AFF out of her LAU (Withdraw: the owner can)", () => lauA.Withdraw(LIVE.AFF, E(1)));
  check((await aff.balanceOf(ann.address)) - aa === E(1), "Ann earned the 1 AFF Ben paid for her LAU's stock");
  await mined(await erc(P.Ann.lau, ben).approve(P.Ann.lau, E(1)));
  await refused("Ben sells his ANN back for 1 AFF after Ann took the AFF out", () => erc(P.Ann.lau, ben).Redeem.staticCall(LIVE.AFF, E(1)));
  check(true, "so a LAU's buy-back holds only while its owner leaves the AFF in: unlike Tethys, CHEON and the other minted-out tokens, which have no Withdraw");

  console.log("\n== 3. PowerBundle (ours): one token for a basket of the five power tokens, always fully backed ==");
  const PB = ours("PowerBundle");
  const BASKET = [LIVE.FORNAX, LIVE.FOMAL, LIVE.ERIS, LIVE.CHO, LIVE.ROOM], PER = [E("0.01"), E("0.01"), E("0.01"), E("0.1"), E("0.0005")];
  const dryB = (args) => new ethers.ContractFactory(PB.abi, PB.bin, cat).getDeployTransaction(...args).then(tx => p.call({ ...tx, from: cat.address }));
  await refused("a bundle with a token listed twice", () => dryB(["X", "X", [LIVE.FORNAX, LIVE.FORNAX], [1n, 1n]]), "listed twice");
  await refused("a bundle with an amount of 0", () => dryB(["X", "X", [LIVE.FORNAX], [0n]]), "above 0");
  await refused("a bundle of 9 tokens", () => dryB(["X", "X", Array(9).fill(LIVE.FORNAX), Array(9).fill(1n)]), "1 to 8 tokens");
  await refused("a bundle with a wallet in its basket", () => dryB(["X", "X", [ann.address], [1n]]), "must be a contract");
  const router = new ethers.Contract(LIVE.ROUTER, ["function getAmountsOut(uint256,address[]) view returns (uint256[])"], p);
  let valPls = 0n; const parts = [];
  for (let i = 0; i < BASKET.length; i++) { try { const v = (await router.getAmountsOut(PER[i], [BASKET[i], LIVE.WPLS]))[1]; valPls += v; parts.push(`${NAME[BASKET[i]]} ${(Number(v) / Number(aPls)).toFixed(1)}`); } catch (e) { parts.push(`${NAME[BASKET[i]]}: no PulseX pool with WPLS`); } }
  const bundleAff = Number(valPls) / Number(aPls);
  for (let i = 0; i < BASKET.length; i++) await buy(BASKET[i], PER[i] * 10n, HOST);
  console.log("       the host's 10 baskets were bought on this copy's PulseX (test tokens)");
  const pb = await deploy(host, "PowerBundle \"Power Five\" (ours): 0.01 Fornax, 0.01 Fomalhaute, 0.01 Eris, 0.1 Tethys and 0.0005 Phobos a bundle", PB, ["Power Five", "PWR5", BASKET, PER]);
  who[pb.target] = "the bundle";
  const cost = await pb.costOf(E(10));
  await refused("the host makes 10 without approving the basket", () => pb.connect(host).make.staticCall(E(10)), "approve every basket token first");
  for (let i = 0; i < BASKET.length; i++) await mined(await erc(BASKET[i], host).approve(pb.target, cost[i]));
  await send("the host hands in 10 baskets and makes 10 PWR5", () => pb.connect(host).make(E(10)));
  const bk = await pb.backing();
  check(bk.held.every((h, i) => h === bk.needed[i] && h === cost[i]), "the bundle holds exactly what its 10 units need, token by token");
  console.log(`       one PWR5 at PulseX prices: about ${bundleAff.toFixed(1)} AFF (${parts.join(", ")})`);
  await mined(await pb.connect(host).transfer(cat.address, E(1)));
  const c0 = await Promise.all(BASKET.map(t => erc(t).balanceOf(cat.address)));
  await refused("Cat unmakes 2 while holding 1", () => pb.connect(cat).unmake.staticCall(E(2)), "do not hold that many");
  await send("Cat unmakes 1 PWR5 and gets the basket", () => pb.connect(cat).unmake(E(1)));
  const c1 = await Promise.all(BASKET.map(t => erc(t).balanceOf(cat.address)));
  check(c1.every((v, i) => v - c0[i] === PER[i]) && (await pb.totalSupply()) === E(9), "she got exactly one basket, the unit was burned (supply 9), and nothing was kept");
  await mined(await pb.connect(host).transfer(cat.address, 1n));
  await send("Cat unmakes 1 wei of a bundle (rounding: she gets what rounds down, nothing more)", () => pb.connect(cat).unmake(1n), true);
  const bk2 = await pb.backing();
  check(bk2.held.every((h, i) => h >= bk2.needed[i]), "after a rounding test the bundle still holds at least what its supply needs, token by token");
  await refused("send PWR5 to address 0 (burning goes through unmake)", () => pb.connect(host).transfer.staticCall(ethers.ZeroAddress, 1n), "use unmake");
  check(!PB.abi.some(x => x.type === "function" && /owner|withdraw|rescue|fee|set/i.test(x.name)), "PowerBundle has no owner, withdraw, rescue, fee or setter: the basket cannot be changed or taken");

  console.log("\n== 4. LoanDesk (ours): Ann borrows a bundle before a duel and uses it as a power-up ==");
  const PL = ours("PowerLog");
  const pl = await deploy(host, "PowerLog (ours): cap +10%, cooldown 300 blocks, reveal window 30 blocks", PL, [gate.target, CAP, COOLDOWN, REVEAL]);
  await send("host lists PWR5 in PowerLog: +10% per whole bundle", () => pl.connect(host).setToken(pb.target, E(1000)));
  await send("host registers PowerLog on the gate (add-on 1)", () => gate.connect(host).setAddon(1, pl.target));
  const LD = ours("LoanDesk");
  const desk = await deploy(host, "LoanDesk (ours)", LD, []); who[desk.target] = "the desk";
  await refused("an offer with no collateral", async () => { await mined(await pb.connect(host).approve(desk.target, E(5))); return desk.connect(host).offer.staticCall(pb.target, E(5), LIVE.AFF, 0, E(4), 7); }, "needs collateral");
  await refused("an offer for 31 days", () => desk.connect(host).offer.staticCall(pb.target, E(5), LIVE.AFF, E(1000), E(4), 31), "1 to 30 days");
  const COLL = E(1000), FEE = E(4);
  const or = await send("the host offers 5 PWR5: 1,000 AFF collateral and 4 AFF a day per bundle, up to 7 days", () => desk.connect(host).offer(pb.target, E(5), LIVE.AFF, COLL, FEE, 7));
  const oid = 0n;
  await refused("the host borrows from their own offer", () => desk.connect(host).borrow.staticCall(oid, E("0.5"), 1), "from yourself");
  await refused("Ann borrows 6 when 5 are on offer", () => desk.connect(ann).borrow.staticCall(oid, E(6), 1), "does not have that much");
  await refused("Ann borrows for 8 days", () => desk.connect(ann).borrow.staticCall(oid, E("0.5"), 8), "more days");
  const [qc, qf] = await desk.quote(oid, E("0.5"), 1);
  check(qc === E(500) && qf === E(2), "the desk quotes 0.5 PWR5 for 1 day: 500 AFF collateral and a 2 AFF fee");
  await refused("Ann borrows without approving the collateral", () => desk.connect(ann).borrow.staticCall(oid, E("0.5"), 1), "approve the desk first");
  await mined(await aff.connect(ann).approve(desk.target, qc + qf));
  const h0 = await aff.balanceOf(HOST);
  const br = await send("Ann borrows 0.5 PWR5 for 1 day", () => desk.connect(ann).borrow(oid, E("0.5"), 1));
  check((await pb.balanceOf(ann.address)) === E("0.5") && (await aff.balanceOf(HOST)) - h0 === E(2) && (await aff.balanceOf(desk.target)) === E(500), "Ann holds 0.5 PWR5 in her wallet, the host got the 2 AFF fee, the desk holds her 500 AFF");
  check((await desk.debtOf(ann.address, pb.target)) === -E("0.5"), "her debt shows as a balance below zero: -0.5 PWR5 (Maria's AD idea)");
  await refused("the host takes back more than is not lent (4.5)", () => desk.connect(host).takeBack.staticCall(oid, E(5)), "not in the offer right now");
  await refused("the host claims Ann's collateral before it is due", () => desk.connect(host).claim.staticCall(0n), "not due yet");
  // the duel with a borrowed power-up
  const D = BASE + 2n;
  await mined(await aff.connect(ann).approve(gate.target, STAKE)); await send("duel 2: Ann stakes 100 AFF", () => gate.connect(ann).stake(D, ben.address, LIVE.AFF, STAKE), true);
  await mined(await aff.connect(ben).approve(gate.target, STAKE)); await send("duel 2: Ben matches", () => gate.connect(ben).join(D), true);
  await send("duel 2: host records the promise", () => mail.connect(host).ho(gate.target, PAY), true);
  const idx2 = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n;
  const saltA = ethers.hexlify(ethers.randomBytes(32)), saltB = ethers.hexlify(ethers.randomBytes(32));   // gate v4: seals go in before the relay accepts
  await send("duel 2: Ann seals a power-up (hidden: 0.5 PWR5)", async () => pl.connect(ann).seal(D, await pl.sealHash(D, ann.address, pb.target, E("0.5"), saltA)));
  await send("duel 2: Ben seals (no power-up)", async () => pl.connect(ben).seal(D, await pl.sealHash(D, ben.address, ethers.ZeroAddress, 0n, saltB)));
  await send("duel 2: relay accepts", () => gate.connect(relay).open(D, idx2), true);
  for (const X of [P.Ann, P.Ben]) await send(`duel 2: ${X.name} moves`, () => gate.connect(X.s).move(D, { gasLimit: 10000000n }), true);
  await send("duel 2: Ann opens her seal", () => pl.connect(ann).open(D, pb.target, E("0.5"), saltA));
  await send("duel 2: Ben opens his seal", () => pl.connect(ben).open(D, ethers.ZeroAddress, 0n, saltB));
  const sa = await pl.seals(D, ann.address);
  check(sa.counted && Number(sa.boost) === 500, "PowerLog counts Ann's borrowed bundle: +5% on her Charge, from 0.5 PWR5 she holds but does not own");
  check((await pb.balanceOf(ann.address)) === E("0.5"), "nothing was spent: the bundle is still in her wallet");
  // repay
  await mined(await pb.connect(ann).approve(desk.target, E("0.5")));
  const a1 = await aff.balanceOf(ann.address);
  await send("Ann repays the 0.5 PWR5", () => desk.connect(ann).repay(0n));
  check((await aff.balanceOf(ann.address)) - a1 === E(500) && (await desk.debtOf(ann.address, pb.target)) === 0n && (await desk.offers(oid)).available === E(5), "her 500 AFF came back, her debt is 0, and the offer holds 5 again");
  await refused("Ann repays the same loan twice", () => desk.connect(ann).repay.staticCall(0n), "not out");
  // a loan that is not repaid
  await mined(await aff.connect(ben).approve(desk.target, qc + qf));
  await send("Ben borrows 0.5 PWR5 for 1 day", () => desk.connect(ben).borrow(oid, E("0.5"), 1));
  await refused("Cat claims Ben's collateral", async () => { await p.send("evm_increaseTime", [86401]); await p.send("evm_mine", []); return desk.connect(cat).claim.staticCall(1n); }, "only the lender");
  const h1 = await aff.balanceOf(HOST);
  await send("a day later Ben has not repaid: the host claims his 500 AFF", () => desk.connect(host).claim(1n));
  check((await aff.balanceOf(HOST)) - h1 === E(500) && (await desk.debtOf(ben.address, pb.target)) === 0n && (await pb.balanceOf(ben.address)) === E("0.5"), "the host has the 500 AFF, Ben keeps the 0.5 PWR5, and the loan is closed");
  await refused("Ben repays after the host claimed", () => desk.connect(ben).repay.staticCall(1n), "not out");
  const tb = await pb.balanceOf(HOST);
  await send("the host takes back the 4.5 PWR5 still on offer", () => desk.connect(host).takeBack(oid, E("4.5")));
  check((await pb.balanceOf(HOST)) - tb === E("4.5") && (await pb.balanceOf(desk.target)) === 0n && (await aff.balanceOf(desk.target)) === 0n, "the desk is empty: nothing stays behind in it");
  check(!LD.abi.some(x => x.type === "function" && /owner|rescue|fee|set|pause/i.test(x.name)), "LoanDesk has no owner, rescue, fee or setter: only lenders and borrowers act, each on their own loans");

  console.log(`\n${checks - failed}/${checks} checks passed; ${blocked}/${tried} refusals held.`);
  console.log("\ngas:"); for (const [l, g2] of gas.filter(([l]) => !/^(Ann|Ben): |duel \d: (Ann|Ben) (stakes|matches)|host records|relay accepts/.test(l))) console.log(`  ${String(g2).padStart(10)}  ${l}`);
  process.exit(failed || blocked !== tried ? 1 : 0);
})().catch(e => { console.error("ERROR", e.shortMessage || e.message); process.exit(1); });
