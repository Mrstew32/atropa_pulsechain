// READ-ONLY against PulseChain mainnet (eth_call simulations + log reads; nothing is sent).
const { ethers } = require("ethers");
const W = "0x765414e37D836d3EFDe7613d2C576D063A8340BE", YUE = "0x424d379CFEe2b79b9D66bf9f94cC51AE0165554B", LAU = "0x27A28FFb75CF6E92f54C10b2684f4A2d9767c38b";
const A = { MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75", CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", XIA: "0x7f4a4DD4a6f233d2D82BE38b2F9fc0Fef46f25FA", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", META: "0xE77Bdae31b2219e032178d88504Cc0170a5b9B97", RING: "0x1574c84Ec7fA78fC6C749e1d242dbde163675e72", HECKE: "0x29A924D9B0233026B9844f2aFeB202F1791D7593" };
const QINGS = { "qZu (Zurich QING)": "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", "qILLINOIS": "0xD127839B83cBf537c29B7d268c135f745a0Da2E8" };
(async () => {
  const live = new ethers.JsonRpcProvider("https://rpc.pulsechain.com", new ethers.Network("pulsechain", 369), { staticNetwork: true });
  const retry = async (f) => { for (let i = 0; i < 5; i++) { try { return await f(); } catch (e) { if (e.code === "CALL_EXCEPTION" || i === 4) throw e; await new Promise(r => setTimeout(r, 1500)); } } };
  const sim = async (to, abi, fn, args) => { const c = new ethers.Contract(to, abi, live); try { const r = await retry(() => c[fn].staticCall(...args, { from: W, gasLimit: 30000000n })); return { ok: true, r }; } catch (e) { return { ok: false, why: (e.revert && e.revert.name) || e.shortMessage || e.message, data: e.data }; } };
  const erc = ["function balanceOf(address) view returns (uint256)", "function symbol() view returns (string)", "function name() view returns (string)", "function totalSupply() view returns (uint256)"];
  const qabi = ["function Entropy() view returns (uint64)", "function CoverCharge() view returns (uint256)", "function BouncerDivisor() view returns (uint16)", "function Waat() view returns (uint256)", "function Asset() view returns (address)", "function Admitted(address) view returns (bool)", "function bouncer(address) view returns (bool)", ...erc];
  const xia = new ethers.Contract(A.XIA, ["function Fomalhaute() view returns (address)", "function Mai() view returns (address)"], live);
  const fomal = await retry(() => xia.Fomalhaute()); console.log("Fomalhaute (live):", fomal);
  const chan = new ethers.Contract("0xe250bf9729076B14A8399794B61C72d0F4AeFcd8", ["function Xie() view returns (address)"], live);
  const f = new ethers.Contract(fomal, erc, live);
  console.log("  wallet:", ethers.formatUnits(await retry(() => f.balanceOf(W)), 18), "| LAU:", ethers.formatUnits(await retry(() => f.balanceOf(LAU)), 18), "| YUE:", ethers.formatUnits(await retry(() => f.balanceOf(YUE)), 18));
  for (const [label, q] of Object.entries(QINGS)) {
    const c = new ethers.Contract(q, qabi, live);
    const [ent, cover, waat, asset] = [await retry(() => c.Entropy()), await retry(() => c.CoverCharge()), await retry(() => c.Waat()), await retry(() => c.Asset())];
    const a = new ethers.Contract(asset, erc, live); let an = "?"; try { an = await retry(() => a.symbol()); } catch {}
    console.log(`\n== venue ${label} ${q}\n   token it is built on: ${an} ${asset} | Entropy ${ent} | cover charge ${ethers.formatUnits(cover, 18)} | Waat ${waat}`);
    console.log(`   you: admitted ${await retry(() => c.Admitted(LAU))} | bouncer(wallet) ${await retry(() => c.bouncer(W))} | CHO held by venue ${ethers.formatUnits(await retry(() => new ethers.Contract(A.CHO, erc, live).balanceOf(q)), 18)}`);
    const su = await sim(A.CHEON, ["function Su(address) returns (uint256 Charge, uint256 Hypobar, uint256 Epibar)"], "Su", [q]);
    console.log("   CHEON.Su simulated from your wallet:", su.ok ? `OK  Charge ${su.r[0]}  Hypobar ${su.r[1]}  Epibar ${su.r[2]}` : `REVERT ${su.why} ${su.data ? String(su.data).slice(0, 74) : ""}`);
    const ch = await sim(A.XIA, ["function Charge(uint256) returns (uint256)"], "Charge", [waat]);
    console.log("   XIA.Charge simulated:", ch.ok ? `OK  ${ch.r}` : `REVERT ${ch.why} ${ch.data ? String(ch.data).slice(0, 74) : ""}`);
    const bt = await sim(A.META, ["function Beat(uint256) returns (uint256 Dione, uint256 Charge, uint256 Deimos, uint256 Yeo)"], "Beat", [waat]);
    console.log("   META.Beat simulated:", bt.ok ? `OK  Dione ${bt.r[0]}  Charge ${bt.r[1]}  Deimos ${bt.r[2]}  Yeo ${bt.r[3]}` : `REVERT ${bt.why} ${bt.data ? String(bt.data).slice(0, 74) : ""}`);
  }
  const eta = await sim(A.RING, ["function Eta() returns (uint256 Phoebe, uint256 Iota, uint256 Chao, uint256 Charge)"], "Eta", []);
  console.log("\nRING.Eta simulated:", eta.ok ? `OK  Phoebe ${eta.r[0]}  Iota ${eta.r[1]}  Chao ${eta.r[2]}  Charge ${eta.r[3]}` : `REVERT ${eta.why} ${eta.data ? String(eta.data).slice(0, 74) : ""}`);
  // Can anyone open a venue? Simulate MAP.New for a token that has no venue yet (your own YUE token).
  const nw = await sim(A.MAP, ["function New(address) returns (address)"], "New", [YUE]);
  console.log("\nMAP.New(your YUE token) simulated from your wallet:", nw.ok ? `OK  would create venue at ${nw.r}` : `REVERT ${nw.why} ${nw.data ? String(nw.data).slice(0, 138) : ""}`);
  // How many venues exist? NewQing(address,address,uint256) logs on MAP.
  try {
    const topic = ethers.id("NewQing(address,address,uint256)"); const head = await retry(() => live.getBlockNumber()); let n = 0, first = null, last = null;
    const step = 2000000; for (let from = 20000000; from <= head; from += step) { const logs = await retry(() => live.getLogs({ address: A.MAP, topics: [topic], fromBlock: from, toBlock: Math.min(head, from + step - 1) })); n += logs.length; if (logs.length) { first = first ?? logs[0].blockNumber; last = logs[logs.length - 1].blockNumber; } }
    console.log(`venues opened through MAP (NewQing events since block 20,000,000): ${n} | first at block ${first}, latest at block ${last}, head ${head}`);
  } catch (e) { console.log("NewQing log count failed:", e.shortMessage || e.message); }
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
