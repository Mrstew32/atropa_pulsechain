// READ-ONLY against PulseChain mainnet: where does the wallet's genesis-QING (ZUO) balance sit?
const { ethers } = require("ethers");
const W = "0x765414e37D836d3EFDe7613d2C576D063A8340BE", Y = "0x424d379CFEe2b79b9D66bf9f94cC51AE0165554B";
const ZUO = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", CHO = "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB";
(async () => {
  const live = new ethers.JsonRpcProvider("https://rpc.pulsechain.com", new ethers.Network("pulsechain", 369), { staticNetwork: true });
  const retry = async (f) => { for (let i = 0; i < 6; i++) { try { return await f(); } catch (e) { if (i === 5) throw e; await new Promise(r => setTimeout(r, 1500)); } } };
  const erc = ["function balanceOf(address) view returns (uint256)", "function symbol() view returns (string)", "function name() view returns (string)", "function decimals() view returns (uint8)"];
  const z = new ethers.Contract(ZUO, erc, live);
  let lau = null;
  try { lau = await retry(() => new ethers.Contract(CHO, ["function GetUserTokenAddress(address) view returns (address)"], live).GetUserTokenAddress(W)); } catch (e) { console.log("LAU lookup failed:", e.shortMessage || e.message); }
  const d = Number(await retry(() => z.decimals()));
  console.log(`token: "${await retry(() => z.name())}" (${await retry(() => z.symbol())}) ${ZUO}`);
  console.log("LAU:", lau);
  for (const [n, a] of [["wallet", W], ["LAU", lau], ["YUE", Y]]) if (a) console.log(`  ${n.padEnd(7)} holds ${ethers.formatUnits(await retry(() => z.balanceOf(a)), d)}`);
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
