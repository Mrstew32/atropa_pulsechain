// READ-ONLY against PulseChain mainnet (eth_call simulations; nothing is sent).
const { ethers } = require("ethers");
const W = "0x765414e37D836d3EFDe7613d2C576D063A8340BE", YUE = "0x424d379CFEe2b79b9D66bf9f94cC51AE0165554B", LAU = "0x27A28FFb75CF6E92f54C10b2684f4A2d9767c38b";
const A = { MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75", CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", XIA: "0x7f4a4DD4a6f233d2D82BE38b2F9fc0Fef46f25FA", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", META: "0xE77Bdae31b2219e032178d88504Cc0170a5b9B97", HECKE: "0x29A924D9B0233026B9844f2aFeB202F1791D7593", QI: "0x4d9Ce396BE95dbc5F71808c38107eB7422FD9a03" };
const MINE = "0xb91892d4d500551fcb6408144a0ba0eb9f00a042";
(async () => {
  const live = new ethers.JsonRpcProvider("https://rpc.pulsechain.com", new ethers.Network("pulsechain", 369), { staticNetwork: true });
  const retry = async (f) => { for (let i = 0; i < 5; i++) { try { return await f(); } catch (e) { if (e.code === "CALL_EXCEPTION" || i === 4) throw e; await new Promise(r => setTimeout(r, 1500)); } } };
  const sim = async (to, abi, fn, args, from = W) => { const c = new ethers.Contract(to, abi, live); try { const r = await retry(() => c[fn].staticCall(...args, { from, gasLimit: 30000000n })); return { ok: true, r }; } catch (e) { return { ok: false, why: e.shortMessage || e.message, data: e.data }; } };
  console.log("selector QingAlreadyExists(address,address):", ethers.id("QingAlreadyExists(address,address)").slice(0, 10), "(the revert was 0xc0136ba1)");
  const erc = ["function balanceOf(address) view returns (uint256)", "function symbol() view returns (string)", "function name() view returns (string)", "function totalSupply() view returns (uint256)"];
  const qabi = ["function Entropy() view returns (uint64)", "function CoverCharge() view returns (uint256)", "function Waat() view returns (uint256)", "function Asset() view returns (address)", "function Admitted(address) view returns (bool)", "function bouncer(address) view returns (bool)", "function owner(address) view returns (bool)", ...erc];
  const c = new ethers.Contract(MINE, qabi, live);
  const waat = await retry(() => c.Waat());
  console.log(`\n== venue ${MINE}\n   name "${await retry(() => c.name())}" symbol ${await retry(() => c.symbol())} | built on ${await retry(() => c.Asset())} (your YUE token: ${(await retry(() => c.Asset())).toLowerCase() === YUE.toLowerCase()})`);
  console.log(`   Entropy ${await retry(() => c.Entropy())} | cover charge ${ethers.formatUnits(await retry(() => c.CoverCharge()), 18)} | supply ${ethers.formatUnits(await retry(() => c.totalSupply()), 18)}`);
  console.log(`   your wallet: bouncer ${await retry(() => c.bouncer(W))} | owner ${await retry(() => c["owner(address)"](W))} | q-token in wallet ${ethers.formatUnits(await retry(() => c.balanceOf(W)), 18)} | in LAU ${ethers.formatUnits(await retry(() => c.balanceOf(LAU)), 18)} | admitted ${await retry(() => c.Admitted(LAU))}`);
  console.log(`   CHO held by venue ${ethers.formatUnits(await retry(() => new ethers.Contract(A.CHO, erc, live).balanceOf(MINE)), 18)}`);
  try { const h = new ethers.Contract(A.HECKE, ["function Compliment(uint256) view returns (int256, int256)"], live); const [lo, la] = await retry(() => h.Compliment(waat)); console.log(`   map position: longitude ${lo}, latitude ${la}`); } catch (e) { console.log("   map position lookup failed:", e.shortMessage || e.message); }
  const su = await sim(A.CHEON, ["function Su(address) returns (uint256 Charge, uint256 Hypobar, uint256 Epibar)"], "Su", [MINE]);
  console.log("   CHEON.Su simulated from your wallet:", su.ok ? `OK  Charge ${su.r[0]}  Hypobar ${su.r[1]}  Epibar ${su.r[2]}` : `REVERT ${su.why} ${su.data ? String(su.data).slice(0, 74) : ""}`);
  const ch = await sim(A.XIA, ["function Charge(uint256) returns (uint256)"], "Charge", [waat]);
  console.log("   XIA.Charge simulated:", ch.ok ? `OK  ${ch.r}` : `REVERT ${ch.why}`);
  const bt = await sim(A.META, ["function Beat(uint256) returns (uint256 Dione, uint256 Charge, uint256 Deimos, uint256 Yeo)"], "Beat", [waat]);
  console.log("   META.Beat simulated:", bt.ok ? `OK  Dione ${bt.r[0]}  Charge ${bt.r[1]}  Deimos ${bt.r[2]}  Yeo ${bt.r[3]}` : `REVERT ${bt.why} ${bt.data ? String(bt.data).slice(0, 74) : ""}`);
  // Can any wallet open a venue for a token that has none? Try a few ordinary tokens, from a wallet that is nobody special.
  const NOBODY = "0x000000000000000000000000000000000000dEaD";
  for (const [n, t] of [["WPLS", "0xA1077a294dDE1B09bB078844df40758a5D0f9a27"], ["PLSX", "0x95B303987A60C71504D99Aa1b13B4DA07b0790ab"], ["INC", "0x2fa878Ab3F87CC1C9737Fc071108F904c0B0C95d"], ["DAI from ETH", "0xefD766cCb38EaF1dfd701853BFCe31359239F305"]]) {
    const r = await sim(A.MAP, ["function New(address) returns (address)"], "New", [t], NOBODY);
    console.log(`MAP.New(${n}) simulated from an unrelated wallet:`, r.ok ? `OK  would create a venue at ${r.r}` : `REVERT ${r.data ? String(r.data).slice(0, 10) : r.why}` + (r.data && String(r.data).startsWith("0xc0136ba1") ? "  (a venue for it already exists at 0x" + String(r.data).slice(98, 138) + ")" : ""));
  }
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
