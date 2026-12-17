// READ-ONLY against PulseChain mainnet: what does the live YUE hold, and which functions does its bytecode expose?
const L = require("./lib.js"); const { ethers, art } = L;
const YUE = "0x424d379CFEe2b79b9D66bf9f94cC51AE0165554B", WALLET = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
(async () => {
  const live = new ethers.JsonRpcProvider("https://rpc.pulsechain.com", new ethers.Network("pulsechain", 369), { staticNetwork: true });
  const retry = async (f) => { for (let i = 0; i < 6; i++) { try { return await f(); } catch (e) { if (i === 5) throw e; await new Promise(r => setTimeout(r, 1500)); } } };
  const code = (await retry(() => live.getCode(YUE))).slice(2);
  // selectors in the dispatcher: PUSH4 xxxxxxxx followed (soon) by EQ
  const found = new Set(); for (let i = 0; i + 10 <= code.length; i += 2) if (code.substr(i, 2) === "63") { const s = code.substr(i + 2, 8); const nxt = code.substr(i + 10, 2); if (nxt === "14" || nxt === "81" || nxt === "11" || nxt === "10") found.add("0x" + s); }
  const known = {}; for (const [f, n] of [["yue.sol", "YUE"], ["01_dysnomia_v2.sol", "DYSNOMIA"]]) new ethers.Interface(art(f, n).abi).forEachFunction(fn => { known[fn.selector] = fn.format("sighash"); });
  const names = [...found].filter(s => known[s]).map(s => known[s]).sort(); const unknown = [...found].filter(s => !known[s]);
  console.log("live YUE functions that match the repo source (" + names.length + "):"); console.log("  " + names.join(", "));
  console.log("selectors in the live bytecode with no match in the repo source:", unknown.length ? unknown.join(" ") : "none");
  const y = new ethers.Contract(YUE, ["function Origin() view returns (address)", "function owner(address) view returns (bool)", "function Chan() view returns (address)", "function balanceOf(address) view returns (uint256)", "function symbol() view returns (string)", "function name() view returns (string)"], live);
  console.log(`\nOrigin: ${await retry(() => y.Origin())} | wallet is an owner of the YUE: ${await retry(() => y["owner(address)"](WALLET))} | Chan: ${await retry(() => y.Chan())}`);
  console.log(`YUE token "${await retry(() => y.name())}" (${await retry(() => y.symbol())}): wallet holds ${ethers.formatUnits(await retry(() => y.balanceOf(WALLET)), 18)}, the YUE contract itself holds ${ethers.formatUnits(await retry(() => y.balanceOf(YUE)), 18)}`);
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
