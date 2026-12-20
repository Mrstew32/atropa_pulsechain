// LOCAL FORK ONLY (anvil, chain id 31337), anvil throwaway accounts only. Checks the roles proposed for Maria's live
// IndexMinter (World money: siblings at par) and PersonalMinter (rank: rising price, 1:1 claim, parent locked).
const { ethers } = require("ethers");
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8553"); p.pollingInterval = 250;
const IDX = "0x0c4F73328dFCECfbecf235C9F78A4494a7EC5ddC", PER = "0x394c3D5990cEfC7Be36B82FDB07a7251ACe61cc7";
const AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", FORNAX = "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", WM = "0xA1BEe1daE9Af77dAC73aA0459eD63b4D93fC6d29";
const ROUTER = "0x165C3410fC91EF562C50559f7d2289fEbed552d9", WPLS = "0xA1077a294dDE1B09bB078844df40758a5D0f9a27";
const TT = ["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function totalSupply() view returns (uint256)", "function Multiplier(uint256) view returns (uint256)",
  "function mint(uint256)", "function Debenture() view returns (bool)", "function withdraw(address,uint256)", "function Claim(address,uint256)", "function Claim(uint256)"];
const NTA = ["function New(string,string,uint256,address) returns (address)"];
const T0 = Date.now(); const step = (l) => console.log(`   .. ${((Date.now()-T0)/1000).toFixed(0)}s ${l}`);
const E = (n) => ethers.parseUnits(String(n), 18), F = (x) => ethers.formatUnits(x, 18);
let pass = 0, n = 0; const check = (l, ok, d = "") => { n++; if (ok) pass++; console.log(`${ok ? "[pass]" : "[FAIL]"} ${l}${d ? "  " + d : ""}`); };
const refused = async (l, fn) => { n++; try { await fn(); console.log(`[FAIL] not refused: ${l}`); } catch (e) { pass++; console.log(`[pass] refused: ${l}`); } };
async function buy(s, token, pls) { const r = new ethers.Contract(ROUTER, ["function swapExactETHForTokens(uint256,address[],address,uint256) payable returns (uint256[])"], s);
  await mined(await r.swapExactETHForTokens(0, [WPLS, token], s.address, 9999999999n, { value: E(pls), gasLimit: 600000n })); }
