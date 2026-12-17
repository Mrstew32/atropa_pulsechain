// READ-ONLY against PulseChain mainnet: does a live YUE's hasMint() pass for any real token?
const { ethers } = require("ethers");
(async () => {
  const live = new ethers.JsonRpcProvider("https://rpc.pulsechain.com", new ethers.Network("pulsechain", 369), { staticNetwork: true });
  const retry = async (f) => { for (let i = 0; i < 5; i++) { try { return await f(); } catch (e) { if (i === 4) throw e; await new Promise(r => setTimeout(r, 1500)); } } };
  const CHAN = "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8";
  const chan = new ethers.Contract(CHAN, ["function Yan(address) view returns (address)"], live);
  const yueAddr = await retry(() => chan.Yan("0x765414e37D836d3EFDe7613d2C576D063A8340BE"));
  console.log("live YUE for the user's wallet:", yueAddr);
  if (yueAddr === ethers.ZeroAddress) return;
  const yue = new ethers.Contract(yueAddr, ["function hasMint(address) view returns (bool)", "function Origin() view returns (address)"], live);
  const code = await retry(() => live.getCode(yueAddr)); console.log("live YUE code bytes:", (code.length - 2) / 2, "| contains selector 7a2dd71a (space version):", code.includes("7a2dd71a"), "| contains 0f6798a5 (correct version):", code.includes("0f6798a5"));
  for (const [n, a] of [["CHO", "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB"], ["AFFECTION", "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D"], ["CHEON", "0x3d23084cA3F40465553797b5138CFC456E61FB5D"], ["WM", "0xA1BEe1daE9Af77dAC73aA0459eD63b4D93fC6d29"], ["an address with no code", "0x000000000000000000000000000000000000dEaD"]]) {
    try { console.log(`  hasMint(${n}):`, await retry(() => yue.hasMint(a))); } catch (e) { console.log(`  hasMint(${n}): call failed (${e.shortMessage || e.message})`); }
  }
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
