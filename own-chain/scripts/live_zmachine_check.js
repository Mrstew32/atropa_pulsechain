// READ-ONLY against PulseChain mainnet: is there a Z-Machine at any address the repo or Clad's update names?
const { ethers } = require("ethers"); const { execFileSync } = require("child_process");
const live = new ethers.JsonRpcProvider("https://rpc.pulsechain.com", new ethers.Network("pulsechain", 369), { staticNetwork: true });
const retry = async (f) => { for (let i = 0; i < 6; i++) { try { return await f(); } catch (e) { if (i === 5) throw e; await new Promise(r => setTimeout(r, 1500)); } } };
const C = { "Clad: story console": "0xc3e53F4d16Ae77Db1c982e75a937B9f60FE63690", "Clad: datamost": "0x023C5a87Bfcc061A6c7810D081D65a3B276D689f", "repo: zmachine (localhost file)": "0x386758F9cB9d24946fc33a194535176aF7F9547d", "repo: zmachineParser (localhost file)": "0xD6D5f47bE1f2D427857E8d4835774d0e8c5e96Be" };
const SEL = "ffb51b58";   // getObjectProperty(uint256,uint256,address) in zmachine.yul
(async () => {
  for (const [n, a] of Object.entries(C)) { const code = await retry(() => live.getCode(a)); console.log(`${n.padEnd(38)} ${a}  ${(code.length - 2) / 2} bytes on mainnet${code.length > 2 ? " | has getObjectProperty: " + code.includes(SEL) : ""}`); }
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