async function make(s, minter, name, sym, init, parent) { const m = new ethers.Contract(minter, NTA, s); const a = await m.New.staticCall(name, sym, init, parent); await mined(await m.New(name, sym, init, parent, { gasLimit: 6000000n })); return new ethers.Contract(a, TT, s); }
async function mined(tx) { for (let i = 0; i < 1200; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) throw new Error("reverted: " + tx.hash); return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("not the local copy");
  const [me, other] = await Promise.all([6, 7].map(i => p.getSigner(i)));
  for (const s of [me, other]) await p.send("anvil_setBalance", [s.address, "0x" + E(1e8).toString(16)]);
  step("buy AFF"); await buy(me, AFF, 20000); await buy(other, AFF, 20000); step("bought"); const aff = new ethers.Contract(AFF, TT, me);
  console.log("== Index minter: a builder's World money, two seasons, parent AFF, nothing minted up front");
  const s1 = await make(me, IDX, "World money S1", "WM1", 0, AFF), s2 = await make(me, IDX, "World money S2", "WM2", 0, AFF);
  check("minting costs 1 AFF per unit (Multiplier 1)", (await s1.Multiplier(E(1))) === 1n);
  step("approve"); await mined(await aff.approve(s1.target, E(100), { gasLimit: 3000000n })); step("mint"); try { const g = await Promise.race([s1.mint.estimateGas(E(100)), new Promise((_, j) => setTimeout(() => j(new Error("estimate took over 90s")), 90000))]); step("estimate " + g); } catch (e) { step("estimate failed: " + (e.shortMessage || e.message)); const tr = await Promise.race([p.send("debug_traceCall", [{ from: me.address, to: s1.target, data: s1.interface.encodeFunctionData("mint", [E(100)]), gas: "0x2dc6c0" }, "latest", { tracer: "callTracer" }]), new Promise(r => setTimeout(() => r(null), 120000))]); console.log(JSON.stringify(tr, (k, v) => k === "input" || k === "output" ? (v || "").slice(0, 74) : v).slice(0, 3000)); process.exit(1); } await mined(await s1.mint(E(100), { gasLimit: 3000000n }));
  await mined(await aff.connect(other).approve(s2.target, E(50))); await mined(await s2.connect(other).mint(E(50), { gasLimit: 3000000n }));
  check("100 S1 for 100 AFF, 50 S2 for 50 AFF: every unit is backed", (await s1.totalSupply()) === E(100) && (await aff.balanceOf(s1.target)) === E(100) && (await aff.balanceOf(s2.target)) === E(50));
  let b = await aff.balanceOf(me.address); await mined(await s1.approve(s2.target, E(30))); await mined(await s2.Claim(s1.target, E(30), { gasLimit: 3000000n }));
  check("a sibling cashes out through the other season: 30 S1 into S2 pays 30 AFF", (await aff.balanceOf(me.address)) - b === E(30));
  b = await aff.balanceOf(me.address); await mined(await s1.approve(s1.target, E(20))); await mined(await s1["Claim(address,uint256)"](s1.target, E(20), { gasLimit: 3000000n }));
  check("cashing out its own season burns it: 20 S1 pays 20 AFF", (await aff.balanceOf(me.address)) - b === E(20) && (await s1.totalSupply()) === E(80));
  const out = await make(other, IDX, "Outsider", "OUT", 0, AFF); await mined(await aff.connect(other).approve(out.target, E(10))); await mined(await out.connect(other).mint(E(10), { gasLimit: 3000000n }));
  await mined(await out.connect(other).approve(s1.target, E(10)));
  await refused("another creator's token with the same parent cannot cash out of this World's reserve", () => s1.connect(other)["Claim(address,uint256)"].staticCall(out.target, E(10)));
  await mined(await s2.withdraw(s1.target, E(30), { gasLimit: 3000000n }));
  check("if the builder withdraws the handed-in S1 from S2, S2's claims are switched off for good", (await s2.Debenture()) === false);
  await mined(await s2.connect(other).approve(s2.target, E(5)));
  await refused("after that, nobody can cash S2 out (its 50 AFF stay locked)", () => s2.connect(other)["Claim(address,uint256)"].staticCall(s2.target, E(5)));
  await refused("the builder cannot take the AFF itself", () => s1.withdraw.staticCall(AFF, E(1)));

  console.log("\n== Personal minter: a rank token, parent Fornax (a power token), seed 0.001 rank to the creator up front");
  await buy(me, WM, 200); await buy(me, FORNAX, 50000); const wm = new ethers.Contract(WM, TT, me), fx = new ethers.Contract(FORNAX, TT, me);
  console.log("   Fornax bought on the fork:", F(await fx.balanceOf(me.address)));
  await mined(await wm.approve(PER, E(0.001))); const rk = await make(me, PER, "Rank", "RANK", E(0.001), FORNAX);
  const costs = []; await mined(await fx.approve(rk.target, E(1)));
  for (let i = 0; i < 5; i++) { const before = await fx.balanceOf(me.address); await mined(await rk.mint(E(0.001), { gasLimit: 3000000n })); costs.push(Number(F(before - await fx.balanceOf(me.address)))); }
  check("each new 0.001 rank costs 0.001 Fornax more than the last", costs.join(",") === "0.003,0.004,0.005,0.006,0.007", costs.join(", ") + " Fornax");
  check("the 0.025 Fornax paid sit in the rank token", (await fx.balanceOf(rk.target)) === E(0.025));
  b = await fx.balanceOf(me.address); await mined(await rk.approve(rk.target, E(0.001))); await mined(await rk["Claim(uint256)"](E(0.001), { gasLimit: 3000000n }));
  check("cashing 0.001 rank out pays back 0.001 Fornax only, and burns it", (await fx.balanceOf(me.address)) - b === E(0.001) && (await rk.totalSupply()) === E(0.005));
  await refused("the creator cannot take the Fornax out (0.024 stay locked for good)", () => rk.withdraw.staticCall(FORNAX, E(0.001)));
  console.log(`\n${pass}/${n} checks passed`); if (pass !== n) process.exit(1);
})().catch(e => { console.error("STOPPED", e.shortMessage || e.message); process.exit(1); });
